package com.ailite.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * 技能市场 Hub 导入配置。
 * <p>
 * 控制从外部 URL 导入 SKILL.md 的域名白名单和超时时间。
 */
@Data
@Component
@ConfigurationProperties(prefix = "liteknow.skill.hub")
public class SkillHubConfig {

    /** 允许导入的 URL 前缀白名单（为空则不限制） */
    private List<String> allowedPrefixes = List.of();

    /** HTTP 获取超时（秒） */
    private int timeoutSec = 15;
}
