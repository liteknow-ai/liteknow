package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 文档处理任务实体
 *
 * 存储文档解析、分块、向量化等处理任务的信息。
 * 用于追踪文档处理的进度和状态，支持任务重试。
 */
@Data
@TableName("kb_document_job")
public class KbDocumentJob {

    /**
     * 任务ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 文档ID，关联kb_document表
     */
    private Long documentId;

    /**
     * 知识库ID，关联kb_knowledge_base表
     */
    private Long knowledgeBaseId;

    /**
     * 文件标识/路径
     */
    private String fileKey;

    /**
     * 任务状态：pending-待处理，processing-处理中，completed-完成，failed-失败
     */
    private String status;

    /**
     * 重试次数
     */
    private Integer retryCount;

    /**
     * 最大重试次数
     */
    private Integer maxRetries;

    /**
     * 处理进度百分比
     */
    private Integer progress;

    /**
     * 当前处理步骤描述（如："解析文档", "正在分块 3/24", "生成向量嵌入"）
     */
    private String currentStep;

    /**
     * 错误信息
     */
    private String errorMessage;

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