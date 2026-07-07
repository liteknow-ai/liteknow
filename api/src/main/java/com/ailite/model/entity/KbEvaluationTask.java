package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 知识库评估任务实体
 *
 * 存储知识库评估任务的信息和结果。
 * 用于评估知识库的问答效果，生成评估报告。
 */
@Data
@TableName("kb_evaluation_task")
public class KbEvaluationTask {

    /**
     * 任务ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 任务名称
     */
    private String name;

    /**
     * 评估使用的模型
     */
    private String model;

    /**
     * 评估数据集ID或名称
     */
    private String dataset;

    /**
     * 评估指标JSON，如准确率、召回率等
     */
    private String metrics;

    /**
     * 任务状态：pending-待执行，running-执行中，completed-完成，failed-失败
     */
    private String status;

    /**
     * 执行进度百分比
     */
    private Integer progress;

    /**
     * 评估得分
     */
    private Double score;

    /**
     * 任务描述
     */
    private String description;

    /**
     * 创建者用户ID
     */
    private Long createdBy;

    /**
     * 创建时间，自动填充
     */
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    /**
     * 完成时间
     */
    private LocalDateTime completedAt;

    /**
     * 最后修改者用户ID，自动填充
     */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private Long updatedBy;
}