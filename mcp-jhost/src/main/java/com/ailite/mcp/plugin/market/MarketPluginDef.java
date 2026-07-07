package com.ailite.mcp.plugin.market;

import java.util.List;
import java.util.Map;

/**
 * 内置市场插件元数据。
 */
public record MarketPluginDef(
        String id,
        String name,
        String description,
        String version,
        String author,
        String category,
        String icon,
        List<String> tags,
        String jarName
) {
    public static List<MarketPluginDef> BUILTIN = List.of(
            new MarketPluginDef("datetime", "日期时间插件",
                    "获取当前日期时间、日期加减计算、计算两个日期的差值",
                    "1.0.0", "LiteKnow官方", "system", "🕐",
                    List.of("日期", "时间", "工具"), "plugin-datetime-1.0.0.jar"),
            new MarketPluginDef("dbquery", "数据库查询插件",
                    "执行数据库查询（仅支持 SELECT 语句），支持最大行数和超时控制",
                    "1.0.0", "LiteKnow官方", "data", "🗄️",
                    List.of("数据库", "查询", "SQL"), "plugin-dbquery-1.0.0.jar"),
            new MarketPluginDef("dbwrite", "数据库写入插件",
                    "执行数据库写入操作（INSERT/UPDATE，需 WHERE 条件），支持预览模式",
                    "1.0.0", "LiteKnow官方", "data", "✏️",
                    List.of("数据库", "写入", "SQL"), "plugin-dbwrite-1.0.0.jar"),
            new MarketPluginDef("httpclient", "HTTP 请求插件",
                    "发送 HTTP 请求调用外部 REST API，支持自定义请求头和超时",
                    "1.0.0", "LiteKnow官方", "system", "🌐",
                    List.of("HTTP", "API", "请求"), "plugin-httpclient-1.0.0.jar"),
            new MarketPluginDef("notification", "消息通知插件",
                    "发送消息通知（邮件/企微机器人），支持自定义消息内容",
                    "1.0.0", "LiteKnow官方", "system", "🔔",
                    List.of("通知", "邮件", "企微"), "plugin-notification-1.0.0.jar"),
            new MarketPluginDef("contact", "联系人插件",
                    "搜索联系人（支持 cn/sn/uid 查询）、列出组织部门列表",
                    "1.0.0", "LiteKnow官方", "system", "👥",
                    List.of("联系人", "组织", "LDAP"), "plugin-contact-1.0.0.jar"),
            new MarketPluginDef("docgen", "文档生成插件",
                    "根据 Word 模板生成文档（.docx）、生成 Excel 报表（.xlsx）",
                    "1.0.0", "LiteKnow官方", "office", "📄",
                    List.of("文档", "生成", "报表"), "plugin-docgen-1.0.0.jar"),
            new MarketPluginDef("aggregator", "聚合计算插件",
                    "对数据进行统计分析、分组统计、排序，支持多种运算",
                    "1.0.0", "LiteKnow官方", "data", "📊",
                    List.of("统计", "聚合", "计算"), "plugin-aggregator-1.0.0.jar")
    );

    private static final Map<String, MarketPluginDef> BY_ID;

    static {
        var map = new java.util.LinkedHashMap<String, MarketPluginDef>();
        for (var p : BUILTIN) map.put(p.id(), p);
        BY_ID = Map.copyOf(map);
    }

    public static MarketPluginDef getById(String id) {
        return BY_ID.get(id);
    }
}
