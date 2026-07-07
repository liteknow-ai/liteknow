package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * AgentScope 会话状态实体。
 * <p>
 * 按 (user_id, session_id, state_key) 维度存储 AgentState JSON 快照，
 * 用于 HarnessAgent 的会话运行时状态持久化。
 * 与现有 L1/L2/L3 记忆系统（agent_conversation_memory / agent_long_term_memory）独立。
 */
@Data
@TableName("agent_session_state")
public class AgentSessionState {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /** 用户 ID（null=匿名会话） */
    private String userId;

    /** 会话 ID */
    private String sessionId;

    /** 状态键，如 "agent_state" */
    private String stateKey;

    /** 状态值 JSON（AgentState 序列化内容） */
    private String stateValue;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
