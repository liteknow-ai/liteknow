package com.ailite.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * 技能文件存储配置。
 */
@Data
@Component
@ConfigurationProperties(prefix = "ailite.skill.storage")
public class SkillStorageConfig {

    /** 技能文件在对象存储中的路径前缀 */
    private String packagePrefix = "skills";
}
