package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * Agent 内部计划 — 多步任务执行计划。
 */
@Data
@TableName("agent_plan")
public class AgentPlan {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /** 所属 Agent ID */
    private Long agentId;

    /** 创建用户 ID */
    private Long userId;

    /** 租户 ID */
    private Long tenantId;

    /** 关联会话 ID */
    private String sessionId;

    /** 计划目标 */
    private String goal;

    /** 步骤列表（JSON 数组，如 [{"step":1,"desc":"..."}]） */
    private String steps;

    /** 状态：pending/in_progress/completed/failed */
    private String status;

    /** 当前完成的步骤序号 */
    private Integer completedStep;

    /** 执行结果输出 */
    private String result;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
