package com.ailite.service.impl;

import com.ailite.harness.agentscope.AgentChannelGateway;
import com.ailite.dto.OpenPlatformApiKeyDTO;
import com.ailite.dto.OpenImChannelConfigDTO;
import com.ailite.dto.OpenExternalCapabilityDTO;
import com.ailite.common.ResultCode;
import com.ailite.common.exception.BusinessException;
import com.ailite.mapper.OpenPlatformApiKeyMapper;
import com.ailite.mapper.OpenImChannelConfigMapper;
import com.ailite.mapper.OpenExternalCapabilityMapper;
import com.ailite.mapper.OpenPlatformAccessLogMapper;
import com.ailite.model.entity.OpenPlatformApiKey;
import com.ailite.model.entity.OpenImChannelConfig;
import com.ailite.model.entity.OpenExternalCapability;
import com.ailite.model.entity.OpenPlatformAccessLog;
import com.ailite.service.OpenImChannelService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;

/**
 * IM 渠道配置与开放平台服务实现
 */
@Service
@RequiredArgsConstructor
public class OpenImChannelServiceImpl implements OpenImChannelService {

    private final OpenPlatformApiKeyMapper apiKeyMapper;
    private final OpenImChannelConfigMapper configMapper;
    private final OpenExternalCapabilityMapper capabilityMapper;
    private final OpenPlatformAccessLogMapper accessLogMapper;
    private final ObjectMapper objectMapper;

    @Lazy
    @Autowired
    private AgentChannelGateway channelGateway;

    // ===== IM 渠道配置 =====

    @Override
    public List<OpenImChannelConfig> getAllPlatformConfigs() {
        LambdaQueryWrapper<OpenImChannelConfig> wrapper = new LambdaQueryWrapper<>();
        wrapper.orderByAsc(OpenImChannelConfig::getPlatformType);
        return configMapper.selectList(wrapper);
    }

    @Override
    public OpenImChannelConfig getPlatformConfig(String platformType) {
        LambdaQueryWrapper<OpenImChannelConfig> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(OpenImChannelConfig::getPlatformType, platformType);
        return configMapper.selectOne(wrapper);
    }

    @Override
    @Transactional
    public void updatePlatformConfig(String platformType, OpenImChannelConfigDTO dto) {
        OpenImChannelConfig config = getPlatformConfig(platformType);
        if (config == null) {
            config = new OpenImChannelConfig();
            config.setPlatformType(platformType);
            config.setStatus("disconnected");
        }

        config.setAppId(dto.getAppId());
        config.setAppSecret(dto.getAppSecret());
        config.setCorpId(dto.getCorpId());
        config.setAgentId(dto.getAgentId());
        config.setToken(dto.getToken());
        config.setEncodingAESKey(dto.getEncodingAESKey());
        config.setMiniProgramAppId(dto.getMiniProgramAppId());
        config.setMiniProgramSecret(dto.getMiniProgramSecret());
        config.setEnabled(dto.getEnabled());
        config.setSecurityLevel(dto.getSecurityLevel());
        config.setRequireAudit(dto.getRequireAudit());
        config.setMaxResponseLength(dto.getMaxResponseLength());
        config.setAllowedContentTypes(dto.getAllowedContentTypes());

        if (config.getId() == null) {
            configMapper.insert(config);
        } else {
            configMapper.updateById(config);
        }
    }

    @Override
    public Map<String, Object> testPlatformConnection(String platformType) {
        OpenImChannelConfig config = getPlatformConfig(platformType);
        if (config == null) {
            Map<String, Object> result = new HashMap<>();
            result.put("success", false);
            result.put("message", "openPlatform.config.notConfigured");
            return result;
        }

        Map<String, Object> result = channelGateway.testConnection(config);

        if ((boolean) result.get("success")) {
            config.setStatus("connected");
        } else {
            config.setStatus("error");
        }
        configMapper.updateById(config);

        return result;
    }

    // ===== API 密钥管理 =====

    @Override
    public List<OpenPlatformApiKey> getAllApiKeys() {
        LambdaQueryWrapper<OpenPlatformApiKey> wrapper = new LambdaQueryWrapper<>();
        wrapper.orderByDesc(OpenPlatformApiKey::getCreatedAt);
        return apiKeyMapper.selectList(wrapper);
    }

    @Override
    @Transactional
    public OpenPlatformApiKey createApiKey(OpenPlatformApiKeyDTO dto) {
        OpenPlatformApiKey apiKey = new OpenPlatformApiKey();
        apiKey.setName(dto.getName());
        apiKey.setApiKey(generateApiKey());
        apiKey.setEnabled(dto.getEnabled() != null ? dto.getEnabled() : 1);
        apiKey.setExpireTime(dto.getExpireTime());
        apiKey.setTotalCalls(0L);
        apiKey.setMonthlyCalls(0L);

        apiKeyMapper.insert(apiKey);
        return apiKey;
    }

    private String generateApiKey() {
        return "ak_" + UUID.randomUUID().toString().replace("-", "").substring(0, 24);
    }

    @Override
    @Transactional
    public void deleteApiKey(Long id) {
        OpenPlatformApiKey apiKey = apiKeyMapper.selectById(id);
        if (apiKey == null) {
            throw new BusinessException(ResultCode.NOT_FOUND, "openPlatform.apiKey.notFound");
        }
        apiKeyMapper.deleteById(id);
    }

    @Override
    @Transactional
    public void updateApiKeyStatus(Long id, Integer enabled) {
        OpenPlatformApiKey apiKey = apiKeyMapper.selectById(id);
        if (apiKey == null) {
            throw new BusinessException(ResultCode.NOT_FOUND, "openPlatform.apiKey.notFound");
        }
        apiKey.setEnabled(enabled);
        apiKeyMapper.updateById(apiKey);
    }

    @Override
    public Map<String, Object> getApiKeyStats(Long id) {
        OpenPlatformApiKey apiKey = apiKeyMapper.selectById(id);
        if (apiKey == null) {
            throw new BusinessException(ResultCode.NOT_FOUND, "openPlatform.apiKey.notFound");
        }

        Map<String, Object> stats = new HashMap<>();
        stats.put("totalCalls", apiKey.getTotalCalls());
        stats.put("monthlyCalls", apiKey.getMonthlyCalls());

        LambdaQueryWrapper<OpenPlatformAccessLog> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(OpenPlatformAccessLog::getApiKeyId, id);
        Long errorCount = accessLogMapper.selectCount(wrapper.eq(OpenPlatformAccessLog::getStatus, "error"));
        stats.put("errorCount", errorCount);

        if (apiKey.getTotalCalls() > 0) {
            stats.put("usagePercent", (double) apiKey.getMonthlyCalls() / apiKey.getTotalCalls() * 100);
        } else {
            stats.put("usagePercent", 0.0);
        }

        return stats;
    }

    // ===== 对外能力管理 =====

    @Override
    public List<OpenExternalCapability> getAllCapabilities() {
        LambdaQueryWrapper<OpenExternalCapability> wrapper = new LambdaQueryWrapper<>();
        wrapper.orderByDesc(OpenExternalCapability::getCreatedAt);
        return capabilityMapper.selectList(wrapper);
    }

    @Override
    public IPage<OpenExternalCapability> getCapabilityPage(Page<OpenExternalCapability> page, String type, String status) {
        LambdaQueryWrapper<OpenExternalCapability> wrapper = new LambdaQueryWrapper<>();
        if (type != null && !type.isEmpty()) {
            wrapper.eq(OpenExternalCapability::getType, type);
        }
        if (status != null && !status.isEmpty()) {
            wrapper.eq(OpenExternalCapability::getStatus, status);
        }
        wrapper.orderByDesc(OpenExternalCapability::getCreatedAt);
        return capabilityMapper.selectPage(page, wrapper);
    }

    @Override
    @Transactional
    public OpenExternalCapability createCapability(OpenExternalCapabilityDTO dto) {
        OpenExternalCapability capability = new OpenExternalCapability();
        capability.setType(dto.getType());
        capability.setName(dto.getName());
        capability.setDescription(dto.getDescription());
        capability.setSourceId(dto.getSourceId());
        capability.setEndpoint(generateEndpoint(dto.getType(), dto.getSourceId()));
        capability.setAccessKey(generateAccessKey());

        try {
            capability.setChannels(objectMapper.writeValueAsString(dto.getChannels()));
        } catch (JsonProcessingException e) {
            capability.setChannels("[]");
        }

        capability.setStatus("active");
        capability.setAllowAnonymous(dto.getAllowAnonymous() != null ? dto.getAllowAnonymous() : 0);
        capability.setRateLimit(dto.getRateLimit() != null ? dto.getRateLimit() : 100);
        capability.setResponseMode(dto.getResponseMode() != null ? dto.getResponseMode() : "sync");
        capability.setTimeout(dto.getTimeout() != null ? dto.getTimeout() : 30);

        capabilityMapper.insert(capability);
        return capability;
    }

    private String generateEndpoint(String type, Long sourceId) {
        return "/api/external/" + type + "/" + sourceId + "-v1";
    }

    private String generateAccessKey() {
        return "sk-ext-" + System.currentTimeMillis() + "-" + UUID.randomUUID().toString().substring(0, 6);
    }

    @Override
    @Transactional
    public void updateCapability(Long id, OpenExternalCapabilityDTO dto) {
        OpenExternalCapability capability = capabilityMapper.selectById(id);
        if (capability == null) {
            throw new BusinessException(ResultCode.NOT_FOUND, "openPlatform.capability.notFound");
        }

        capability.setName(dto.getName());
        capability.setDescription(dto.getDescription());

        try {
            capability.setChannels(objectMapper.writeValueAsString(dto.getChannels()));
        } catch (JsonProcessingException e) {
            capability.setChannels("[]");
        }

        capability.setAllowAnonymous(dto.getAllowAnonymous());
        capability.setRateLimit(dto.getRateLimit());
        capability.setResponseMode(dto.getResponseMode());
        capability.setTimeout(dto.getTimeout());

        capabilityMapper.updateById(capability);
    }

    @Override
    @Transactional
    public void deleteCapability(Long id) {
        OpenExternalCapability capability = capabilityMapper.selectById(id);
        if (capability == null) {
            throw new BusinessException(ResultCode.NOT_FOUND, "openPlatform.capability.notFound");
        }
        capabilityMapper.deleteById(id);
    }

    @Override
    @Transactional
    public void updateCapabilityStatus(Long id, String status) {
        OpenExternalCapability capability = capabilityMapper.selectById(id);
        if (capability == null) {
            throw new BusinessException(ResultCode.NOT_FOUND, "openPlatform.capability.notFound");
        }
        capability.setStatus(status);
        capabilityMapper.updateById(capability);
    }

    // ===== 访问日志 =====

    @Override
    public IPage<OpenPlatformAccessLog> getAccessLogPage(Page<OpenPlatformAccessLog> page,
            String platform, String action, String status, String userType) {
        LambdaQueryWrapper<OpenPlatformAccessLog> wrapper = new LambdaQueryWrapper<>();
        if (platform != null && !platform.isEmpty()) {
            wrapper.eq(OpenPlatformAccessLog::getPlatform, platform);
        }
        if (action != null && !action.isEmpty()) {
            wrapper.eq(OpenPlatformAccessLog::getAction, action);
        }
        if (status != null && !status.isEmpty()) {
            wrapper.eq(OpenPlatformAccessLog::getStatus, status);
        }
        if (userType != null && !userType.isEmpty()) {
            wrapper.eq(OpenPlatformAccessLog::getUserType, userType);
        }
        wrapper.orderByDesc(OpenPlatformAccessLog::getAccessTime);
        return accessLogMapper.selectPage(page, wrapper);
    }

    @Override
    public OpenPlatformAccessLog getAccessLogDetail(Long id) {
        OpenPlatformAccessLog log = accessLogMapper.selectById(id);
        if (log == null) {
            throw new BusinessException(ResultCode.NOT_FOUND, "openPlatform.accessLog.notFound");
        }
        return log;
    }

    @Override
    public Map<String, Object> getAccessStats() {
        Map<String, Object> stats = new HashMap<>();

        LambdaQueryWrapper<OpenPlatformAccessLog> wrapper = new LambdaQueryWrapper<>();
        stats.put("total", accessLogMapper.selectCount(wrapper));

        wrapper.eq(OpenPlatformAccessLog::getAccessTime, LocalDateTime.now().toLocalDate());
        stats.put("today", accessLogMapper.selectCount(wrapper));

        wrapper.clear();
        wrapper.eq(OpenPlatformAccessLog::getUserType, "external");
        stats.put("external", accessLogMapper.selectCount(wrapper));

        wrapper.clear();
        wrapper.eq(OpenPlatformAccessLog::getIsSensitive, 1);
        stats.put("sensitive", accessLogMapper.selectCount(wrapper));

        wrapper.clear();
        wrapper.eq(OpenPlatformAccessLog::getStatus, "blocked");
        stats.put("blocked", accessLogMapper.selectCount(wrapper));

        wrapper.clear();
        wrapper.eq(OpenPlatformAccessLog::getStatus, "error");
        stats.put("errors", accessLogMapper.selectCount(wrapper));

        return stats;
    }
}
