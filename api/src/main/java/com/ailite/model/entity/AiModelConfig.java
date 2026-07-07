package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * AI 模型配置实体 - 存储 API 模型和本地模型配置
 *
 * 模型类型:
 * - api: 外部 LLM API (OpenAI, Anthropic, DeepSeek 等)
 * - local: 本地部署模型 (通过 LLaMA-Factory 等)
 *
 * 配置字段根据模型类型不同:
 * - API 模型: apiKey, apiEndpoint, modelName
 * - 本地模型: modelPath, adapterPath, gpuEnabled
 */
@Data
@TableName("ai_model_config")
public class AiModelConfig {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /** 模型名称 (用户自定义) */
    private String name;

    /** 模型类型: api / local */
    private String type;

    /** 模型提供商: openai / anthropic / deepseek / qwen / llama / custom */
    private String provider;

    /** API 密钥 (API 模型) */
    private String apiKey;

    /** API 端点 (API 模型) */
    private String apiEndpoint;

    /** 模型标识 (如 gpt-4, claude-3-opus) */
    private String modelName;

    /** 模型路径 (本地模型) */
    private String modelPath;

    /** LoRA adapter 路径 (本地模型) */
    private String adapterPath;

    /** 是否启用 GPU (本地模型) */
    private Boolean gpuEnabled;

    /** 最大 Token 数 */
    private Integer maxTokens;

    /** 温度参数 */
    private Double temperature;

    /** 是否启用 */
    private Boolean enabled;

    /** 是否默认模型 */
    private Boolean isDefault;

    /** 排序 */
    private Integer sortOrder;

    /** 备注 */
    private String remarks;

    /** 创建者 ID */
    private Long creatorId;

    /** 创建时间 */
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    /** 更新时间 */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}