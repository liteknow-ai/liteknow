package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 模型下载任务实体
 *
 * 存储本地 LLM 模型下载安装任务的信息。
 * 复用统一任务管理模块，与 kb_document_job 同级别。
 */
@Data
@TableName("model_download_job")
public class ModelDownloadJob {

    /**
     * 任务ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 模型标识（如 qwen2.5-7b-ollama）
     */
    private String modelId;

    /**
     * 模型显示名称
     */
    private String modelName;

    /**
     * 引擎类型: ollama / vllm / direct
     */
    private String engine;

    /**
     * Ollama pull 名称或 HuggingFace repo_id
     */
    private String pullName;

    /**
     * 任务状态：pending/running/completed/failed
     */
    private String status;

    /**
     * 重试次数
     */
    private Integer retryCount;

    /**
     * 最大重试次数
     */
    private Integer maxRetries;

    /**
     * 处理进度百分比
     */
    private Integer progress;

    /**
     * 当前处理步骤描述（如："正在下载模型文件...", "正在安装中..."）
     */
    private String currentStep;

    /**
     * 错误信息
     */
    private String errorMessage;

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
}
