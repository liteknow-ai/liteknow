package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 文档版本实体
 *
 * 存储文档的历史版本信息，支持版本回溯和内容比对。
 * 记录每次文档修改的编辑者和操作日志。
 */
@Data
@TableName("kb_document_version")
public class KbDocumentVersion {

    /**
     * 版本ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 文档ID，关联kb_document表
     */
    private Long documentId;

    /**
     * 版本标识
     */
    private String version;

    /**
     * 内容哈希值，用于比对内容变化
     */
    private String contentHash;

    /**
     * 版本状态：0-草稿，1-已发布
     */
    private Integer status;

    /**
     * 版本序号
     */
    private Integer versionNum;

    /**
     * 内容差异JSON
     */
    private String contentDiff;

    /**
     * 编辑者用户ID
     */
    private Long editorId;

    /**
     * 编辑时间
     */
    private LocalDateTime editTime;

    /**
     * 操作日志描述
     */
    private String operationLog;

    /**
     * 创建时间，自动填充
     */
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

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