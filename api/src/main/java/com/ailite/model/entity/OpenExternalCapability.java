package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 对外能力发布实体
 *
 * 存储对外发布的智能体、知识库、工作流等能力信息。
 * 支持多渠道发布、访问控制、速率限制等配置。
 */
@Data
@TableName("open_external_capability")
public class OpenExternalCapability {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 能力类型：agent-智能体，knowledge-知识库，workflow-工作流
     */
    private String type;

    /**
     * 对外服务名称
     */
    private String name;

    /**
     * 对外服务描述
     */
    private String description;

    /**
     * 源资源ID（智能体ID/知识库ID/工作流ID）
     */
    private Long sourceId;

    /**
     * API端点路径
     */
    private String endpoint;

    /**
     * 访问密钥
     */
    private String accessKey;

    /**
     * 发布渠道（JSON数组：feishu/wecom/wechat）
     */
    private String channels;

    /**
     * 状态：active-活跃，inactive-停用
     */
    private String status;

    /**
     * 是否允许匿名访问：0-否，1-是
     */
    private Integer allowAnonymous;

    /**
     * 速率限制（次/分钟）
     */
    private Integer rateLimit;

    /**
     * 响应模式：sync-同步，async-异步
     */
    private String responseMode;

    /**
     * 超时时间（秒）
     */
    private Integer timeout;

    /**
     * 扩展配置（JSON格式）
     */
    private String extraConfig;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;

    @TableLogic
    private Integer deleted;

    @TableField(fill = FieldFill.INSERT)
    private Long createdBy;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private Long updatedBy;
}
