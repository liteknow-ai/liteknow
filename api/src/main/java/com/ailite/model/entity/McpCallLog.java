package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * MCP工具调用日志实体
 * <p>
 * 记录每一次工具调用的完整链路信息，用于审计和统计。
 */
@Data
@TableName("mcp_call_log")
public class McpCallLog {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /** 调用的MCP Server ID */
    private Long serverId;

    /** 调用的工具名称 */
    private String toolName;

    /** 调用方类型：agent/workflow/api/test */
    private String callerType;

    /** 调用方ID */
    private String callerId;

    /** 调用方名称（冗余，便于查询） */
    private String callerName;

    /** 请求参数（JSON） */
    private String requestParams;

    /** 发起时间 */
    private LocalDateTime requestTime;

    /** 状态：pending/success/error/timeout */
    private String responseStatus;

    /** 响应数据（JSON） */
    private String responseData;

    /** 错误信息 */
    private String errorMessage;

    /** 耗时（毫秒） */
    private Integer durationMs;

    /** 关联会话ID */
    private String conversationId;

    /** 全链路追踪ID */
    private String traceId;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
