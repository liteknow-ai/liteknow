package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("mcp_tool_stats")
public class McpToolStats {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private Long toolInstanceId;
    private Integer useCount;
    private Integer successCount;
    private Integer failCount;
    private Integer avgDurationMs;
    private LocalDateTime lastUsedAt;
    private Long lastAgentId;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
