package com.ailite.harness.skill.git;

import com.ailite.config.GitSkillRepositoryConfig;
import com.ailite.model.entity.Skill;
import com.ailite.service.SkillService;
import com.ailite.service.SkillStorageService;
import io.agentscope.core.skill.AgentSkill;
import io.agentscope.core.skill.repository.GitSkillRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Git 技能仓库服务 — 基于 AgentScope GitSkillRepository (JGit)。
 * <p>
 * 企业级技能通过 Git 仓库分发（推荐方式），支持：
 * <ul>
 *   <li>首次克隆 + 增量拉取（轻量远程 ref 检查，仅在 HEAD 变化时 pull）</li>
 *   <li>SKILL.md 解析（由 AgentScope 的 MarkdownSkillParser 处理 YAML frontmatter）</li>
 *   <li>导入 LiteKnow DB + 工作区</li>
 *   <li>同名冲突处理（skip/override/rename）</li>
 * </ul>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GitSkillRepositoryService {

    private final GitSkillRepositoryConfig config;
    private final SkillService skillService;
    private final SkillStorageService skillStorageService;

    /** 仓库同步锁，防止并发同步同一仓库 */
    private final Map<String, Boolean> syncLocks = new ConcurrentHashMap<>();

    /** 每个 URL 对应一个 GitSkillRepository 实例（线程安全） */
    private final Map<String, GitSkillRepository> repositories = new ConcurrentHashMap<>();

    // ==================== 公共 API ====================

    /**
     * 同步所有已配置的 Git 仓库。
     */
    public List<GitSyncResult> syncAll() {
        List<GitSyncResult> results = new ArrayList<>();
        List<String> urls = config.getUrls();
        if (urls == null || urls.isEmpty()) {
            log.warn("Git 技能仓库未配置 URL，跳过同步");
            return results;
        }
        for (String url : urls) {
            results.add(syncSingle(url));
        }
        return results;
    }

    /**
     * 同步单个 Git 仓库。
     */
    public GitSyncResult syncSingle(String repoUrl) {
        if (syncLocks.putIfAbsent(repoUrl, true) != null) {
            return new GitSyncResult(repoUrl, "syncing", "正在同步中，请稍后", 0, 0, List.of());
        }
        try {
            return doSync(repoUrl);
        } finally {
            syncLocks.remove(repoUrl);
        }
    }

    // ==================== 内部同步逻辑 ====================

    private GitSyncResult doSync(String repoUrl) {
        long startTime = System.currentTimeMillis();
        try {
            GitSkillRepository repo = getOrCreateRepository(repoUrl);
            repo.sync();

            List<AgentSkill> skills = repo.getAllSkills();
            if (skills.isEmpty()) {
                return new GitSyncResult(repoUrl, "success",
                        "仓库已同步，但未找到技能", 0, 0, List.of());
            }

            int imported = 0, skipped = 0;
            List<String> details = new ArrayList<>();
            for (AgentSkill skill : skills) {
                SkillImportResult result = importAgentSkill(skill);
                if (result.success()) {
                    imported++;
                    details.add("导入: " + result.skillName());
                } else if ("skipped".equals(result.status())) {
                    skipped++;
                    details.add("跳过: " + result.skillName() + " — " + result.message());
                } else {
                    details.add("失败: " + result.skillName() + " — " + result.message());
                }
            }

            long costMs = System.currentTimeMillis() - startTime;
            log.info("Git 技能仓库同步完成: repo={}, imported={}, skipped={}, cost={}ms",
                    repoUrl, imported, skipped, costMs);
            return new GitSyncResult(repoUrl, "success",
                    String.format("同步完成: 导入 %d 个, 跳过 %d 个", imported, skipped),
                    imported, skipped, details);

        } catch (Exception e) {
            log.error("Git 技能仓库同步失败: repo={}", repoUrl, e);
            return new GitSyncResult(repoUrl, "error",
                    "同步失败: " + e.getMessage(), 0, 0, List.of());
        }
    }

    /**
     * 获取或创建 GitSkillRepository 实例。
     * <p>
     * 使用配置的 localPath/{repoName} 作为克隆目标目录（非临时目录），
     * autoSync=false 以便由本服务显式控制同步时机。
     */
    private GitSkillRepository getOrCreateRepository(String repoUrl) {
        return repositories.computeIfAbsent(repoUrl, url -> {
            Path repoDir = resolveRepoDir(url);
            try {
                Files.createDirectories(repoDir);
            } catch (IOException e) {
                throw new RuntimeException("无法创建仓库目录: " + repoDir, e);
            }
            log.info("创建 GitSkillRepository: url={}, branch={}, path={}",
                    url, config.getBranch(), repoDir);
            return new GitSkillRepository(url, config.getBranch(), repoDir, "git", false);
        });
    }

    // ==================== 导入 DB + 工作区 ====================

    /**
     * 从 AgentScope AgentSkill 对象导入到 LiteKnow DB + 工作区。
     */
    private SkillImportResult importAgentSkill(AgentSkill skill) {
        String name = skill.getName();
        if (name == null || name.isBlank()) {
            return new SkillImportResult(false, "error", "SKILL.md 缺少 name 字段", null, "unknown");
        }

        Map<String, Object> meta = skill.getMetadata();
        String displayName = stringValue(meta.get("display_name"));
        String description = skill.getDescription();
        String category = stringValue(meta.get("category"));
        String promptHint = stringValue(meta.get("prompt_hint"));

        // 冲突检测
        Skill existing = skillService.lambdaQuery()
                .eq(Skill::getName, name).one();

        if (existing != null) {
            switch (config.getConflictStrategy()) {
                case "skip" -> {
                    return new SkillImportResult(false, "skipped", "同名技能已存在", null, name);
                }
                case "override" -> {
                    updateExistingSkill(existing, skill, displayName, description, category, promptHint);
                    return new SkillImportResult(true, "imported", "覆盖更新", existing.getId(), name);
                }
                default -> { // rename
                    name = name + "_git_" + System.currentTimeMillis();
                }
            }
        }

        // 创建新技能
        Skill newSkill = new Skill();
        newSkill.setName(name);
        newSkill.setDisplayName(displayName);
        newSkill.setDescription(description);
        newSkill.setCategory(category);
        newSkill.setPromptHint(promptHint);
        newSkill.setProvenance("git");
        newSkill.setState("draft");
        newSkill = skillService.createSkill(newSkill);

        saveRawSkillMd(newSkill.getId(), skill);

        log.info("Git 技能导入成功: name={}, id={}", name, newSkill.getId());
        return new SkillImportResult(true, "imported", "导入成功", newSkill.getId(), name);
    }

    private void updateExistingSkill(Skill existing, AgentSkill skill,
                                     String displayName, String description,
                                     String category, String promptHint) {
        existing.setDisplayName(displayName);
        existing.setDescription(description);
        existing.setCategory(category);
        existing.setPromptHint(promptHint);
        skillService.updateSkill(existing);
        saveRawSkillMd(existing.getId(), skill);
    }

    /**
     * 从技能磁盘目录读取原始 SKILL.md 并保存到工作区。
     * <p>
     * AgentSkill 的 originDir 指向磁盘上的技能文件夹（由 GitSkillRepository 维护），
     * 其中的 SKILL.md 包含完整 YAML frontmatter + 正文。
     */
    private void saveRawSkillMd(Long skillId, AgentSkill skill) {
        skill.getOriginDir().ifPresent(dir -> {
            try {
                Path skillFile = dir.resolve("SKILL.md");
                if (Files.exists(skillFile)) {
                    String raw = Files.readString(skillFile, StandardCharsets.UTF_8);
                    skillStorageService.saveSkillMarkdown(skillId, raw);
                }
            } catch (IOException e) {
                log.warn("读取 SKILL.md 失败: {}", dir, e);
            }
        });
    }

    // ==================== 辅助方法 ====================

    private Path resolveRepoDir(String repoUrl) {
        String repoName = repoUrl.replaceAll("[^a-zA-Z0-9_-]", "_");
        return Paths.get(config.getLocalPath(), repoName).toAbsolutePath();
    }

    private static String stringValue(Object obj) {
        return obj != null ? obj.toString() : null;
    }

    // ==================== 内部类型 ====================

    public record GitSyncResult(
            String repoUrl,
            String status,
            String message,
            int imported,
            int skipped,
            List<String> details
    ) {}

    public record SkillImportResult(
            boolean success,
            String status,
            String message,
            Long skillId,
            String skillName
    ) {}
}
