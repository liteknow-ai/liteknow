package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * LoRA微调训练任务实体
 *
 * 存储模型微调训练任务的信息和进度。
 * 支持LoRA和QLoRA微调方法，记录训练参数、进度和结果。
 */
@Data
@TableName("ft_task")
public class FtTask {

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
     * 数据集ID，关联ft_dataset表
     */
    private Long datasetId;

    /**
     * 基座模型名称
     */
    private String baseModel;

    /**
     * 输出模型名称
     */
    private String outputModel;

    /**
     * 微调方法：lora-标准LoRA，qlora_4bit-4位量化，qlora_8bit-8位量化
     */
    private String method;

    /**
     * 学习率
     */
    private BigDecimal learningRate;

    /**
     * 训练轮数
     */
    private Integer epochs;

    /**
     * 批次大小
     */
    private Integer batchSize;

    /**
     * 梯度累积步数
     */
    private Integer gradientAccumulationSteps;

    /**
     * LoRA秩(rank)
     */
    private Integer loraRank;

    /**
     * LoRA缩放系数(alpha)
     */
    private Integer loraAlpha;

    /**
     * 最大序列长度
     */
    private Integer maxSeqLength;

    /**
     * 是否启用梯度检查点
     */
    private Boolean gradientCheckpointing;

    /**
     * 任务状态：0-待执行，1-运行中，2-已完成，3-失败，4-已停止
     */
    private Integer status;

    /**
     * 训练进度百分比
     */
    private Integer progress;

    /**
     * 当前训练轮次
     */
    private Integer currentEpoch;

    /**
     * 当前训练步数
     */
    private Integer currentStep;

    /**
     * 总训练步数
     */
    private Integer totalSteps;

    /**
     * 当前损失值
     */
    private BigDecimal currentLoss;

    /**
     * 错误信息
     */
    private String errorMsg;

    /**
     * 输出模型路径
     */
    private String outputPath;

    /**
     * 开始时间
     */
    private LocalDateTime startedAt;

    /**
     * 结束时间
     */
    private LocalDateTime finishedAt;

    /**
     * 已耗时（秒）
     */
    private Long elapsedSeconds;

    /**
     * 用户ID
     */
    private Long userId;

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