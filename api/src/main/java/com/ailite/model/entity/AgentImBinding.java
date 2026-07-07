package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * Agent-IM 渠道绑定实体
 *
 * 每个 Agent 在 settings 中配置自己的 IM 渠道绑定。
 * 一行 = 一个 Agent + 一个平台（feishu/dingtalk/wecom）+ 独立凭证。
 * AgentChannelGateway 读取本表注册 AgentScope Channel，每条 binding 自带 agentId 路由。
 */
@Data
@TableName("agent_im_binding")
public class AgentImBinding {

    /**
     * 主键
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * FK → ai_employee.id
     */
    private Long agentId;

    /**
     * 平台类型：feishu-飞书，dingtalk-钉钉，wecom-企业微信
     */
    private String platformType;

    /**
     * 渠道别名，前端显示用
     */
    private String bindingName;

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
    private String platformAgentId;

    /**
     * Token（Webhook 验证）
     */
    private String token;

    /**
     * EncodingAESKey（消息加密）
     */
    @TableField("encoding_aes_key")
    private String encodingAESKey;

    /**
     * 扩展配置（JSON格式）
     */
    private String extraConfig;

    /**
     * 连接状态：connected-已连接，disconnected-未连接，error-异常
     */
    private String status;

    /**
     * 是否启用：0-禁用，1-启用
     */
    private Integer enabled;

    /**
     * 创建时间
     */
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    /**
     * 更新时间
     */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;

    /**
     * 软删除标记：0-正常，1-已删除
     */
    @TableLogic
    private Integer deleted;

    /**
     * 创建者用户ID
     */
    @TableField(fill = FieldFill.INSERT)
    private Long createdBy;

    /**
     * 更新者用户ID
     */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private Long updatedBy;
}
