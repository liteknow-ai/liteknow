package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * QA对话会话实体
 *
 * 存储问答对话的会话信息，包括标题、消息数统计等。
 * 一个会话包含多条消息记录(QaMessage)。
 */
@Data
@TableName("qa_conversation")
public class QaConversation {

    /**
     * 会话ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 会话标题
     */
    private String title;

    /**
     * 所属用户ID
     */
    private Long userId;

    /**
     * 关联知识库ID
     */
    private Long knowledgeBaseId;

    /**
     * 消息数量统计
     */
    private Integer messageCount;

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