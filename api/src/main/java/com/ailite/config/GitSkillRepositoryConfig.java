package com.ailite.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * Git 技能仓库部署配置。
 * <p>
 * 仅包含部署级配置（仓库地址等业务数据通过 admin → skill 管理维护）。
 */
@Data
@Component
@ConfigurationProperties(prefix = "liteknow.skill.git-repository")
public class GitSkillRepositoryConfig {

    /** 本地克隆目录（默认 workspace 下的 git-skills） */
    private String localPath = "git-skills";

    /** 同步间隔（秒），默认 3600（1 小时） */
    private long syncIntervalSec = 3600;

    /** 自动同步开关（默认开启） */
    private boolean autoSyncEnabled = true;

    /** 同步超时秒数 */
    private int timeoutSec = 120;
}
