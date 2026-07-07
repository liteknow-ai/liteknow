package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 智能体用户交互记录
 *
 * 记录用户与智能体的最后交互时间，用于判断是否需要重新推送开场白引导。
 * 当用户与智能体对话静默超过12小时，再次打开时重新推送开场白。
 */
@Data
@TableName("ai_agent_interaction")
public class AiAgentInteraction {

    /**
     * 主键ID，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 智能体ID
     */
    private Long agentId;

    /**
     * 用户ID
     */
    private Long userId;

    /**
     * 最后交互时间
     */
    private LocalDateTime lastInteractTime;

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
}
