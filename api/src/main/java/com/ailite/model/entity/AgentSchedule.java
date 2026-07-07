package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * Agent 定时任务 — 由 Agent 创建的 XXL-Job 定时任务。
 */
@Data
@TableName("agent_schedule")
public class AgentSchedule {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /** 所属 Agent ID */
    private Long agentId;

    /** 创建用户 ID */
    private Long userId;

    /** 租户 ID */
    private Long tenantId;

    /** 任务名称 */
    private String name;

    /** 任务描述 */
    private String description;

    /** Cron 表达式 */
    private String cronExpr;

    /** 任务类型 */
    private String taskType;

    /** 任务参数（JSON） */
    private String taskParams;

    /** 状态：active/paused/completed/failed */
    private String status;

    /** XXL-Job 中的任务 ID */
    private Integer xxlJobId;

    /** 总运行次数 */
    private Integer totalRunCount;

    /** 上次运行时间 */
    private LocalDateTime lastRunAt;

    /** 上次运行结果 */
    private String lastRunResult;

    /** 生效开始时间 */
    private LocalDateTime startAt;

    /** 生效结束时间 */
    private LocalDateTime endAt;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
