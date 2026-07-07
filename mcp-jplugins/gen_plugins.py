#!/usr/bin/env python3
"""Generate all 10 mcp plugin modules."""
import os

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "jplugins")

plugins = {
    "plugin-datetime": {
        "id": "datetime",
        "name": "日期时间插件",
        "pkg": "datetime",
        "deps": [],
        "tools": [
            ("datetime_now", "获取当前日期时间，包括年月日时分秒、星期几、时区信息",
             "Map<String, Object> getNow(String timezone)",
             "impl.getNow((String) args.get(\"timezone\"))"),
            ("datetime_calc", "日期加减计算，在当前日期基础上增加或减少指定天数/月数",
             "Map<String, String> calc(Integer days, Integer months, String format)",
             "impl.calc((Integer) args.get(\"days\"), (Integer) args.get(\"months\"), (String) args.get(\"format\"))"),
            ("datetime_diff", "计算两个日期之间的差值（天数/小时数/分钟数）",
             "Map<String, Object> diff(String startDate, String endDate, String unit)",
             "impl.diff((String) args.get(\"startDate\"), (String) args.get(\"endDate\"), (String) args.get(\"unit\"))"),
        ],
    },
    "plugin-dbquery": {
        "id": "dbquery",
        "name": "数据库查询插件",
        "pkg": "dbquery",
        "deps": [],
        "tools": [
            ("db_query", "执行数据库查询（仅支持 SELECT 语句）",
             "Object query(String sql, Integer maxRows, Integer timeout)",
             "impl.query((String) args.get(\"sql\"), (Integer) args.get(\"maxRows\"), (Integer) args.get(\"timeout\"))"),
        ],
    },
    "plugin-dbwrite": {
        "id": "dbwrite",
        "name": "数据库写入插件",
        "pkg": "dbwrite",
        "deps": [],
        "tools": [
            ("db_execute", "执行数据库写入操作（INSERT/UPDATE，需 WHERE 条件）",
             "Object execute(String sql, Boolean preview)",
             "impl.execute((String) args.get(\"sql\"), (Boolean) args.get(\"preview\"))"),
        ],
    },
    "plugin-httpclient": {
        "id": "httpclient",
        "name": "HTTP 请求插件",
        "pkg": "httpclient",
        "deps": [],
        "tools": [
            ("http_request", "发送 HTTP 请求调用外部 REST API",
             "Object request(String url, String method, Map<String,String> headers, Object body, Integer timeout)",
             "impl.request((String) args.get(\"url\"), (String) args.get(\"method\"), (Map<String,String>) args.get(\"headers\"), args.get(\"body\"), (Integer) args.get(\"timeout\"))"),
        ],
    },
    "plugin-notification": {
        "id": "notification",
        "name": "消息通知插件",
        "pkg": "notification",
        "deps": [],
        "tools": [
            ("send_notification", "发送消息通知（邮件/企微机器人）",
             "Object send(String channel, Map<String,Object> payload)",
             "impl.send((String) args.get(\"channel\"), (Map<String,Object>) args.get(\"payload\"))"),
        ],
    },
    "plugin-contact": {
        "id": "contact",
        "name": "联系人插件",
        "pkg": "contact",
        "deps": [],
        "tools": [
            ("contact_search_user", "搜索联系人（支持 cn/sn/uid 查询）",
             "Object searchUser(String keyword, String searchBase)",
             "impl.searchUser((String) args.get(\"keyword\"), (String) args.get(\"searchBase\"))"),
            ("contact_list_departments", "列出组织部门列表",
             "Object listDepartments()",
             "impl.listDepartments()"),
        ],
    },
    "plugin-docgen": {
        "id": "docgen",
        "name": "文档生成插件",
        "pkg": "docgen",
        "deps": [],
        "tools": [
            ("doc_generate_word", "根据 Word 模板生成文档（.docx）",
             "Object generateWord(String templateName, Map<String,String> data, String outputName)",
             "impl.generateWord((String) args.get(\"templateName\"), (Map<String,String>) args.get(\"data\"), (String) args.get(\"outputName\"))"),
            ("doc_generate_excel", "生成 Excel 报表（.xlsx）",
             "Object generateExcel(List<Map<String,Object>> sheets)",
             "impl.generateExcel((List<Map<String,Object>>) args.get(\"sheets\"))"),
        ],
    },
    "plugin-aggregator": {
        "id": "aggregator",
        "name": "聚合计算插件",
        "pkg": "aggregator",
        "deps": [],
        "tools": [
            ("statistics_calc", "对一组数值数据进行统计分析",
             "Object statistics(List<Double> values, List<String> operations)",
             "impl.statistics((List<Double>) args.get(\"values\"), (List<String>) args.get(\"operations\"))"),
            ("data_group", "根据分组标签对数据进行分组统计分析",
             "Object groupBy(List<Double> values, List<String> labels)",
             "impl.groupBy((List<Double>) args.get(\"values\"), (List<String>) args.get(\"labels\"))"),
            ("data_sort", "对数组进行排序，支持升序和降序",
             "Object sort(List<Double> values, String order)",
             "impl.sort((List<Double>) args.get(\"values\"), (String) args.get(\"order\"))"),
        ],
    },
}

for dir_name, info in plugins.items():
    pkg = info["pkg"]
    pkg_path = f"{BASE}/{dir_name}/src/main/java/com/ailite/mcp/plugin/{pkg}"

    # Pom.xml
    deps_block = ""
    if "poi" in str(info["deps"]):
        deps_block += """
        <dependency>
            <groupId>org.apache.poi</groupId>
            <artifactId>poi-ooxml</artifactId>
        </dependency>"""

    pom = f"""<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0"
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd">
    <modelVersion>4.0.0</modelVersion>

    <parent>
        <groupId>com.ailite</groupId>
        <artifactId>mcp-jplugins</artifactId>
        <version>1.0.0</version>
        <relativePath>../pom.xml</relativePath>
    </parent>

    <artifactId>{dir_name}</artifactId>
    <version>1.0.0</version>
    <packaging>jar</packaging>
    <name>{dir_name}</name>
    <description>{info["name"]}</description>

    <dependencies>
        <dependency>
            <groupId>com.ailite</groupId>
            <artifactId>mcp-plugin-api</artifactId>
        </dependency>{deps_block}
    </dependencies>
</project>"""
    with open(f"{BASE}/{dir_name}/pom.xml", "w", encoding="utf-8") as f:
        f.write(pom)

    # SPI file — use class_name (after camelCase correction) so SPI matches the actual class
    class_name = info['id'].title().replace('_','')
    # Handle special cases
    class_name = class_name.replace("Httpclient", "HttpClient").replace("Dbquery", "DbQuery").replace("Dbwrite", "DbWrite").replace("Docgen", "DocGen")

    spi_content = f"com.ailite.mcp.plugin.{pkg}.{class_name}Plugin"
    spi_file = f"{BASE}/{dir_name}/src/main/resources/META-INF/services/com.ailite.mcp.plugin.api.McpPlugin"
    with open(spi_file, "w", encoding="utf-8") as f:
        f.write(spi_content)

    # Plugin implementation

    tool_defs_lines = []
    tool_fields_lines = []

    for i, (tool_name, tool_desc, _, invocation) in enumerate(info["tools"]):
        tool_defs_lines.append(f'            new PluginToolDef("{tool_name}", "{tool_desc}",')
        # Build input schema
        if tool_name == "datetime_now":
            schema = 'JsonSchema.of("object", Map.of("timezone", Map.of("type", "string")), List.of())'
        elif tool_name == "datetime_calc":
            schema = 'JsonSchema.of("object", Map.of("days", Map.of("type", "integer"), "months", Map.of("type", "integer"), "format", Map.of("type", "string")), List.of())'
        elif tool_name == "datetime_diff":
            schema = 'JsonSchema.of("object", Map.of("startDate", Map.of("type", "string"), "endDate", Map.of("type", "string"), "unit", Map.of("type", "string")), List.of("startDate", "endDate"))'
        elif tool_name == "db_query":
            schema = 'JsonSchema.of("object", Map.of("sql", Map.of("type", "string"), "maxRows", Map.of("type", "integer"), "timeout", Map.of("type", "integer")), List.of("sql"))'
        elif tool_name == "db_execute":
            schema = 'JsonSchema.of("object", Map.of("sql", Map.of("type", "string"), "preview", Map.of("type", "boolean")), List.of("sql"))'
        elif tool_name == "http_request":
            schema = 'JsonSchema.of("object", Map.of("url", Map.of("type", "string"), "method", Map.of("type", "string"), "headers", Map.of("type", "object"), "body", Map.of("type", "object"), "timeout", Map.of("type", "integer")), List.of("url"))'
        elif tool_name == "knowledge_search":
            schema = 'JsonSchema.of("object", Map.of("query", Map.of("type", "string"), "mode", Map.of("type", "string"), "topK", Map.of("type", "integer"), "spaceIds", Map.of("type", "array")), List.of("query"))'
        elif tool_name == "knowledge_list_spaces":
            schema = 'JsonSchema.of("object", Map.of(), List.of())'
        elif tool_name == "send_notification":
            schema = 'JsonSchema.of("object", Map.of("channel", Map.of("type", "string"), "payload", Map.of("type", "object")), List.of("channel", "payload"))'
        elif tool_name == "contact_search_user":
            schema = 'JsonSchema.of("object", Map.of("keyword", Map.of("type", "string"), "searchBase", Map.of("type", "string")), List.of("keyword"))'
        elif tool_name == "contact_list_departments":
            schema = 'JsonSchema.of("object", Map.of(), List.of())'
        elif tool_name == "statistics_calc":
            schema = 'JsonSchema.of("object", Map.of("values", Map.of("type", "array"), "operations", Map.of("type", "array")), List.of("values"))'
        elif tool_name == "data_group":
            schema = 'JsonSchema.of("object", Map.of("values", Map.of("type", "array"), "labels", Map.of("type", "array")), List.of("values", "labels"))'
        elif tool_name == "data_sort":
            schema = 'JsonSchema.of("object", Map.of("values", Map.of("type", "array"), "order", Map.of("type", "string")), List.of("values"))'
        elif tool_name == "doc_generate_word":
            schema = 'JsonSchema.of("object", Map.of("templateName", Map.of("type", "string"), "data", Map.of("type", "object"), "outputName", Map.of("type", "string")), List.of("templateName"))'
        elif tool_name == "doc_generate_excel":
            schema = 'JsonSchema.of("object", Map.of("sheets", Map.of("type", "array")), List.of("sheets"))'
        else:
            schema = 'JsonSchema.of("object", Map.of(), List.of())'

        tool_defs_lines.append(f'                {schema},')
        tool_defs_lines.append(f'                args -> {invocation})')
        if i < len(info["tools"]) - 1:
            tool_defs_lines.append(',')

    tool_defs = '\n'.join(tool_defs_lines)

    plugin_class = f"""package com.ailite.mcp.plugin.{pkg};

import com.ailite.mcp.plugin.api.JsonSchema;
import com.ailite.mcp.plugin.api.McpPlugin;
import com.ailite.mcp.plugin.api.PluginToolDef;
import com.ailite.mcp.plugin.api.ToolInvoker;

import java.util.List;
import java.util.Map;

public class {class_name}Plugin implements McpPlugin {{

    private final {class_name}Tools impl = new {class_name}Tools();

    @Override
    public String getId() {{ return "{info['id']}"; }}

    @Override
    public String getName() {{ return "{info['name']}"; }}

    @Override
    public String getVersion() {{ return "1.0.0"; }}

    @Override
    public void init(Map<String, String> config) {{ }}

    @Override
    public void destroy() {{ }}

    @Override
    @SuppressWarnings("unchecked")
    public List<PluginToolDef> getTools() {{
        return List.of(
{tool_defs}
        );
    }}
}}
"""

    with open(f"{pkg_path}/{class_name}Plugin.java", "w", encoding="utf-8") as f:
        f.write(plugin_class)

    # Tool implementation class - simplified skeleton
    tool_class = f"""package com.ailite.mcp.plugin.{pkg};

import java.util.*;

public class {class_name}Tools {{

"""
    # Generate method stubs based on tool definitions
    methods = []
    for tool_name, tool_desc, method_sig, _ in info["tools"]:
        # Parse method signature
        # e.g., "Map<String, Object> getNow(String timezone)"
        # Strategy: find the first '(' — method name is the token before it, return type is everything before that
        paren_idx = method_sig.index("(")
        before_paren = method_sig[:paren_idx].rstrip()
        method_name = before_paren.split(" ")[-1]
        return_type = before_paren[:-(len(method_name) + 1)].strip()
        params_str = method_sig[paren_idx + 1:method_sig.rindex(")")] if ")" in method_sig else ""
        params = []
        if params_str:
            depth = 0
            current = ""
            for c in params_str:
                if c == ',' and depth == 0:
                    p = current.strip()
                    if p:
                        ptype = p.rsplit(" ", 1)[0] if " " in p else "Object"
                        pname = p.rsplit(" ", 1)[1] if " " in p else "arg"
                        params.append((ptype, pname))
                    current = ""
                else:
                    if c in '<(':
                        depth += 1
                    elif c in '>)':
                        depth -= 1
                    current += c
            if current.strip():
                p = current.strip()
                ptype = p.rsplit(" ", 1)[0] if " " in p else "Object"
                pname = p.rsplit(" ", 1)[1] if " " in p else "arg"
                params.append((ptype, pname))

        param_names = ", ".join([p[1] for p in params])
        param_defs = ", ".join([f"{p[0]} {p[1]}" for p in params])

        # Generate method body stub
        if "Map<String, Object>" in return_type:
            body = f"""
        // TODO: implement
        return Map.of("status", "ok", "result", "not implemented");
"""
        elif "Map<String, String>" in return_type:
            body = f"""
        // TODO: implement
        return Map.of("result", "not implemented");
"""
        elif "Object" in return_type:
            body = f"""
        // TODO: implement
        return Map.of("status", "ok", "result", "not implemented");
"""
        elif "List" in return_type:
            body = f"""
        // TODO: implement
        return List.of();
"""
        elif "String" in return_type:
            body = f"""
        // TODO: implement
        return "not implemented";
"""
        else:
            body = f"""
        // TODO: implement
        return null;
"""

        method = f"    public {return_type} {method_name}({param_defs}) {{{body}    }}"
        methods.append(method)

    tool_class += "\n\n".join(methods)
    tool_class += "\n}\n"

    with open(f"{pkg_path}/{class_name}Tools.java", "w", encoding="utf-8") as f:
        f.write(tool_class)

    print(f"Created {dir_name}")

print("All plugins generated!")
