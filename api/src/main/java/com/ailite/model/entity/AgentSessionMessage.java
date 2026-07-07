package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * Agent 会话消息 — 持久化每轮对话的用户输入和 AI 回复。
 * <p>
 * 每轮对话产生 2 条记录（sequence_number 偶数 = user, 奇数 = assistant），
 * 用于历史会话恢复和跨设备同步。
 */
@Data
@TableName("agent_session_message")
public class AgentSessionMessage {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /** 会话 ID（对应 agent_session.session_id） */
    private String sessionId;

    /** 消息角色：user / assistant */
    private String role;

    /** 消息内容（纯文本，64KB 上限） */
    private String content;

    /** 序号：0=user, 1=assistant, 2=user, 3=assistant... */
    private Integer sequenceNumber;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
