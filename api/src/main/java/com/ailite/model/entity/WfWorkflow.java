package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 工作流实体
 *
 * 存储工作流定义信息，包括节点配置和连接关系。
 * 工作流用于自动化任务编排，支持多节点串联执行。
 */
@Data
@TableName("wf_workflow")
public class WfWorkflow {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private String name;

    private String description;

    /**
     * DAG 节点配置 JSON
     */
    private String nodes;

    /**
     * DAG 边配置 JSON
     */
    private String edges;

    /**
     * 前端配置 JSON（prompt, triggerType, scheduleConfig, category, icon, model, mode, runtime 等）
     */
    private String config;

    private Integer version;

    /**
     * 状态：draft / active / paused / inactive
     */
    private String status;

    private Long creatorId;

    /** 下次触发时间（定时调度用） */
    private LocalDateTime nextRunTime;

    /** 上次执行时间 */
    private LocalDateTime lastRunTime;

    /** 累计执行次数 */
    private Integer totalRuns;

    /** 成功率（%） */
    private Double successRate;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private Long updatedBy;
}
