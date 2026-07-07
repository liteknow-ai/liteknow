package com.ailite.dto;

import lombok.Data;

/**
 * IM 渠道配置 DTO
 */
@Data
public class OpenImChannelConfigDTO {

    /**
     * App ID
     */
    private String appId;

    /**
     * App Secret
     */
    private String appSecret;

    /**
     * 企业ID（企业微信专用）
     */
    private String corpId;

    /**
     * AgentId（企业微信专用）
     */
    private String agentId;

    /**
     * Token
     */
    private String token;

    /**
     * EncodingAESKey
     */
    private String encodingAESKey;

    /**
     * 小程序AppId（微信专用）
     */
    private String miniProgramAppId;

    /**
     * 小程序Secret（微信专用）
     */
    private String miniProgramSecret;

    /**
     * 是否启用：0-禁用，1-启用
     */
    private Integer enabled;

    /**
     * 安全级别：low-低，medium-中，high-高
     */
    private String securityLevel;

    /**
     * 是否需要审计：0-否，1-是
     */
    private Integer requireAudit;

    /**
     * 最大响应长度
     */
    private Integer maxResponseLength;

    /**
     * 允许的内容类型
     */
    private String allowedContentTypes;
}
