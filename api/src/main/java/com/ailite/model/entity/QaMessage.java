package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * QA对话消息实体
 *
 * 存储问答对话中的单条消息记录。
 * 包括用户提问和AI回答，以及来源引用和耗时等信息。
 */
@Data
@TableName("qa_message")
public class QaMessage {

    /**
     * 消息ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 所属会话ID，关联qa_conversation表
     */
    private Long conversationId;

    /**
     * 消息角色：user-用户，assistant-AI助手
     */
    private String role;

    /**
     * 消息内容
     */
    private String content;

    /**
     * 来源引用JSON，知识库检索结果
     */
    private String sources;

    /**
     * Token数量统计
     */
    private Integer tokenCount;

    /**
     * 处理耗时（毫秒）
     */
    private Integer duration;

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