package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * MCP服务实例实体
 * <p>
 * 存储MCP Server的连接配置、认证信息、状态和调控制。
 */
@Data
@TableName("mcp_server")
public class McpServer {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private String name;

    private String description;

    private String version;

    /** 传输协议：stdio / sse */
    private String transportType;

    /** stdio 启动命令 */
    private String command;

    /** 工作目录 */
    private String workingDir;

    /** 环境变量（JSON格式） */
    private String envVars;

    /** SSE 服务地址 */
    private String serverUrl;

    /** 健康检查地址 */
    private String healthCheckUrl;

    /** 认证类型：none/api_key/basic/bearer/oauth2 */
    private String authType;

    /** 认证配置（JSON格式） */
    private String authConfig;

    /** 运行状态：running/stopped/error */
    private String status;

    /** 最近错误信息 */
    private String errorMessage;

    /** 最近心跳时间 */
    private LocalDateTime lastHeartbeat;

    /** 分类 */
    private String category;

    /** 可见范围：private/public */
    private String visibility;

    /** 允许调用的Agent ID列表（逗号分隔） */
    private String allowedAgents;

    /** 允许调用的用户ID列表（逗号分隔） */
    private String allowedUsers;

    /** 每秒最大调用次数（0=不限制） */
    private Integer rateLimit;

    /** 超时时间（毫秒） */
    private Integer timeoutMs;

    /** 失败重试次数 */
    private Integer retryCount;

    /** 重试间隔（毫秒） */
    private Integer retryInterval;

    /** 是否系统预制 */
    private Integer isSystem;

    /** 图标 */
    private String icon;

    /** 标签（逗号分隔） */
    private String tags;

    /** 来源类型：native/connector/openapi */
    private String sourceType;

    /** 来源ID */
    private String sourceId;

    /** 关联的企业联接器ID */
    private Long connectorId;

    /** 数据敏感级别：PUBLIC / AGGREGATED / SENSITIVE */
    private String dataLevel;

    /** 创建者 */
    private Long createdBy;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
