package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * Confluence同步记录实体
 *
 * 存储Confluence同步任务的历史记录。
 * 记录每次同步的页面数量、成功/失败统计等信息。
 */
@Data
@TableName("kb_confluence_sync_record")
public class KbConfluenceSyncRecord {

    /**
     * 记录ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 配置ID，关联kb_confluence_config表
     */
    private Long configId;

    /**
     * 知识库ID，关联kb_knowledge_base表
     */
    private Long knowledgeBaseId;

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
     * 同步状态：running-进行中，completed-完成，failed-失败
     */
    private String status;

    /**
     * 同步页面总数
     */
    private Integer pageCount;

    /**
     * 成功同步数量
     */
    private Integer successCount;

    /**
     * 失败同步数量
     */
    private Integer failCount;

    /**
     * 错误信息
     */
    private String errorMessage;

    /**
     * 开始同步时间
     */
    private LocalDateTime startedAt;

    /**
     * 完成同步时间
     */
    private LocalDateTime completedAt;

    /**
     * 创建时间，自动填充
     */
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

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