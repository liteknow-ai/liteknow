package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * Agent 会话元数据 — 用于历史会话列表功能。
 */
@Data
@TableName("agent_session")
public class AgentSession {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private String userId;

    private Long agentId;

    private String sessionId;

    /** 会话标题（首条消息摘要） */
    private String title;

    /** 消息数 */
    private Integer messageCount;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
