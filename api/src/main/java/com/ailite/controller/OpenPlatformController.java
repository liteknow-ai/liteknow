package com.ailite.controller;

import com.ailite.harness.agentscope.AgentChannelGateway;
import com.ailite.common.Result;
import com.ailite.common.ResultCode;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.exception.BusinessException;
import com.ailite.dto.OpenPlatformApiKeyDTO;
import com.ailite.dto.OpenImChannelConfigDTO;
import com.ailite.dto.OpenExternalCapabilityDTO;
import com.ailite.model.entity.OpenPlatformApiKey;
import com.ailite.model.entity.OpenImChannelConfig;
import com.ailite.model.entity.OpenExternalCapability;
import com.ailite.model.entity.OpenPlatformAccessLog;
import com.ailite.service.OpenImChannelService;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * 开放平台控制器
 *
 * 提供第三方应用接入所需的API Key管理、平台配置、对外能力发布、访问日志查询等功能。
 * 支持飞书、企业微信、微信等平台的对接配置。
 */
@RestController
@RequestMapping("/open-platform")
@RequiredArgsConstructor
@RequirePermission("sys:config")
public class OpenPlatformController {

    private final OpenImChannelService openImChannelService;
    private final AgentChannelGateway channelGateway;

    /**
     * 获取所有平台配置
     */
    @GetMapping("/platforms")
    public Result<List<OpenImChannelConfig>> getAllPlatformConfigs() {
        List<OpenImChannelConfig> configs = openImChannelService.getAllPlatformConfigs();
        return Result.success(configs);
    }

    /**
     * 获取指定平台配置
     */
    @GetMapping("/platforms/{platformType}")
    public Result<OpenImChannelConfig> getPlatformConfig(@PathVariable String platformType) {
        OpenImChannelConfig config = openImChannelService.getPlatformConfig(platformType);
        if (config == null) {
            throw new BusinessException(ResultCode.NOT_FOUND, "平台配置不存在");
        }
        return Result.success(config);
    }

    /**
     * 更新平台配置
     */
    @PutMapping("/platforms/{platformType}")
    @OperationLog("更新平台配置")
    public Result<Void> updatePlatformConfig(@PathVariable String platformType, @RequestBody OpenImChannelConfigDTO dto) {
        openImChannelService.updatePlatformConfig(platformType, dto);
        channelGateway.refreshChannels();
        return Result.success();
    }

    /**
     * 测试平台连接
     */
    @PostMapping("/platforms/{platformType}/test")
    @OperationLog("测试平台连接")
    public Result<Map<String, Object>> testPlatformConnection(@PathVariable String platformType) {
        Map<String, Object> result = openImChannelService.testPlatformConnection(platformType);
        return Result.success(result);
    }

    /**
     * 获取所有API密钥
     */
    @GetMapping("/api-keys")
    public Result<List<OpenPlatformApiKey>> getAllApiKeys() {
        List<OpenPlatformApiKey> apiKeys = openImChannelService.getAllApiKeys();
        return Result.success(apiKeys);
    }

    /**
     * 创建API密钥
     */
    @PostMapping("/api-keys")
    @OperationLog("创建API密钥")
    public Result<OpenPlatformApiKey> createApiKey(@RequestBody OpenPlatformApiKeyDTO dto) {
        OpenPlatformApiKey apiKey = openImChannelService.createApiKey(dto);
        return Result.success(apiKey);
    }

    /**
     * 删除API密钥
     */
    @DeleteMapping("/api-keys/{id}")
    @OperationLog("删除API密钥")
    public Result<Void> deleteApiKey(@PathVariable Long id) {
        openImChannelService.deleteApiKey(id);
        return Result.success();
    }

    /**
     * 更新API密钥状态
     */
    @PutMapping("/api-keys/{id}/status")
    @OperationLog("更新API密钥状态")
    public Result<Void> updateApiKeyStatus(@PathVariable Long id, @RequestParam Integer enabled) {
        openImChannelService.updateApiKeyStatus(id, enabled);
        return Result.success();
    }

    /**
     * 获取API密钥统计
     */
    @GetMapping("/api-keys/{id}/stats")
    public Result<Map<String, Object>> getApiKeyStats(@PathVariable Long id) {
        Map<String, Object> stats = openImChannelService.getApiKeyStats(id);
        return Result.success(stats);
    }

    /**
     * 获取对外能力列表
     */
    @GetMapping("/capabilities")
    public Result<List<OpenExternalCapability>> getAllCapabilities() {
        List<OpenExternalCapability> capabilities = openImChannelService.getAllCapabilities();
        return Result.success(capabilities);
    }

    /**
     * 获取对外能力分页列表
     */
    @GetMapping("/capabilities/page")
    public Result<IPage<OpenExternalCapability>> getCapabilityPage(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int pageSize,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) String status) {
        Page<OpenExternalCapability> pageParam = new Page<>(page, pageSize);
        IPage<OpenExternalCapability> result = openImChannelService.getCapabilityPage(pageParam, type, status);
        return Result.success(result);
    }

    /**
     * 创建对外能力
     */
    @PostMapping("/capabilities")
    @OperationLog("创建对外能力")
    public Result<OpenExternalCapability> createCapability(@RequestBody OpenExternalCapabilityDTO dto) {
        OpenExternalCapability capability = openImChannelService.createCapability(dto);
        channelGateway.refreshChannels();
        return Result.success(capability);
    }

    /**
     * 更新对外能力
     */
    @PutMapping("/capabilities/{id}")
    @OperationLog("更新对外能力")
    public Result<Void> updateCapability(@PathVariable Long id, @RequestBody OpenExternalCapabilityDTO dto) {
        openImChannelService.updateCapability(id, dto);
        channelGateway.refreshChannels();
        return Result.success();
    }

    /**
     * 删除对外能力
     */
    @DeleteMapping("/capabilities/{id}")
    @OperationLog("删除对外能力")
    public Result<Void> deleteCapability(@PathVariable Long id) {
        openImChannelService.deleteCapability(id);
        channelGateway.refreshChannels();
        return Result.success();
    }

    /**
     * 更新对外能力状态
     */
    @PutMapping("/capabilities/{id}/status")
    @OperationLog("更新对外能力状态")
    public Result<Void> updateCapabilityStatus(@PathVariable Long id, @RequestParam String status) {
        openImChannelService.updateCapabilityStatus(id, status);
        channelGateway.refreshChannels();
        return Result.success();
    }

    /**
     * 获取访问日志分页列表
     */
    @GetMapping("/access-logs")
    public Result<IPage<OpenPlatformAccessLog>> getAccessLogPage(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int pageSize,
            @RequestParam(required = false) String platform,
            @RequestParam(required = false) String action,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String userType,
            @RequestParam(required = false) @DateTimeFormat(pattern = "yyyy-MM-dd HH:mm:ss") LocalDateTime startTime,
            @RequestParam(required = false) @DateTimeFormat(pattern = "yyyy-MM-dd HH:mm:ss") LocalDateTime endTime) {
        Page<OpenPlatformAccessLog> pageParam = new Page<>(page, pageSize);
        IPage<OpenPlatformAccessLog> result = openImChannelService.getAccessLogPage(pageParam, platform, action, status, userType);
        return Result.success(result);
    }

    /**
     * 获取访问日志详情
     */
    @GetMapping("/access-logs/{id}")
    public Result<OpenPlatformAccessLog> getAccessLogDetail(@PathVariable Long id) {
        OpenPlatformAccessLog log = openImChannelService.getAccessLogDetail(id);
        return Result.success(log);
    }

    /**
     * 获取访问统计数据
     */
    @GetMapping("/access-logs/stats")
    public Result<Map<String, Object>> getAccessStats() {
        Map<String, Object> stats = openImChannelService.getAccessStats();
        return Result.success(stats);
    }

    /**
     * 手动刷新所有 IM 通道路由配置
     */
    @PostMapping("/channels/refresh")
    @OperationLog("手动刷新 IM 通道")
    public Result<Void> refreshChannels() {
        channelGateway.refreshChannels();
        return Result.success();
    }
}