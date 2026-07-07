package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.model.entity.SystemConfig;
import com.ailite.service.SystemConfigService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 系统配置 Controller - 企业设置、安全设置管理
 *
 * 功能:
 * 1. 平台个性化设置: Logo、名称、主题色等
 * 2. 界面配置: 语言、时区等
 * 3. 企业信息设置
 * 4. 安全设置: 密码策略、登录安全等
 *
 * 端点:
 * - GET  /system/config: 获取所有配置
 * - GET  /system/config/{type}: 获取指定类型的配置
 * - POST /system/config: 批量保存配置
 * - POST /system/config/reset: 重置为默认配置
 */
@Slf4j
@RestController
@RequestMapping("/system")
@RequiredArgsConstructor
@RequirePermission("sys:config")
public class SystemConfigController {

    private final SystemConfigService systemConfigService;

    // 默认配置值
    private static final Map<String, String> DEFAULT_CONFIGS = new HashMap<>() {{
        // 平台个性化
        put("platformName", "轻知");
        put("platformSubName", "LiteKnow");
        put("logoUrl", "");
        put("loginBgUrl", "");
        put("faviconUrl", "");
        put("themeColor", "#2563eb");
        put("customCss", "");
        // 界面配置
        put("language", "zh-CN");
        put("timezone", "Asia/Shanghai");
        put("sidebarCollapsed", "false");
        // 企业信息
        put("enterpriseName", "");
        put("enterpriseWebsite", "");
        put("enterprisePhone", "");
        put("enterpriseEmail", "");
        put("enterpriseDescription", "");
        // 密码策略
        put("forcePasswordComplexity", "true");
        put("minPasswordLength", "8");
        put("passwordExpireDays", "90");
        put("passwordHistoryCount", "5");
        // 登录安全
        put("mfaEnabled", "false");
        put("loginFailureLock", "true");
        put("maxLoginAttempts", "5");
        put("lockDurationMinutes", "30");
        put("sessionTimeoutMinutes", "120");
        put("allowRememberMe", "true");
        // IP安全
        put("ipWhitelistEnabled", "false");
        put("ipWhitelist", "");
        put("ipBlacklistEnabled", "false");
        put("ipBlacklist", "");
    }};

    /**
     * 获取所有系统配置
     */
    @GetMapping("/config")
    public Result<Map<String, String>> getAllConfigs() {
        Map<String, String> configs = new HashMap<>(DEFAULT_CONFIGS);

        List<SystemConfig> dbConfigs = systemConfigService.list();
        for (SystemConfig config : dbConfigs) {
            if (config.getConfigValue() != null && !config.getConfigValue().isEmpty()) {
                configs.put(config.getConfigKey(), config.getConfigValue());
            }
        }

        return Result.success(configs);
    }

    /**
     * 获取指定类型的配置
     */
    @GetMapping("/config/{type}")
    public Result<Map<String, String>> getConfigsByType(@PathVariable String type) {
        Map<String, String> configs = new HashMap<>();

        // 根据类型筛选默认配置
        for (Map.Entry<String, String> entry : DEFAULT_CONFIGS.entrySet()) {
            String key = entry.getKey();
            if (type.equals("platform") && isPlatformConfig(key)) {
                configs.put(key, entry.getValue());
            } else if (type.equals("system") && isSystemConfig(key)) {
                configs.put(key, entry.getValue());
            } else if (type.equals("enterprise") && isEnterpriseConfig(key)) {
                configs.put(key, entry.getValue());
            } else if (type.equals("security") && isSecurityConfig(key)) {
                configs.put(key, entry.getValue());
            }
        }

        // 从数据库加载已保存的配置
        LambdaQueryWrapper<SystemConfig> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(SystemConfig::getConfigType, type);
        List<SystemConfig> dbConfigs = systemConfigService.list(wrapper);

        for (SystemConfig config : dbConfigs) {
            if (config.getConfigValue() != null) {
                configs.put(config.getConfigKey(), config.getConfigValue());
            }
        }

        return Result.success(configs);
    }

    /**
     * 批量保存配置
     */
    @PostMapping("/config")
    @OperationLog("保存系统配置")
    public Result<Void> saveConfigs(@RequestBody Map<String, String> configs) {
        for (Map.Entry<String, String> entry : configs.entrySet()) {
            String key = entry.getKey();
            String value = entry.getValue();

            // 允许保存所有配置（包括安全配置）
            String configType = getConfigType(key);

            // 查询是否已存在
            LambdaQueryWrapper<SystemConfig> wrapper = new LambdaQueryWrapper<>();
            wrapper.eq(SystemConfig::getConfigKey, key);
            SystemConfig existing = systemConfigService.getOne(wrapper);

            if (existing != null) {
                existing.setConfigValue(value);
                existing.setConfigType(configType);
                systemConfigService.updateById(existing);
            } else {
                SystemConfig newConfig = new SystemConfig();
                newConfig.setConfigKey(key);
                newConfig.setConfigValue(value);
                newConfig.setConfigType(configType);
                newConfig.setDescription(getConfigDescription(key));
                systemConfigService.save(newConfig);
            }
        }

        log.info("保存系统配置: {} 项", configs.size());
        return Result.success();
    }

    /**
     * 重置为默认配置
     */
    @PostMapping("/config/reset")
    @OperationLog("重置系统配置")
    public Result<Map<String, String>> resetConfigs(@RequestParam(required = false) String type) {
        if (type != null && !type.isEmpty()) {
            // 重置指定类型的配置
            LambdaQueryWrapper<SystemConfig> wrapper = new LambdaQueryWrapper<>();
            wrapper.eq(SystemConfig::getConfigType, type);
            systemConfigService.remove(wrapper);

            Map<String, String> resetConfigs = new HashMap<>();
            for (Map.Entry<String, String> entry : DEFAULT_CONFIGS.entrySet()) {
                String key = entry.getKey();
                if (matchesType(key, type)) {
                    resetConfigs.put(key, entry.getValue());
                }
            }
            return Result.success(resetConfigs);
        } else {
            // 重置所有配置
            systemConfigService.remove(null);
            return Result.success(new HashMap<>(DEFAULT_CONFIGS));
        }
    }

    // ============ 辅助方法 ============

    private boolean isPlatformConfig(String key) {
        return key.startsWith("platform") || key.equals("logoUrl") || key.equals("loginBgUrl") ||
               key.equals("faviconUrl") || key.equals("themeColor") || key.equals("customCss");
    }

    private boolean isSystemConfig(String key) {
        return key.equals("language") || key.equals("timezone") || key.equals("sidebarCollapsed");
    }

    private boolean isEnterpriseConfig(String key) {
        return key.startsWith("enterprise");
    }

    private boolean isSecurityConfig(String key) {
        return key.startsWith("password") || key.startsWith("login") || key.startsWith("mfa") ||
               key.startsWith("session") || key.startsWith("ip") || key.equals("forcePasswordComplexity") ||
               key.equals("allowRememberMe") || key.equals("maxLoginAttempts") || key.equals("lockDurationMinutes");
    }

    private boolean matchesType(String key, String type) {
        switch (type) {
            case "platform": return isPlatformConfig(key);
            case "system": return isSystemConfig(key);
            case "enterprise": return isEnterpriseConfig(key);
            case "security": return isSecurityConfig(key);
            default: return false;
        }
    }

    private String getConfigType(String key) {
        if (isPlatformConfig(key)) return "platform";
        if (isSystemConfig(key)) return "system";
        if (isEnterpriseConfig(key)) return "enterprise";
        if (isSecurityConfig(key)) return "security";
        return "other";
    }

    private String getConfigDescription(String key) {
        return "config." + key;
    }
}