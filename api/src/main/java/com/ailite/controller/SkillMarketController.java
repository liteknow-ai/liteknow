package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.annotation.RequiresRole;
import com.ailite.config.GitSkillRepositoryConfig;
import com.ailite.harness.skill.git.GitSkillRepositoryService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 技能市场控制器 — Git 仓库同步、市场操作。
 */
@Slf4j
@RestController
@RequestMapping("/skill/market")
@RequiredArgsConstructor
@RequirePermission("skill")
public class SkillMarketController {

    private final GitSkillRepositoryService gitSyncService;
    private final GitSkillRepositoryConfig gitConfig;

    /** 查看最近一次同步结果（内存中，重启丢失） */
    private volatile Map<String, GitSkillRepositoryService.GitSyncResult> lastResults = Map.of();

    /**
     * 手动触发所有已配置 Git 仓库的同步。
     */
    @PostMapping("/sync")
    @RequiresRole({"admin", "operator"})
    public Result<List<GitSkillRepositoryService.GitSyncResult>> syncAll() {
        if (gitConfig.getUrls() == null || gitConfig.getUrls().isEmpty()) {
            return Result.fail("未配置 Git 仓库 URL（liteknow.skill.git-repository.urls）");
        }
        List<GitSkillRepositoryService.GitSyncResult> results = gitSyncService.syncAll();
        // 记录结果
        Map<String, GitSkillRepositoryService.GitSyncResult> map = new ConcurrentHashMap<>();
        for (var r : results) {
            map.put(r.repoUrl(), r);
        }
        lastResults = map;
        return Result.success(results);
    }

    /**
     * 手动同步单个 Git 仓库。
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

    /**
     * 查看 Git 仓库配置。
     */
    @GetMapping("/config")
    public Result<GitSkillRepositoryConfig> getConfig() {
        return Result.success(gitConfig);
    }
}
