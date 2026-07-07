package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 知识库文档实体
 *
 * 存储知识库中的文档信息，包括文件路径、解析状态、分块统计等。
 * 文档经过解析后生成多个分块(KbChunk)，用于语义检索。
 */
@Data
@TableName("kb_document")
public class KbDocument {

    /**
     * 文档ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 所属知识库ID
     */
    private Long knowledgeBaseId;

    /**
     * 文档名称
     */
    private String name;

    /**
     * 文件存储路径
     */
    private String filePath;

    /**
     * 文件类型：pdf、docx、txt、md等
     */
    private String fileType;

    /**
     * 文件大小（字节）
     */
    private Long fileSize;

    /**
     * 分块数量统计
     */
    private Integer chunkCount;

    /**
     * 解析状态：0-待解析，1-解析中，2-解析成功，3-解析失败
     */
    private Integer parseStatus;

    /**
     * 解析错误信息
     */
    private String parseError;

    /**
     * 文档所属用户ID
     */
    private Long userId;

    /**
     * 空间ID（与knowledgeBaseId相同）
     */
    private Long spaceId;

    /**
     * 文档内容全文
     */
    private String content;

    /**
     * 文档版本号
     */
    private Integer version;

    /**
     * 文档状态：active-活跃，archived-已归档
     */
    private String status;

    /**
     * 文档来源：upload-上传，confluence-Confluence同步，web-网页抓取
     */
    private String source;

    /**
     * 创建者用户ID
     */
    private Long creatorId;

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
     * 最后修改者用户ID，自动填充
     */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private Long updatedBy;
}