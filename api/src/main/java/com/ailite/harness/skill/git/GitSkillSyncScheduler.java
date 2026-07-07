package com.ailite.harness.skill.git;

import com.ailite.config.GitSkillRepositoryConfig;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.LocalDateTime;

/**
 * Git 技能仓库定时同步调度。
 * <p>
 * 根据配置的 syncIntervalSec 定期调用 GitSkillRepositoryService.syncAll()。
 * 可通过 liteknow.skill.git-repository.auto-sync-enabled=false 关闭。
 */
@Slf4j
@Component
@ConditionalOnProperty(prefix = "liteknow.skill.git-repository", name = "auto-sync-enabled", havingValue = "true", matchIfMissing = true)
@RequiredArgsConstructor
public class GitSkillSyncScheduler {

    private final GitSkillRepositoryConfig config;
    private final GitSkillRepositoryService syncService;

    private LocalDateTime lastSyncTime = null;

    /**
     * 每 60 秒检查一次是否需要同步（基于配置的 syncIntervalSec）。
     */
    @Scheduled(fixedRate = 60_000)
    public void checkSync() {
        if (config.getUrls() == null || config.getUrls().isEmpty()) {
            return;
        }

        if (lastSyncTime != null) {
            long elapsed = Duration.between(lastSyncTime, LocalDateTime.now()).getSeconds();
            if (elapsed < config.getSyncIntervalSec()) {
                return;
            }
        }

        log.info("Git 技能仓库定时同步开始: urls={}, intervalSec={}",
                config.getUrls(), config.getSyncIntervalSec());
        var results = syncService.syncAll();
        lastSyncTime = LocalDateTime.now();

        int totalImported = results.stream().mapToInt(GitSkillRepositoryService.GitSyncResult::imported).sum();
        int totalSkipped = results.stream().mapToInt(GitSkillRepositoryService.GitSyncResult::skipped).sum();
        log.info("Git 技能仓库定时同步完成: repos={}, imported={}, skipped={}",
                results.size(), totalImported, totalSkipped);
    }
}
