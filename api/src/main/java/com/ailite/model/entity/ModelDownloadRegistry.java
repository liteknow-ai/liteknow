package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 可下载模型注册表实体
 *
 * 存储所有可供用户一键下载安装的本地 LLM 模型信息，
 * 包含硬件需求（RAM/VRAM/磁盘），支持按硬件推荐匹配。
 * 数据由 DB 管理，AI Service 通过 Java 接口获取模型列表。
 */
@Data
@TableName("model_download_registry")
public class ModelDownloadRegistry {

    /** 主键 ID */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /** 模型唯一标识（如 qwen2.5-7b-ollama） */
    private String modelId;

    /** 模型显示名称 */
    @TableField("name")
    private String modelName;

    /** 引擎类型: ollama / vllm / direct */
    private String engine;

    /** Ollama pull 名称或 HuggingFace repo_id */
    private String pullName;

    /** 下载大小 (GB) */
    private Double diskSizeGb;

    /** 最低 RAM (GB) */
    private Double ramRequiredGb;

    /** 最低 VRAM (GB, 0=CPU only) */
    private Double vramRequiredGb;

    /** 是否支持纯 CPU 运行 */
    private Boolean supportsCpu;

    /** 限制 OS: linux/windows/darwin, NULL=不限 */
    private String requiresOs;

    /** 限制 arch: x86_64/arm64, NULL=不限 */
    private String requiresArch;

    /** True=必须 GPU, NULL=不限 */
    private Boolean requiresGpu;

    /** 模型描述 */
    private String description;

    /** 推荐场景 (逗号分隔) */
    private String recommendedFor;

    /** 排序号 */
    private Integer sortOrder;

    /** 模型架构类型: qwen2 / llama / glm / baichuan */
    private String modelType;

    /** 参数量标签: 7B / 8B / 9B / 14B */
    private String sizeLabel;

    /** 上下文长度 (token 数) */
    private Integer contextLength;

    /** 是否启用 */
    private Boolean enabled;

    /** 创建时间 */
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    /** 更新时间 */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
