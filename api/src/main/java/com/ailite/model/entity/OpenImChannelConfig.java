package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * IM 渠道配置实体
 *
 * 存储飞书、企业微信、钉钉、微信等 IM 渠道的对接配置信息。
 * 包括 AppId、Secret、Token 等凭证信息。
 * 注意：渠道与 Agent 的路由关系由 agent_im_binding 表管理，不在本表加路由字段。
 */
@Data
@TableName("open_im_channel_config")
public class OpenImChannelConfig {

    /**
     * 配置ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 平台类型：feishu-飞书，dingtalk-钉钉，wecom-企业微信，wechat-微信
     */
    private String platformType;

    /**
     * App ID
     */
    private String appId;

    /**
     * App Secret，加密存储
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
     * Webhook URL
     */
    private String webhookUrl;

    /**
     * Token
     */
    private String token;

    /**
     * EncodingAESKey（消息加密密钥）
     */
    @TableField("encoding_aes_key")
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
     * 连接状态：connected-已连接，disconnected-未连接，error-异常
     */
    private String status;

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
     * 最大响应长度（字符数）
     */
    private Integer maxResponseLength;

    /**
     * 允许的内容类型（JSON数组）
     */
    private String allowedContentTypes;

    /**
     * 扩展配置（JSON格式）
     */
    private String extraConfig;

    /**
     * 创建时间，自动填充
     */
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    /**
     * 更新时间，自动填充
     */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;

    /**
     * 软删除标记：0-正常，1-已删除
     */
    @TableLogic
    private Integer deleted;

    /**
     * 创建者用户ID，自动填充
     */
    @TableField(fill = FieldFill.INSERT)
    private Long createdBy;

    /**
     * 最后修改者用户ID，自动填充
     */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private Long updatedBy;
}
