package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 工具调用审批记录
 */
@Data
@TableName("mcp_approval")
public class McpApproval {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private Long agentId;
    private Long conversationId;
    private String sessionId;
    private Long toolInstanceId;
    private String toolName;
    private Long skillId;
    private String inputJson;

    /** pending / approved / rejected / expired */
    private String status;

    private Long requestedBy;
    private Long approverId;
    private String reason;
    private String comment;
    private LocalDateTime expiresAt;
    private LocalDateTime approvedAt;
    private LocalDateTime rejectedAt;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
