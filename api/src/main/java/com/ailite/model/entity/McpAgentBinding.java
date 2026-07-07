package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * Agent-MCP工具绑定关系实体
 * <p>
 * 定义Agent可以访问哪些MCP Server和Tool的权限绑定。
 */
@Data
@TableName("mcp_agent_binding")
public class McpAgentBinding {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /** Agent ID */
    private Long agentId;

    /** MCP Plugin Instance ID (替代 server_id，实现实例级绑定) */
    private Long instanceId;

    /** 该Agent可用的Tool ID列表（逗号分隔，空=全部可用） */
    private String toolIds;

    /** 是否启用 */
    private Integer isEnabled;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
