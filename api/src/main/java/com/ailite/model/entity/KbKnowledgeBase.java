package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 知识库实体
 *
 * 存储知识库的基本信息和配置参数。
 * 知识库是文档和知识片段的集合，支持多种分块策略和检索模式。
 */
@Data
@TableName("kb_knowledge_base")
public class KbKnowledgeBase {

    /**
     * 知识库ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 知识库名称
     */
    private String name;

    /**
     * 知识库描述
     */
    private String description;

    /**
     * 知识库分类/类型
     */
    private String category;

    /**
     * 所属用户ID
     */
    private Long userId;

    /**
     * 文档数量统计
     */
    private Integer docCount;

    /**
     * 分块数量统计
     */
    private Integer chunkCount;

    /**
     * 知识库状态：0-创建中，1-正常，2-已归档
     */
    private Integer status;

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

    // ============ 分块配置参数 ============

    /**
     * 分块策略：semantic-语义分块，fixed-固定长度，sentence-句子分块
     */
    private String chunkStrategy;

    /**
     * 分块大小（字符数）
     */
    private Integer chunkSize;

    /**
     * 分块重叠大小（字符数）
     */
    private Integer overlapSize;

    /**
     * 分块分隔符
     */
    private String separator;

    // ============ 检索配置参数 ============

    /**
     * 检索模式：semantic-语义检索，keyword-关键词检索，hybrid-混合检索
     */
    private String searchMode;

    /**
     * 相似度阈值，低于此值的结果不返回
     */
    private Double similarityThreshold;

    /**
     * 返回结果数量上限
     */
    private Integer topK;

    // ============ 文本清洗配置 ============

    /**
     * 是否启用文本清洗：0-否，1-是
     */
    private Integer enableCleaning;

    /**
     * 是否移除页眉页脚：0-否，1-是
     */
    private Integer removeHeadersFooters;

    /**
     * 是否移除空行：0-否，1-是
     */
    private Integer removeEmptyLines;

    /**
     * 是否合并短段落：0-否，1-是
     */
    private Integer mergeShortParagraphs;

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