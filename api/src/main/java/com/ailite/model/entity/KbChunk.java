package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 知识库分块实体
 *
 * 存储文档解析后生成的知识片段，用于语义检索和问答。
 * 每个分块会向量化存储到向量数据库，支持相似度搜索。
 */
@Data
@TableName("kb_chunk")
public class KbChunk {

    /**
     * 分块ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 所属文档ID
     */
    private Long documentId;

    /**
     * 所属知识库ID
     */
    private Long knowledgeBaseId;

    /**
     * 分块文本内容
     */
    private String content;

    /**
     * 分块序号，在文档中的位置
     */
    private Integer chunkIndex;

    /**
     * 向量ID，向量数据库中的标识
     */
    private String vectorId;

    /**
     * Token数量统计
     */
    private Integer tokenCount;

    /**
     * 元数据JSON，包含来源信息等
     */
    private String metadata;

    /**
     * 分块状态：active-活跃，pending-待处理，failed-处理失败
     */
    private String status;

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