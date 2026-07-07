package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 模型提供商配置实体
 *
 * 存储 API 和本地模型提供商的默认配置，
 * 替代原有的硬编码方式，支持运行时修改。
 */
@Data
@TableName("model_provider")
public class ModelProvider {

    /** 提供商标识 (如 openai/deepseek) */
    @TableId
    private String id;

    /** 显示名称 */
    private String name;

    /** 类型: api / local */
    private String type;

    /** 默认 API 端点 */
    private String defaultEndpoint;

    /** 默认模型列表 (JSON 数组) */
    private String defaultModels;

    /** 排序号 */
    private Integer sortOrder;

    /** 是否启用 */
    private Boolean enabled;

    /** 创建时间 */
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    /** 更新时间 */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
