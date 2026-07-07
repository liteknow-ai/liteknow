package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * MCP 我的工具实体
 * <p>
 * 替代 mcp_tool，定义为"我的工具"——可以是插件市场安装的（plugin_instance），
 * 也可以是用户自注册的企业 Streamable HTTP 服务（self_registered）。
 */
@Data
@TableName("mcp_my_tool")
public class McpMyTool {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /** 工具名称 */
    private String name;

    /** 工具描述 */
    private String description;

    /** 输入参数 JSON Schema */
    private String inputSchema;

    /** 输出结果 JSON Schema（可选） */
    private String outputSchema;

    /** 来源类型：plugin_instance | self_registered */
    private String sourceType;

    /** FK → mcp_plugin_instance.id（插件来源的工具，可为空） */
    private Long instanceId;

    /** FK → mcp_server.id */
    private Long serverId;

    /** 是否启用 */
    private Integer isEnabled;

    /** 风险等级：read/write/action/external/dangerous */
    private String riskLevel;

    /** 是否需要用户确认 */
    private Integer requiresConfirmation;

    /** 可见性：public/guarded/internal/admin */
    private String visibility;

    /** 允许运行模式，逗号分隔；NULL表示不限制 */
    private String allowedModes;

    /** 工具级每秒限流；NULL表示继承 Server 限流 */
    private Integer rateLimit;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
