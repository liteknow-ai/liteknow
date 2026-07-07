package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 外部系统连接器实体
 *
 * 存储外部系统集成配置，支持LDAP、企业微信、钉钉、飞书等身份认证集成，
 * 以及数据库、API等数据同步集成。
 */
@Data
@TableName("ec_connector")
public class EcConnector {

    /**
     * 连接器ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 连接器名称
     */
    private String name;

    /**
     * 连接器类型：ldap/wechat/dingtalk/feishu/database/api/knowledge
     */
    private String type;

    /**
     * 连接器描述
     */
    private String description;

    /**
     * 连接状态：connected-已连接，disconnected-未连接，error-异常
     */
    private String status;

    /**
     * 连接配置JSON，包含各类型特定的配置参数
     */
    private String config;

    /**
     * 同步状态：synced-已同步，syncing-同步中，failed-同步失败
     */
    private String syncStatus;

    /**
     * 最后同步时间
     */
    private LocalDateTime lastSyncTime;

    /**
     * 创建者用户ID
     */
    private Long creatorId;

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
     * 最后修改者用户ID，自动填充
     */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private Long updatedBy;
}