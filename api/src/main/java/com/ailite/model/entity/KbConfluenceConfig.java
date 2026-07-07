package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * Confluence同步配置实体
 *
 * 存储Confluence知识库同步的配置信息。
 * 支持从Confluence空间自动同步文档到知识库。
 */
@Data
@TableName("kb_confluence_config")
public class KbConfluenceConfig {

    /**
     * 配置ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 知识库ID，关联kb_knowledge_base表
     */
    private Long knowledgeBaseId;

    /**
     * Confluence服务器URL
     */
    private String confluenceUrl;

    /**
     * Confluence用户名
     */
    private String username;

    /**
     * Confluence API Token
     */
    private String apiToken;

    /**
     * Confluence空间Key
     */
    private String spaceKey;

    /**
     * Confluence空间名称
     */
    private String spaceName;

    /**
     * 同步类型：full-全量同步，incremental-增量同步
     */
    private String syncType;

    /**
     * 是否自动同步：0-否，1-是
     */
    private Integer autoSync;

    /**
     * 同步间隔（小时）
     */
    private Integer syncIntervalHours;

    /**
     * 是否已连接：0-未连接，1-已连接
     */
    private Integer isConnected;

    /**
     * 最后同步时间戳
     */
    private Long lastSyncAt;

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