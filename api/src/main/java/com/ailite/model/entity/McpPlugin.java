package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * MCP插件实体 - 插件定义/目录表
 *
 * 存储插件元数据（来自官网市场或企业自建）。
 * 不记录安装状态 - 安装状态通过 mcp_plugin_instance 表体现（有实例 = 已安装）。
 *
 * 来源标识：
 * - is_market=1: 官网插件市场
 * - is_market=0: 企业自建（上传或自注册）
 */
@Data
@TableName("mcp_plugin")
public class McpPlugin {

    /**
     * 插件ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 插件名称
     */
    private String name;

    /**
     * 插件描述
     */
    private String description;

    /**
     * 插件版本号
     */
    private String version;

    /**
     * 插件分类
     */
    private String category;

    /**
     * 插件状态：active=可用, deprecated=已弃用, pending=待审核
     * 不再用于记录安装状态
     */
    private String status;

    /**
     * 插件价格
     */
    private BigDecimal price;

    /**
     * 是否免费：0-否，1-是
     */
    private Integer isFree;

    /**
     * 订阅类型：free-免费，monthly-月订阅，yearly-年订阅
     */
    private String subscriptionType;

    /**
     * 插件图标（emoji）
     */
    private String icon;

    /**
     * 标签（JSON 数组字符串）
     */
    private String tags;

    /**
     * 插件作者
     */
    private String author;

    /**
     * JAR 文件在存储中的 key
     */
    private String jarKey;

    /**
     * 来源标识：1-官网市场，0-企业自建
     */
    private Integer isMarket;

    /**
     * 插件唯一标识（用于 bootstrap 交互）
     */
    private String pluginKey;

    /**
     * 启动类型：jar=Java SPI 插件, python=Python 插件
     */
    private String launchType;

    /**
     * JAR 文件 MD5 值（上传时计算，安装时校验）
     */
    private String md5;

    /**
     * JAR 文件大小（字节）
     */
    private Long fileSize;

    /**
     * 配置字段定义（ConfigFieldDef JSON 数组），声明插件所需的配置项
     */
    private String configSchema;

    /**
     * 工具定义（JSON 数组），插件提供的工具名称、描述、input_schema/output_schema，
     * 供市场列表展示和 LLM 理解插件能力。
     * 由构建时 ToolDefinitionGenerator 从 @McpTool 注解自动生成，写入 plugin.json，
     * 上传时后端解析存入此字段。
     */
    private String toolDefinitions;

    /**
     * 插件简介（Markdown 格式），包含工具简介、功能特性、使用方法、应用场景等
     */
    private String readme;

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
