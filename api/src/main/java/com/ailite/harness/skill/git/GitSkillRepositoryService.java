package com.ailite.harness.skill.git;

import com.ailite.config.GitSkillRepositoryConfig;
import com.ailite.model.entity.Skill;
import com.ailite.model.entity.SkillGitRepo;
import com.ailite.service.SkillGitRepoService;
import com.ailite.service.SkillService;
import com.ailite.service.SkillStorageService;
import io.agentscope.core.skill.AgentSkill;
import io.agentscope.core.skill.repository.GitSkillRepository;
import io.agentscope.core.skill.util.SkillUtil;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDateTime;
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
 * <p>
 * 仓库地址从 skill_git_repo 表读取（admin → skill 管理配置），
 * 非 YAML 配置。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GitSkillRepositoryService {

    private final GitSkillRepositoryConfig config;
    private final SkillGitRepoService skillGitRepoService;
    private final SkillService skillService;
    private final SkillStorageService skillStorageService;

    /** 仓库同步锁，防止并发同步同一仓库 */
    private final Map<String, Boolean> syncLocks = new ConcurrentHashMap<>();

    /** 每个 URL 对应一个 GitSkillRepository 实例（线程安全） */
    private final Map<String, GitSkillRepository> repositories = new ConcurrentHashMap<>();

    // ==================== 公共 API ====================

    /**
     * 同步所有已启用的 Git 仓库。
     */
    public List<GitSyncResult> syncAll() {
        List<SkillGitRepo> repos = skillGitRepoService.getEnabledRepos();
        if (repos.isEmpty()) {
            log.warn("未找到已启用的 Git 技能仓库，跳过同步");
            return List.of();
        }
        List<GitSyncResult> results = new ArrayList<>(repos.size());
        for (SkillGitRepo repo : repos) {
            results.add(syncSingle(repo));
        }
        return results;
    }

    /**
     * 同步单个 Git 仓库。
     */
    public GitSyncResult syncSingle(String repoUrl) {
        SkillGitRepo repo = skillGitRepoService.lambdaQuery()
                .eq(SkillGitRepo::getUrl, repoUrl).one();
        if (repo == null) {
            return new GitSyncResult(repoUrl, "error", "仓库未在系统中注册", 0, 0, List.of());
        }
        return syncSingle(repo);
    }

    private GitSyncResult syncSingle(SkillGitRepo repo) {
        String repoUrl = repo.getUrl();
        if (syncLocks.putIfAbsent(repoUrl, true) != null) {
            return new GitSyncResult(repoUrl, "syncing", "正在同步中，请稍后", 0, 0, List.of());
        }
        try {
            GitSyncResult result = doSync(repo);
            // 更新同步状态
            repo.setLastSyncStatus("success".equals(result.status()) ? "success" : "error");
            repo.setLastSyncMessage(result.message());
            repo.setLastSyncAt(LocalDateTime.now());
            skillGitRepoService.updateById(repo);
            return result;
        } finally {
            syncLocks.remove(repoUrl);
        }
    }

    // ==================== 内部同步逻辑 ====================

    private GitSyncResult doSync(SkillGitRepo repo) {
        String repoUrl = repo.getUrl();
        long startTime = System.currentTimeMillis();
        GitSkillRepository gitRepo;
        try {
            gitRepo = getOrCreateRepository(repo);
            syncWithRetry(repo);
            gitRepo = getOrCreateRepository(repo); // 重试可能替换了实例，重新获取
        } catch (Exception e) {
            log.error("Git 技能仓库同步失败: repo={}", repoUrl, e);
            return new GitSyncResult(repoUrl, "error",
                    "同步失败: " + e.getMessage(), 0, 0, List.of());
        }

        // 修复 SKILL.md frontmatter 问题（如连续 --- 块），确保 getAllSkills() 能正确解析
        fixSkillMarkdownFiles(repo);

        List<AgentSkill> skills;
        try {
            skills = gitRepo.getAllSkills();
        } catch (Exception e) {
            log.warn("加载技能列表失败，尝试从文件系统扫描: repo={}, error={}", repoUrl, e.getMessage());
            skills = loadSkillsFromDisk(repo);
        }
        if (skills.isEmpty()) {
            return new GitSyncResult(repoUrl, "success",
                    "仓库已同步，但未找到技能", 0, 0, List.of());
        }

        String conflictStrategy = repo.getConflictStrategy() != null
                ? repo.getConflictStrategy() : "skip";

        int imported = 0, skipped = 0;
        List<String> details = new ArrayList<>();
        for (AgentSkill skill : skills) {
            SkillImportResult result = importAgentSkill(skill, conflictStrategy);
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
    }

    /**
     * 执行 git sync，遇到分支不匹配（如远程使用 main 但本地缓存是 master）时
     * 自动删除本地缓存并重新克隆。
     */
    private void syncWithRetry(SkillGitRepo repo) {
        String repoUrl = repo.getUrl();
        int maxAttempts = 2;
        for (int attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
                GitSkillRepository gitRepo = getOrCreateRepository(repo);
                gitRepo.sync();
                return;
            } catch (RuntimeException e) {
                Throwable cause = e;
                boolean shouldRetry = false;
                while (cause != null) {
                    String name = cause.getClass().getName();
                    if (name.contains("RefNotAdvertisedException") || name.contains("RepositoryNotFoundException")) {
                        shouldRetry = true;
                        break;
                    }
                    cause = cause.getCause();
                }
                if (shouldRetry && attempt < maxAttempts) {
                    log.warn("仓库状态异常，删除本地缓存重新克隆: repo={}, error={}, attempt={}/{}",
                            repoUrl, e.getMessage(), attempt, maxAttempts);
                    deleteLocalRepo(repoUrl);
                    repositories.remove(repoUrl);
                } else {
                    throw e;
                }
            }
        }
    }

    /**
     * 获取或创建 GitSkillRepository 实例。
     * <p>
     * 使用配置的 localPath/{repoName} 作为克隆目标目录（非临时目录），
     * autoSync=false 以便由本服务显式控制同步时机。
     * 分支优先级：repo 级 > YAML 默认(main)。
     */
    private GitSkillRepository getOrCreateRepository(SkillGitRepo repo) {
        String repoUrl = repo.getUrl();
        return repositories.computeIfAbsent(repoUrl, url -> {
            Path repoDir = resolveRepoDir(url);
            // 清理非 Git 目录的残留，确保 GitSkillRepository 能正确克隆
            if (Files.exists(repoDir) && !Files.exists(repoDir.resolve(".git"))) {
                log.warn("本地缓存目录存在但非 Git 仓库，删除后重新克隆: {}", repoDir);
                deleteLocalRepo(url);
            }
            String branch = (repo.getBranch() != null && !repo.getBranch().isBlank()) ? repo.getBranch() : "main";
            log.info("创建 GitSkillRepository: url={}, branch={}, path={}",
                    url, branch, repoDir);
            return new GitSkillRepository(url, branch, repoDir, "git", false);
        });
    }

    // ==================== 导入 DB + 工作区 ====================

    /**
     * 从 AgentScope AgentSkill 对象导入到 LiteKnow DB + 工作区。
     *
     * @param conflictStrategy 冲突策略: skip/override/rename
     */
    private SkillImportResult importAgentSkill(AgentSkill skill, String conflictStrategy) {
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
            switch (conflictStrategy) {
                case "override" -> {
                    updateExistingSkill(existing, skill, displayName, description, category, promptHint);
                    return new SkillImportResult(true, "imported", "覆盖更新", existing.getId(), name);
                }
                case "rename" -> {
                    name = name + "_git_" + System.currentTimeMillis();
                }
                default -> { // skip
                    return new SkillImportResult(false, "skipped", "同名技能已存在", null, name);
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
        return Paths.get(config.getLocalPath(), repoName).toAbsolutePath().normalize();
    }

    /**
     * 删除仓库本地缓存，用于分支不匹配等场景重置。
     */
    private void deleteLocalRepo(String repoUrl) {
        Path repoDir = resolveRepoDir(repoUrl);
        try {
            if (Files.exists(repoDir)) {
                try (var walk = Files.walk(repoDir)) {
                    walk.sorted(java.util.Comparator.reverseOrder())
                            .forEach(p -> {
                                try { Files.deleteIfExists(p); } catch (IOException ignored) {}
                            });
                }
                log.info("本地仓库缓存已删除: {}", repoDir);
            }
        } catch (IOException e) {
            log.warn("删除本地仓库缓存失败: {}", repoDir, e);
        }
    }

    /**
     * 从磁盘手动加载技能 SKILL.md 并创建 AgentSkill。
     * 作为 getAllSkills() 失败的 fallback，逐个解析技能目录，
     * 单个技能解析失败不影响其他技能。
     */
    private List<AgentSkill> loadSkillsFromDisk(SkillGitRepo repo) {
        Path repoDir = resolveRepoDir(repo.getUrl());
        if (!Files.isDirectory(repoDir)) return List.of();

        List<AgentSkill> result = new ArrayList<>();
        try (var dirs = Files.newDirectoryStream(repoDir, Files::isDirectory)) {
            for (Path skillDir : dirs) {
                Path skillFile = skillDir.resolve("SKILL.md");
                if (!Files.exists(skillFile)) continue;
                try {
                    String raw = Files.readString(skillFile, StandardCharsets.UTF_8);
                    Map<String, String> meta = parseSimpleFrontmatter(raw);
                    String skillName = meta.remove("name");
                    String version = meta.remove("version");
                    if (skillName == null || skillName.isBlank()) {
                        log.warn("SKILL.md 缺少 name 字段, 跳过: {}", skillDir.getFileName());
                        continue;
                    }
                    result.add(SkillUtil.createFrom(skillName, meta, version));
                } catch (Exception e) {
                    log.warn("跳过无效技能: dir={}, error={}", skillDir.getFileName(), e.getMessage());
                }
            }
        } catch (IOException e) {
            log.warn("扫描技能目录失败: {}", repoDir, e);
        }
        return result;
    }

    // ==================== SKILL.md Frontmatter 修复 ====================

    /**
     * 修复仓库中所有技能 SKILL.md 的 frontmatter 问题。
     * 在 git pull 后调用，确保 getAllSkills() 能正确解析。
     */
    private void fixSkillMarkdownFiles(SkillGitRepo repo) {
        Path repoDir = resolveRepoDir(repo.getUrl());
        if (!Files.isDirectory(repoDir)) return;
        try (var dirs = Files.newDirectoryStream(repoDir, Files::isDirectory)) {
            for (Path skillDir : dirs) {
                Path skillFile = skillDir.resolve("SKILL.md");
                if (Files.isRegularFile(skillFile)) {
                    repairFrontmatter(skillFile);
                }
            }
        } catch (IOException e) {
            log.warn("扫描技能目录修复 frontmatter 失败: {}", repoDir, e);
        }
    }

    /**
     * 修复单个 SKILL.md 的 frontmatter 缺失 name 问题。
     * <p>
     * 某些 SKILL.md 的 frontmatter 被第一个 --- 过早关闭（如 AIGC 元数据在前，
     * name/description 在后但不在 frontmatter 内），导致 AgentScope 解析时
     * 因缺少 name/description 而跳过该技能。
     * 此方法检测并扩展 frontmatter 到正确的 --- 边界。
     */
    private void repairFrontmatter(Path skillFile) {
        try {
            String content = Files.readString(skillFile, StandardCharsets.UTF_8);
            if (!content.startsWith("---")) return;

            // Find first closing ---
            int firstEnd = content.indexOf("\n---", 3);
            if (firstEnd < 0) return;
            firstEnd++; // move to the ---

            String firstBlock = content.substring(3, firstEnd).trim();

            // If first block already has name, frontmatter is valid — no fix needed
            if (containsYamlKey(firstBlock, "name")) return;

            // First block lacks name. Look for the next --- that could be the real closing.
            int searchStart = firstEnd + 3; // after first closing ---
            int secondEnd = content.indexOf("\n---", searchStart);
            if (secondEnd < 0) return;
            secondEnd++;

            String secondBlock = content.substring(searchStart, secondEnd).trim();

            // If second block doesn't have name either, can't auto-fix
            if (!containsYamlKey(secondBlock, "name")) return;

            // Merge: first block content + second block content as combined frontmatter
            String body = content.substring(secondEnd + 3);
            String merged = "---\n" + firstBlock + "\n" + secondBlock + "\n---" + body;

            Files.writeString(skillFile, merged, StandardCharsets.UTF_8);
            log.info("修复 SKILL.md frontmatter (扩展过早关闭的 ---): {}",
                    skillFile.getFileName());
        } catch (IOException e) {
            log.warn("修复 SKILL.md frontmatter 失败: {}", skillFile, e);
        }
    }

    /** 检查 YAML 文本是否包含指定顶级 key。 */
    private boolean containsYamlKey(String yaml, String key) {
        return java.util.regex.Pattern.compile("^" + key + ":", java.util.regex.Pattern.MULTILINE).matcher(yaml).find();
    }

    /**
     * 简易 YAML frontmatter 解析器。
     * 提取 --- 分隔的 frontmatter 中的 key: value 对，
     * 仅支持标量值和管道/折行文本块。
     */
    private Map<String, String> parseSimpleFrontmatter(String raw) {
        Map<String, String> map = new java.util.LinkedHashMap<>();
        if (!raw.startsWith("---")) return map;
        int end = raw.indexOf("---", 3);
        if (end < 0) return map;
        String fm = raw.substring(3, end).trim();
        StringBuilder currentKey = new StringBuilder();
        StringBuilder currentValue = new StringBuilder();
        boolean inBlock = false;
        for (String line : fm.split("\n")) {
            if (inBlock) {
                if (line.startsWith("  ") || line.startsWith("\t")) {
                    currentValue.append(" ").append(line.trim());
                    continue;
                }
                inBlock = false;
                if (currentKey.length() > 0) {
                    map.put(currentKey.toString().trim(), currentValue.toString().trim());
                    currentKey.setLength(0);
                    currentValue.setLength(0);
                }
            }
            int colon = line.indexOf(':');
            if (colon < 0) continue;
            String key = line.substring(0, colon).trim();
            String val = line.substring(colon + 1).trim();
            if (val.isEmpty() || val.equals("|") || val.equals(">")) {
                inBlock = true;
                currentKey.setLength(0);
                currentValue.setLength(0);
                currentKey.append(key);
                continue;
            }
            // Only extract simple scalar values
            if (!key.isEmpty() && !val.startsWith("- ") && !val.startsWith("[")) {
                map.put(key, val);
            }
        }
        if (inBlock && currentKey.length() > 0) {
            map.put(currentKey.toString().trim(), currentValue.toString().trim());
        }
        return map;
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
