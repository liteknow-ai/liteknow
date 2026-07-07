package com.ailite.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * Git 技能仓库配置。
 * <p>
 * 企业级技能市场通过 Git 仓库分发技能，支持自动/手动同步。
 */
@Data
@Component
@ConfigurationProperties(prefix = "liteknow.skill.git-repository")
public class GitSkillRepositoryConfig {

    /** 远程仓库地址列表（如 https://github.com/your-org/team-skills.git） */
    private List<String> urls = new ArrayList<>();

    /** 本地克隆目录（默认 workspace 下的 git-skills） */
    private String localPath = "git-skills";

    /** 同步间隔（秒），默认 3600（1 小时） */
    private long syncIntervalSec = 3600;

    /** 同步时是否覆盖已有同名技能（默认 skip） */
    private String conflictStrategy = "skip";

    /** Git 仓库分支（默认 main） */
    private String branch = "main";

    /** 自动同步开关（默认开启） */
    private boolean autoSyncEnabled = true;

    /** 同步超时秒数 */
    private int timeoutSec = 120;
}
