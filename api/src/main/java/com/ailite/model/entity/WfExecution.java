package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 工作流执行记录实体
 *
 * 存储工作流执行的历史记录，包括执行状态、输出数据、错误信息等。
 * 用于工作流执行的审计和追踪。
 */
@Data
@TableName("wf_execution")
public class WfExecution {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private Long workflowId;

    /**
     * 执行状态：pending / running / success / failed / cancelled
     */
    private String status;

    /**
     * 输入数据 JSON
     */
    private String inputData;

    /**
     * 输出数据 JSON（AI 执行结果）
     */
    private String outputData;

    private String errorMessage;

    private LocalDateTime startTime;

    private LocalDateTime endTime;

    /**
     * 触发方式：manual / scheduled
     */
    private String triggerType;

    /**
     * 执行耗时（毫秒）
     */
    private Integer durationMs;

    /**
     * 关联的聊天会话 ID（用于前端跳转到任务对话）
     */
    private String sessionId;

    /**
     * 各节点执行详情 JSON（DAG 模式预留）
     */
    private String nodeExecutions;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT)
    private Long createdBy;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private Long updatedBy;
}
