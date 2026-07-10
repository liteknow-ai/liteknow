package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.annotation.RequiresRole;
import com.ailite.harness.skill.git.GitSkillRepositoryService;
import com.ailite.model.entity.Skill;
import com.ailite.model.entity.SkillGitRepo;
import com.ailite.service.SkillGitRepoService;
import com.ailite.service.SkillService;
import com.ailite.service.SkillStorageService;
import com.alibaba.fastjson2.JSON;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 技能市场控制器 — Git 仓库 CRUD + 同步管理。
 * <p>
 * Git 仓库地址通过 admin → skill 管理维护（非 YAML 配置）。
 */
@Slf4j
@RestController
@RequestMapping("/skill/market")
@RequiredArgsConstructor
@RequirePermission("skill")
public class SkillMarketController {

    private final GitSkillRepositoryService gitSyncService;
    private final SkillGitRepoService skillGitRepoService;
    private final SkillService skillService;
    private final SkillStorageService skillStorageService;

    /** 查看最近一次同步结果（内存中，重启丢失） */
    private volatile Map<String, GitSkillRepositoryService.GitSyncResult> lastResults = Map.of();

    // ==================== 仓库 CRUD ====================

    @GetMapping("/repos")
    @RequiresRole({"admin", "operator"})
    public Result<List<SkillGitRepo>> listRepos() {
        return Result.success(skillGitRepoService.list());
    }

    @GetMapping("/repos/{id}")
    @RequiresRole({"admin", "operator"})
    public Result<SkillGitRepo> getRepo(@PathVariable Long id) {
        SkillGitRepo repo = skillGitRepoService.getById(id);
        if (repo == null) return Result.fail("仓库不存在");
        return Result.success(repo);
    }

    @PostMapping("/repos")
    @RequiresRole({"admin", "operator"})
    public Result<SkillGitRepo> createRepo(@RequestBody SkillGitRepo repo) {
        skillGitRepoService.save(repo);
        log.info("Git 技能仓库已创建: name={}, url={}", repo.getName(), repo.getUrl());
        return Result.success(repo);
    }

    @PutMapping("/repos/{id}")
    @RequiresRole({"admin", "operator"})
    public Result<SkillGitRepo> updateRepo(@PathVariable Long id, @RequestBody SkillGitRepo repo) {
        repo.setId(id);
        skillGitRepoService.updateById(repo);
        log.info("Git 技能仓库已更新: id={}, name={}", id, repo.getName());
        return Result.success(repo);
    }

    @DeleteMapping("/repos/{id}")
    @RequiresRole({"admin", "operator"})
    public Result<Void> deleteRepo(@PathVariable Long id) {
        skillGitRepoService.removeById(id);
        log.info("Git 技能仓库已删除: id={}", id);
        return Result.success();
    }

    // ==================== 同步 ====================

    /**
     * 手动触发所有已启用 Git 仓库的同步。
     */
    @PostMapping("/sync")
    @RequiresRole({"admin", "operator"})
    public Result<List<GitSkillRepositoryService.GitSyncResult>> syncAll() {
        List<GitSkillRepositoryService.GitSyncResult> results = gitSyncService.syncAll();
        Map<String, GitSkillRepositoryService.GitSyncResult> map = new ConcurrentHashMap<>();
        for (var r : results) {
            map.put(r.repoUrl(), r);
        }
        lastResults = map;
        return Result.success(results);
    }

    /**
     * 手动同步指定 Git 仓库。
     */
    @PostMapping("/sync/{repoUrl}")
    @RequiresRole({"admin", "operator"})
    public Result<GitSkillRepositoryService.GitSyncResult> syncSingle(@PathVariable String repoUrl) {
        GitSkillRepositoryService.GitSyncResult result = gitSyncService.syncSingle(repoUrl);
        return Result.success(result);
    }

    /**
     * 查看最近一次同步结果。
     */
    @GetMapping("/sync/result")
    @RequiresRole({"admin", "operator"})
    public Result<Map<String, GitSkillRepositoryService.GitSyncResult>> getSyncResults() {
        return Result.success(lastResults);
    }

    // ==================== SkillHub 市场 ====================

    /**
     * 获取 SkillHub 市场列表 — 返回所有已发布的技能（含 Git 导入的）。
     */
    @GetMapping("/list")
    public Result<List<MarketSkill>> listMarketSkills() {
        List<Skill> skills = skillService.lambdaQuery()
                .in(Skill::getState, "published", "draft")
                .orderByDesc(Skill::getUpdatedAt)
                .list();
        List<MarketSkill> marketSkills = skills.stream()
                .map(this::toMarketSkill)
                .toList();
        return Result.success(marketSkills);
    }

    /**
     * 安装市场技能（Git 导入的技能已存在于系统，此操作用于后续绑定/激活）。
     */
    @PostMapping("/{id}/install")
    public Result<Void> installMarketSkill(@PathVariable String id) {
        Skill skill = skillService.getById(Long.parseLong(id));
        if (skill == null) {
            return Result.fail("技能不存在");
        }
        log.info("市场技能已安装: name={}, id={}", skill.getName(), id);
        return Result.success();
    }

    private MarketSkill toMarketSkill(Skill skill) {
        List<String> tags = null;
        if (skill.getTags() != null && !skill.getTags().isBlank()) {
            try {
                tags = JSON.parseArray(skill.getTags(), String.class);
            } catch (Exception e) {
                log.warn("解析 tags 失败: skillId={}", skill.getId(), e);
            }
        }
        String readme = skillStorageService.readSkillMarkdown(skill.getId()).orElse(null);
        return new MarketSkill(
                String.valueOf(skill.getId()),
                skill.getName(),
                skill.getDisplayName(),
                skill.getDescription(),
                skill.getCategory(),
                skill.getIcon(),
                tags,
                skill.getVersion() != null ? String.valueOf(skill.getVersion()) : "1",
                null,
                true,
                true,
                false,
                readme,
                null
        );
    }

    /**
     * SkillHub 市场技能 DTO。
     */
    public record MarketSkill(
            String id,
            String name,
            String displayName,
            String description,
            String category,
            String icon,
            List<String> tags,
            String version,
            String author,
            boolean installed,
            boolean installable,
            boolean updateAvailable,
            String readme,
            List<ToolDefinition> toolDefinitions
    ) {}

    public record ToolDefinition(
            String name,
            String description,
            Map<String, Object> inputSchema
    ) {}
}
