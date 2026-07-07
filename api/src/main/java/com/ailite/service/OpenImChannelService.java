package com.ailite.service;

import com.ailite.dto.OpenImChannelConfigDTO;
import com.ailite.dto.OpenPlatformApiKeyDTO;
import com.ailite.dto.OpenExternalCapabilityDTO;
import com.ailite.model.entity.OpenPlatformApiKey;
import com.ailite.model.entity.OpenImChannelConfig;
import com.ailite.model.entity.OpenExternalCapability;
import com.ailite.model.entity.OpenPlatformAccessLog;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;

import java.util.List;
import java.util.Map;

/**
 * IM 渠道配置与开放平台服务接口
 */
public interface OpenImChannelService {

    // ===== IM 渠道配置 =====

    /**
     * 获取所有 IM 渠道配置
     */
    List<OpenImChannelConfig> getAllPlatformConfigs();

    /**
     * 获取指定平台配置
     */
    OpenImChannelConfig getPlatformConfig(String platformType);

    /**
     * 更新平台配置
     */
    void updatePlatformConfig(String platformType, OpenImChannelConfigDTO dto);

    /**
     * 测试平台连接
     */
    Map<String, Object> testPlatformConnection(String platformType);

    // ===== API 密钥管理 =====

    /**
     * 获取所有API密钥
     */
    List<OpenPlatformApiKey> getAllApiKeys();

    /**
     * 创建API密钥
     */
    OpenPlatformApiKey createApiKey(OpenPlatformApiKeyDTO dto);

    /**
     * 删除API密钥
     */
    void deleteApiKey(Long id);

    /**
     * 更新API密钥状态
     */
    void updateApiKeyStatus(Long id, Integer enabled);

    /**
     * 获取API密钥统计信息
     */
    Map<String, Object> getApiKeyStats(Long id);

    // ===== 对外能力管理 =====

    /**
     * 获取所有对外能力
     */
    List<OpenExternalCapability> getAllCapabilities();

    /**
     * 获取对外能力分页列表
     */
    IPage<OpenExternalCapability> getCapabilityPage(Page<OpenExternalCapability> page, String type, String status);

    /**
     * 创建对外能力
     */
    OpenExternalCapability createCapability(OpenExternalCapabilityDTO dto);

    /**
     * 更新对外能力
     */
    void updateCapability(Long id, OpenExternalCapabilityDTO dto);

    /**
     * 删除对外能力
     */
    void deleteCapability(Long id);

    /**
     * 更新对外能力状态
     */
    void updateCapabilityStatus(Long id, String status);

    // ===== 访问日志 =====

    /**
     * 获取访问日志分页列表
     */
    IPage<OpenPlatformAccessLog> getAccessLogPage(Page<OpenPlatformAccessLog> page,
            String platform, String action, String status, String userType);

    /**
     * 获取访问日志详情
     */
    OpenPlatformAccessLog getAccessLogDetail(Long id);

    /**
     * 获取访问统计数据
     */
    Map<String, Object> getAccessStats();
}
