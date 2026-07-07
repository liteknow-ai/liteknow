package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 开放平台API密钥实体
 *
 * 存储开放平台的API密钥信息，用于第三方应用接入认证。
 * 支持密钥状态管理、有效期控制、调用统计等功能。
 */
@Data
@TableName("open_platform_api_key")
public class OpenPlatformApiKey {

    /**
     * 密钥ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 密钥名称
     */
    private String name;

    /**
     * API密钥值，加密存储
     */
    private String apiKey;

    /**
     * 密钥状态：0-禁用，1-启用
     */
    private Integer enabled;

    /**
     * 过期时间，为空表示永久有效
     */
    private LocalDateTime expireTime;

    /**
     * 总调用次数统计
     */
    private Long totalCalls;

    /**
     * 本月调用次数统计
     */
    private Long monthlyCalls;

    /**
     * 最后调用时间
     */
    private LocalDateTime lastCallTime;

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
     * 软删除标记：0-正常，1-已删除
     */
    @TableLogic
    private Integer deleted;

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