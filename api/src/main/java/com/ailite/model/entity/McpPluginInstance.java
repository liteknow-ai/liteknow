package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * MCP 插件实例实体
 * <p>
 * 同一个插件可以安装多个实例，每个实例持有独立的配置（config_json），
 * 拥有自己的 mcp_server。不同 agent 可以绑定不同实例，实现配置隔离。
 */
@Data
@TableName("mcp_plugin_instance")
public class McpPluginInstance {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /** FK → mcp_plugin.id */
    private Long pluginId;

    /** 实例运行的宿主类型：python / java */
    private String serverType;

    /** FK → mcp_server.id — 实例关联的宿主 server */
    private Long serverId;

    /** 用户自定义的实例名称，如"线上数据库" */
    private String name;

    /** 实例配置（加密 JSON） */
    private String configJson;

    /** 运行状态：running/stopped/error */
    private String status;

    /** 创建者用户ID，自动填充 */
    @TableField(fill = FieldFill.INSERT)
    private Long createdBy;

    /** 最后修改者用户ID，自动填充 */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private Long updatedBy;

    /** 创建时间，自动填充 */
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    /** 更新时间，自动填充 */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
