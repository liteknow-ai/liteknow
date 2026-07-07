# MCP 插件开发指南

> 本文档面向插件开发者，说明如何开发 Java 和 Python 插件，以及如何注册到 LiteKnow 插件市场。
>
> 配套文档：[系统设计方案](MCP%20%E6%8F%92%E4%BB%B6%E7%B3%BB%E7%BB%9F%E8%AE%BE%E8%AE%A1%E6%96%B9%E6%A1%88.md) · [安装配置方案](MCP%E6%8F%92%E4%BB%B6%E5%AE%89%E8%A3%85%E9%85%8D%E7%BD%AE%E6%96%B9%E6%A1%88.md)

---

## 1. 概述

### 1.1 架构简介

LiteKnow MCP 插件系统支持两种语言的插件：

| 语言 | 宿主 | 运行方式 | 传输层 |
|------|------|---------|--------|
| **Java** | jhost (:8089) | 同进程 ClassLoader 加载，不新建进程 | Streamable HTTP |
| **Python** | pyhost (:8082) | 独立进程，通过 pip 安装 | Streamable HTTP |

所有插件通过 **Streamable HTTP** 协议与主后端通信。Java 插件共享 jhost 进程，每个插件使用独立的 ClassLoader 隔离。Python 插件以独立进程运行在 pyhost 中。

### 1.2 插件生命周期

```
开发阶段                  构建阶段                   发布阶段                    运行阶段

开发者编写代码          构建时自动生成            管理员上传 JAR/WHL       系统安装插件包
  └── 注解声明工具          tool_definitions            └── 解析 plugin.json     └── 创建实例
  └── 编写 plugin.json     └── ToolDefGenerator         └── 上架到市场           └── syncTools
  └── 实现逻辑             └── 写入 plugin.json         └── 管理员安装           └── Agent 调用
                           └── 打包 JAR/WHL
```

### 1.3 插件元数据 (plugin.json)

每个插件包根目录必须包含 `plugin.json`。**`toolDefinitions` 由构建工具自动生成**（见 §2.8），开发者只需编写 `configSchema` 等基础信息：

```json
{
  "pluginId": "dbquery",
  "name": "数据库查询",
  "version": "2.1.0",
  "description": "支持 MySQL/PostgreSQL 的 SQL 查询工具",
  "author": "LiteKnow官方",
  "category": "data",
  "icon": "ri-database-2-line",
  "tags": ["SQL", "数据库", "查询"],
  "launchType": "jar",

  "configSchema": [
    {
      "key": "jdbc_url",
      "label": "JDBC URL",
      "type": "string",
      "required": true
    },
    {
      "key": "password",
      "label": "密码",
      "type": "password",
      "required": true
    }
  ]

  "toolDefinitions": []
}
```

> `toolDefinitions` 无需手动编写。构建时自动扫描 `@McpTool` 注解生成 `input_schema`/`output_schema` 并填入 `plugin.json`。详见 §2.8。

**字段说明：**

| 字段 | 说明 |
|------|------|
| `pluginId` | 插件唯一标识，全局唯一 |
| `name` / `description` | 市场展示用 |
| `launchType` | `jar` 或 `python` |
| `configSchema` | 安装时管理员的配置项，格式见 [ConfigFieldDef](#5-configfielddef) |
| `toolDefinitions` | **构建时自动生成**，插件提供的工具定义（name, description, input_schema） |

---

## 2. Java 插件开发

### 2.1 Maven 项目结构

```
my-plugin/
├── pom.xml
├── src/main/java/com/example/
│   └── DbQueryPlugin.java
├── src/main/resources/
│   └── plugin.json               # 插件元数据
└── src/main/resources/META-INF/
    └── services/
        └── com.ailite.mcp.plugin.spi.McpPlugin   # SPI 发现文件
```

### 2.2 依赖

```xml
<dependency>
    <groupId>org.springframework.ai</groupId>
    <artifactId>spring-ai-mcp-annotations</artifactId>
    <version>1.1.6</version>
    <scope>provided</scope>
</dependency>

<!-- 按需添加其他依赖 -->
<dependency>
    <groupId>com.mysql</groupId>
    <artifactId>mysql-connector-j</artifactId>
    <version>8.0.33</version>
    <scope>provided</scope>
</dependency>
```

### 2.3 SPI 接口

插件需要实现 `McpPlugin` 标记接口（位于 jhost 的公共 API 模块）：

```java
package com.ailite.mcp.plugin.spi;

/**
 * MCP 插件 SPI 接口。
 * jhost 的 PluginManager 通过 ServiceLoader 加载此接口的实现，
 * 然后通过 ToolCallbacks.from(plugin) 扫描 @McpTool 注解的方法。
 */
public interface McpPlugin {
    // 标记接口 — @McpTool 注解的方法会被自动发现和注册
}
```

在 `META-INF/services/com.ailite.mcp.plugin.spi.McpPlugin` 文件中声明实现类：

```
com.example.DbQueryPlugin
```

### 2.4 @McpTool 注解

使用 Spring AI MCP Annotations 的 `@McpTool` 和 `@McpToolParam` 声明工具：

```java
package com.example;

import com.ailite.mcp.plugin.spi.McpPlugin;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.lang.Nullable;

import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.*;

public class DateTimePlugin implements McpPlugin {

    @McpTool(description = "获取当前日期时间，包括年月日时分秒、星期几、时区信息")
    public Map<String, Object> datetime_now(
            @McpToolParam(description = "时区，如 Asia/Shanghai") @Nullable String timezone) {

        String tz = timezone != null ? timezone : "Asia/Shanghai";
        ZonedDateTime now = ZonedDateTime.now(ZoneId.of(tz));
        return new LinkedHashMap<>() {{
            put("datetime", now.format(DateTimeFormatter.ISO_LOCAL_DATE_TIME));
            put("date", now.format(DateTimeFormatter.ISO_LOCAL_DATE));
            put("time", now.format(DateTimeFormatter.ofPattern("HH:mm:ss")));
            put("timezone", tz);
            put("year", now.getYear());
            put("month", now.getMonthValue());
            put("day", now.getDayOfMonth());
            put("hour", now.getHour());
            put("minute", now.getMinute());
            put("second", now.getSecond());
            put("weekday", now.getDayOfWeek().getDisplayName(
                java.time.format.TextStyle.FULL, Locale.CHINESE));
        }};
    }

    @McpTool(description = "日期加减计算")
    public Map<String, String> datetime_calc(
            @McpToolParam(description = "天数") @Nullable Integer days,
            @McpToolParam(description = "月数") @Nullable Integer months,
            @McpToolParam(description = "输出格式，默认 yyyy-MM-dd") @Nullable String format) {

        LocalDate date = LocalDate.now();
        if (days != null) date = date.plusDays(days);
        if (months != null) date = date.plusMonths(months);
        String fmt = format != null ? format : "yyyy-MM-dd";
        return Map.of("result", date.format(DateTimeFormatter.ofPattern(fmt)));
    }

    @McpTool(description = "计算两个日期的差值")
    public Map<String, Object> datetime_diff(
            @McpToolParam(description = "开始日期 yyyy-MM-dd") String startDate,
            @McpToolParam(description = "结束日期 yyyy-MM-dd") String endDate,
            @McpToolParam(description = "单位: days/hours/minutes") @Nullable String unit) {

        LocalDate start = LocalDate.parse(startDate);
        LocalDate end = LocalDate.parse(endDate);
        String u = unit != null ? unit : "days";
        long diff = switch (u) {
            case "hours" -> ChronoUnit.HOURS.between(start.atStartOfDay(), end.atStartOfDay());
            case "minutes" -> ChronoUnit.MINUTES.between(start.atStartOfDay(), end.atStartOfDay());
            default -> ChronoUnit.DAYS.between(start, end);
        };
        return Map.of("diff", diff, "unit", u);
    }
}
```

**关键规则：**

- 方法名 → 工具名 (tool name)
- `@McpToolParam` 的 `description` → inputSchema 中的字段描述
- 参数类型 → JSON Schema type（由 Spring AI 的 `JsonSchemaGenerator` 自动映射）
- `@Nullable` 标注的参数 → 非必填（不在 `required` 数组中）
- 参数名需编译期保留（`-parameters` 编译选项）

### 2.5 自动生成的 JSON Schema

方法签名自动推导 JSON Schema：

```json
{
  "name": "datetime_diff",
  "description": "计算两个日期的差值",
  "inputSchema": {
    "type": "object",
    "properties": {
      "startDate": {"type": "string", "description": "开始日期 yyyy-MM-dd"},
      "endDate":   {"type": "string", "description": "结束日期 yyyy-MM-dd"},
      "unit":      {"type": "string", "description": "单位: days/hours/minutes"}
    },
    "required": ["startDate", "endDate", "unit"]
  }
}
```

**Java 类型到 JSON Schema 映射：**

| Java 类型 | JSON Schema type | 说明 |
|-----------|-----------------|------|
| `String` | `"string"` | 基础字符串 |
| `int` / `Integer` | `"integer"` | 整型 |
| `long` / `Long` | `"integer"` | 长整型 |
| `float` / `double` | `"number"` | 浮点 |
| `boolean` | `"boolean"` | 布尔 |
| `List` / `Collection` | `"array"` | 数组 |
| `Map` / POJO / `record` | `"object"` | 嵌套对象 |
| `enum` | `"string", enum: [...]` | 自动提取枚举值 |
| `Optional<T>` | 按 T 映射 + 非必填 | 包装类型的空安全 |

**注解支持：**

| 注解 | 来源 | 用途 |
|------|------|------|
| `@McpToolParam(required, description)` | Spring AI | 参数描述 + 必填标记 |
| `@Nullable` | Spring / JSpecify | 标记为 non-required |
| `@JsonProperty(required)` | Jackson | 必填标记 |
| `@JsonPropertyDescription` | Jackson | 字段描述 |

### 2.6 编译配置

`pom.xml` 中必须开启 `-parameters` 编译选项，否则方法参数名会丢失：

```xml
<plugin>
    <groupId>org.apache.maven.plugins</groupId>
    <artifactId>maven-compiler-plugin</artifactId>
    <configuration>
        <parameters>true</parameters>
        <source>17</source>
        <target>17</target>
    </configuration>
</plugin>
```

### 2.7 打包

使用 **maven-assembly-plugin** 或 **maven-shade-plugin** 打包为 fat JAR（含依赖），并将 `plugin.json` 和 SPI 配置文件包含在 JAR 中：

```xml
<plugin>
    <groupId>org.apache.maven.plugins</groupId>
    <artifactId>maven-assembly-plugin</artifactId>
    <configuration>
        <descriptorRefs>
            <descriptorRef>jar-with-dependencies</descriptorRef>
        </descriptorRefs>
    </configuration>
</plugin>
```

产出物是一个独立 JAR 文件，直接上传到插件市场。

### 2.8 构建时 tool_definitions 生成

> `plugin.json` 中的 `toolDefinitions` 字段包含每个工具的 `input_schema` / `output_schema`，
> 用于市场展示和 LLM 理解插件能力。**该字段由构建工具自动生成**，开发者无需手动编写。

**实现方式：**

在 `pom.xml` 中添加 `exec-maven-plugin`，在 `package` 阶段前运行 `ToolDefinitionGenerator`：

```xml
<plugin>
    <groupId>org.codehaus.mojo</groupId>
    <artifactId>exec-maven-plugin</artifactId>
    <version>3.1.0</version>
    <executions>
        <execution>
            <phase>process-classes</phase>
            <goals>
                <goal>java</goal>
            </goals>
            <configuration>
                <mainClass>com.ailite.mcp.plugin.generator.ToolDefinitionGenerator</mainClass>
                <classpathScope>runtime</classpathScope>
                <arguments>
                    <argument>${project.build.outputDirectory}</argument>
                    <argument>${project.basedir}/src/main/resources/plugin.json</argument>
                </arguments>
            </configuration>
        </execution>
    </executions>
</plugin>
```

**ToolDefinitionGenerator 实现**（位于 `jplugin-common` 中，作为公共构建工具提供）：

```java
package com.ailite.mcp.plugin.generator;

import com.ailite.mcp.plugin.spi.McpPlugin;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.ai.mcp.ToolCallback;
import org.springframework.ai.mcp.ToolCallbacks;
import org.springframework.ai.util.json.schema.JsonSchemaGenerator;

import java.io.File;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.file.Path;
import java.util.*;

/**
 * 构建时工具：扫描编译后的 class 文件中的 @McpTool 注解，
 * 自动生成 input_schema/output_schema，写入 plugin.json 的 toolDefinitions 字段。
 */
public class ToolDefinitionGenerator {

    public static void main(String[] args) throws Exception {
        Path classesDir = Path.of(args[0]);    // target/classes
        Path pluginJsonPath = Path.of(args[1]); // src/main/resources/plugin.json

        // 1. 加载编译后的 class
        try (URLClassLoader loader = new URLClassLoader(
                new URL[]{classesDir.toUri().toURL()},
                ToolDefinitionGenerator.class.getClassLoader())) {

            // 2. 通过 ServiceLoader 发现 McpPlugin 实现
            ServiceLoader<McpPlugin> plugins = ServiceLoader.load(McpPlugin.class, loader);
            List<Map<String, Object>> tools = new ArrayList<>();

            for (McpPlugin plugin : plugins) {
                // 3. 扫描 @McpTool 方法生成 ToolCallback
                ToolCallback[] callbacks = ToolCallbacks.from(plugin);
                for (ToolCallback cb : callbacks) {
                    Map<String, Object> toolDef = new LinkedHashMap<>();
                    toolDef.put("name", cb.getToolDefinition().name());
                    toolDef.put("description", cb.getToolDefinition().description());

                    // 4. input_schema 由 JsonSchemaGenerator 自动推导
                    toolDef.put("input_schema", cb.getToolDefinition().inputSchema());
                    toolDef.put("output_schema", cb.getToolDefinition().outputSchema());

                    tools.add(toolDef);
                }
            }

            // 5. 写入 plugin.json
            ObjectMapper mapper = new ObjectMapper();
            JsonNode root = mapper.readTree(pluginJsonPath.toFile());
            ((ObjectNode) root).replace("toolDefinitions", mapper.valueToTree(tools));
            mapper.writerWithDefaultPrettyPrinter().writeValue(pluginJsonPath.toFile(), root);

            System.out.println("Generated " + tools.size() + " tool definitions → plugin.json");
        }
    }
}
```

**运行流程：**

```
compile (javac + -parameters)
    ↓
process-classes (exec-maven-plugin: ToolDefinitionGenerator)
    ├── 加载 target/classes 中的 McpPlugin 实现
    ├── ToolCallbacks.from(plugin) 扫描 @McpTool 注解
    ├── JsonSchemaGenerator 生成 input_schema
    └── 写入 plugin.json (更新 toolDefinitions 数组)
    ↓
package (maven-assembly-plugin)
    └── src/main/resources/plugin.json（已包含完整 toolDefinitions）
         打包进 JAR
    ↓
upload JAR → 后端解析 plugin.json → 写入 mcp_plugin.tool_definitions
```

**依赖要求：** `ToolDefinitionGenerator` 在构建时需要 `spring-ai-mcp-annotations` 在 classpath 上。如果插件项目的 `<scope>provided</scope>`，需在 `exec-maven-plugin` 中额外添加运行时依赖或使用 `jplugin-common` 作为 parent POM。

### 2.9 运行时注册机制

插件被 jhost 加载后，Spring AI 自动扫描 `@McpTool` 注解并注册到 MCP Server：

```
jhost PluginManager
  → URLClassLoader 加载外部 JAR
  → ServiceLoader<McpPlugin> 发现插件实现
  → ToolCallbacks.from(plugin) 扫描 @McpTool 方法
  → JsonSchemaGenerator 自动生成 input_schema
  → McpSyncServer.addTool(spec) 注册到 Streamable HTTP 端点
```

---

## 3. Python 插件开发

### 3.1 项目结构

```
my-python-plugin/
├── pyproject.toml                 # Python 包配置
├── plugin.json                    # 插件元数据（toolDefinitions 构建时自动生成）
├── MANIFEST.in                    # 包含 plugin.json
├── scripts/
│   └── generate_tool_defs.py      # 构建时扫描 @mcp.tool 生成 toolDefinitions
└── my_plugin/
    ├── __init__.py
    └── tools.py                   # @mcp.tool 工具定义
```

### 3.2 依赖

使用 MCP Python SDK（`mcp` 包）的 `FastMCP` 和 `@mcp.tool` 注解：

```toml
# pyproject.toml
[project]
name = "plugin-knowledge-search"
version = "1.0.0"
description = "知识库搜索插件"
dependencies = [
    "mcp>=1.0.0",
]

[build-system]
requires = ["setuptools"]
build-backend = "setuptools.backends._legacy:_Backend"

[tool.setuptools.package-data]
* = ["*.json"]
```

在 `MANIFEST.in` 中声明包含 `plugin.json`：

```
include plugin.json
```

### 3.3 @mcp.tool 声明工具

使用 MCP Python SDK 的 `FastMCP` 和 `@mcp.tool` 声明工具，**与 Java 的 `@McpTool` 等价**：

```python
# my_plugin/tools.py
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("knowledge-search")

@mcp.tool(description="在企业知识库中搜索相关内容，支持语义搜索和关键词搜索")
async def knowledge_search(
    query: str = Field(description="搜索关键词或问题"),
    top_k: int = Field(default=5, description="返回结果数量"),
    search_type: str = Field(default="hybrid", description="搜索方式: hybrid/vector/keyword"),
) -> dict:
    """Search enterprise knowledge base"""
    # 实现逻辑
    return {"results": [], "total": 0}


@mcp.tool(description="列出当前用户有权限访问的知识空间列表")
async def knowledge_list_spaces() -> list:
    """List available knowledge spaces"""
    return []
```

### 3.4 注解到 MCP 工具的映射

| Java `@McpTool` | Python `@mcp.tool` | 效果 |
|-----------------|-------------------|------|
| `@McpTool(description=...)` | `@mcp.tool(description=...)` | 工具描述 |
| `@McpToolParam(description=...)` | `Field(description=...)` | 参数描述 |
| `@Nullable` | `default=None` | 非必填参数 |
| 方法名 `knowledge_search` | 函数名 `knowledge_search` | 工具名 |
| 类型注解 `String query` | 类型注解 `str query` | JSON Schema 类型映射 |

运行时，`FastMCP` 自动扫描 `@mcp.tool` 注解，通过类型注解推导 JSON Schema，不需要 FastAPI 路由或 OpenAPI 中间转换。

### 3.5 构建时 toolDefinitions 生成

与 Java `ToolDefinitionGenerator` 对应，Python 在打包前通过脚本扫描 `@mcp.tool` 生成 `toolDefinitions`。

**`scripts/generate_tool_defs.py`：**

```python
#!/usr/bin/env python
"""
构建时工具定义生成器。
扫描 FastMCP 实例的 @mcp.tool 注解，自动生成 input_schema，写入 plugin.json。
用法：python scripts/generate_tool_defs.py my_plugin/tools.py plugin.json
"""
import importlib
import json
import sys
from pathlib import Path


def generate(module_path: str, plugin_json_path: str):
    # 1. 动态加载模块
    module_path = Path(module_path)
    spec = importlib.util.spec_from_file_location("plugin", module_path)
    module = importlib.util.module_from_spec(spec)
    sys.modules["plugin"] = module
    spec.loader.exec_module(module)

    # 2. 查找 FastMCP 实例
    for attr_name in dir(module):
        attr = getattr(module, attr_name)
        if attr.__class__.__name__ == "FastMCP":
            # 从 FastMCP 获取工具列表（内部维护了工具定义）
            tools = []
            if hasattr(attr, "_tool_manager") and hasattr(attr._tool_manager, "list_tools"):
                for tool in attr._tool_manager.list_tools():
                    tools.append({
                        "name": tool.name,
                        "description": tool.description,
                        "input_schema": tool.input_schema,
                    })
            else:
                # 备选：通过 attrs 反射获取
                for name in dir(attr):
                    obj = getattr(attr, name, None)
                    if hasattr(obj, "__mcp_tool__"):
                        tool_meta = obj.__mcp_tool__
                        tools.append({
                            "name": tool_meta.get("name", name),
                            "description": tool_meta.get("description", ""),
                            "input_schema": tool_meta.get("input_schema", {"type": "object", "properties": {}}),
                        })

            # 3. 写入 plugin.json
            plugin_path = Path(plugin_json_path)
            plugin = json.loads(plugin_path.read_text(encoding="utf-8"))
            plugin["toolDefinitions"] = tools
            plugin_path.write_text(
                json.dumps(plugin, indent=2, ensure_ascii=False), encoding="utf-8"
            )
            print(f"Generated {len(tools)} tool definitions → {plugin_json_path}")
            return

    print("Warning: No FastMCP instance found in module")


if __name__ == "__main__":
    import importlib.util
    generate(sys.argv[1], sys.argv[2])
```

**打包流程：**

```
编写 @mcp.tool 工具代码
    ↓
python scripts/generate_tool_defs.py my_plugin/tools.py plugin.json
    ├── 动态加载模块
    ├── 发现 FastMCP 实例
    ├── 读取 @mcp.tool 注解 → input_schema
    └── 写入 plugin.json (更新 toolDefinitions)
    ↓
python -m build
    └── 产出 .whl（含完整 plugin.json）
    ↓
上传 .whl → 后端解析 plugin.json → 写入 mcp_plugin.tool_definitions
```

### 3.6 BasePlugin 基类

pyhost 提供了 `BasePlugin` 基类，管理插件生命周期：

```python
from mcp_host.base import BasePlugin

class KnowledgePlugin(BasePlugin):
    def on_activate(self, config: dict):
        """插件激活时调用，接收管理员配置"""
        self.service_url = config.get("service_url")
        self.api_key = config.get("api_key")

    def on_deactivate(self):
        """插件停用时清理资源"""

    def on_config_update(self, new_config: dict):
        """配置热更新"""
        self.config.update(new_config)
```

### 3.7 运行时注册流程

pyhost 加载 Python 插件后，将 `FastMCP` 实例中的工具注册到 Streamable HTTP 端点：

```
pyhost PluginManager
  → pip install .whl
  → import my_plugin.tools
  → 发现 FastMCP 实例 (mcp)
  → mcp._tool_manager.list_tools() 获取所有工具定义
  → 注册到 pyhost 的 MCP Server (Streamable HTTP)
  → POST /mcp/{instance_id} 接收 MCP 请求
```

### 3.8 认证与凭证处理

插件开发者只需关注 **configSchema 中的敏感配置**（password 类型），系统自动处理其余认证：

| 认证场景 | 处理方式 | 插件需关注？ |
|---------|---------|-------------|
| **configSchema 密钥**（管理员填写） | 管理员在安装时填写，`on_activate(config)` 接收，系统加解密 | **是** — 在 `on_activate` 中取用即可 |
| **内部宿主认证**（pyhost/jhost） | 系统预共享 Token，后端→宿主自动携带 | 否 — 透明处理 |
| **自注册服务认证** | 管理员配置后加密存储，后端调用时自动构造请求头 | 否 — 插件不涉及 |

**Java 插件示例：接收管理员配置的密钥**

```java
public class DbQueryPlugin implements McpPlugin {
    private String password;

    public void activate(Map<String, Object> config) {
        // config 中的 password 字段已由系统解密，直接使用
        this.password = (String) config.get("password");
        // 不要将密码写入日志
    }
}
```

**Python 插件示例：**

```python
from mcp_host.base import BasePlugin

class KnowledgePlugin(BasePlugin):
    def on_activate(self, config: dict):
        # config 中的 password 字段已由系统解密
        self.api_key = config.get("api_key")
        # 使用 API Key 初始化客户端
```

**重要原则：** 插件代码中不应处理加解密、Token 管理或 HTTP 认证头构造。这些由系统层统一处理。

---

## 4. 插件示例

### 4.1 日期时间工具 (Java)

见上文 §2.4 的 `DateTimePlugin`。零依赖，适合作为入门参考。

**plugin.json：**

```json
{
  "pluginId": "datetime",
  "name": "日期时间工具",
  "version": "1.0.0",
  "description": "提供当前日期时间查询、日期加减计算、日期差值计算等功能",
  "author": "LiteKnow官方",
  "category": "office",
  "launchType": "jar",
  "configSchema": [],
  "toolDefinitions": [
    {
      "name": "datetime_now",
      "description": "获取当前日期时间，包括年月日时分秒、星期几、时区信息",
      "input_schema": {
        "type": "object",
        "properties": {
          "timezone": {"type": "string", "description": "时区，如 Asia/Shanghai"}
        }
      }
    },
    {
      "name": "datetime_calc",
      "description": "日期加减计算",
      "input_schema": {
        "type": "object",
        "properties": {
          "days": {"type": "integer", "description": "天数"},
          "months": {"type": "integer", "description": "月数"},
          "format": {"type": "string", "description": "输出格式，默认 yyyy-MM-dd"}
        }
      }
    },
    {
      "name": "datetime_diff",
      "description": "计算两个日期的差值",
      "input_schema": {
        "type": "object",
        "properties": {
          "startDate": {"type": "string", "description": "开始日期 yyyy-MM-dd"},
          "endDate": {"type": "string", "description": "结束日期 yyyy-MM-dd"},
          "unit": {"type": "string", "description": "单位: days/hours/minutes"}
        },
        "required": ["startDate", "endDate"]
      }
    }
  ]
}
```

### 4.2 知识库检索 (Java)

使用 `RestClient` 调用内部知识库服务：

```java
package com.example;

import com.ailite.mcp.plugin.spi.McpPlugin;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.lang.Nullable;
import org.springframework.web.client.RestClient;
import java.util.*;

public class KnowledgePlugin implements McpPlugin {

    private RestClient restClient;

    /**
     * 由 jhost 在加载插件后调用，传入管理员配置。
     * 方法名固定为 activate，由 PluginManager 反射调用。
     */
    public void activate(Map<String, Object> config) {
        String serviceUrl = (String) config.getOrDefault("service_url", "http://localhost:8080");
        this.restClient = RestClient.create(serviceUrl);
    }

    @McpTool(description = "在企业知识库中搜索相关内容，支持语义搜索和关键词搜索")
    public Map<String, Object> knowledge_search(
            @McpToolParam(description = "搜索关键词或问题") String query,
            @McpToolParam(description = "搜索方式: hybrid/vector/keyword") @Nullable String searchType,
            @McpToolParam(description = "返回结果数量，默认5，最大20") @Nullable Integer topK) {

        Map<String, Object> body = new HashMap<>();
        body.put("query", query);
        body.put("searchType", searchType != null ? searchType : "hybrid");
        body.put("topK", topK != null ? Math.min(topK, 20) : 5);

        return restClient.post()
            .uri("/api/v1/knowledge/search")
            .body(body)
            .retrieve()
            .body(Map.class);
    }
}
```

### 4.3 数据库查询 (Java)

```java
package com.example;

import com.ailite.mcp.plugin.spi.McpPlugin;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.lang.Nullable;
import javax.sql.DataSource;
import java.sql.*;
import java.util.*;

public class DbQueryPlugin implements McpPlugin {

    private DataSource dataSource;
    private static final Pattern DML_PATTERN = Pattern.compile(
        "\\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|REPLACE|EXEC)\\b",
        Pattern.CASE_INSENSITIVE);

    public void activate(Map<String, Object> config) {
        // 创建连接池（配置由管理员在安装时填写）
        String url = (String) config.get("jdbc_url");
        String user = (String) config.get("username");
        String pass = (String) config.get("password");
        // 实际使用 HikariCP 创建 DataSource
        this.dataSource = createDataSource(url, user, pass);
    }

    @McpTool(description = "执行 SQL SELECT 查询，仅支持只读查询操作")
    public Map<String, Object> db_query(
            @McpToolParam(description = "SELECT 查询语句") String sql,
            @McpToolParam(description = "最大返回行数，默认50，最大1000") @Nullable Integer maxRows) {

        // 安全检查
        String upper = sql.trim().toUpperCase();
        if (!upper.startsWith("SELECT")) {
            throw new SecurityException("仅允许 SELECT 查询");
        }
        if (DML_PATTERN.matcher(sql).find()) {
            throw new SecurityException("查询包含不允许的操作关键词");
        }

        int limit = maxRows != null ? Math.min(maxRows, 1000) : 50;

        try (Connection conn = dataSource.getConnection();
             Statement stmt = conn.createStatement()) {
            stmt.setQueryTimeout(10);
            stmt.setMaxRows(limit);

            try (ResultSet rs = stmt.executeQuery(sql)) {
                ResultSetMetaData meta = rs.getMetaData();
                int colCount = meta.getColumnCount();
                List<Map<String, Object>> rows = new ArrayList<>();

                while (rs.next()) {
                    Map<String, Object> row = new LinkedHashMap<>();
                    for (int i = 1; i <= colCount; i++) {
                        row.put(meta.getColumnLabel(i), rs.getObject(i));
                    }
                    rows.add(row);
                }

                return new LinkedHashMap<>() {{
                    put("columns", getColumnNames(meta));
                    put("rows", rows);
                    put("row_count", rows.size());
                    put("truncated", rows.size() >= limit);
                }};
            }
        } catch (SQLException e) {
            throw new RuntimeException("数据库查询错误: " + e.getMessage());
        }
    }

    private List<String> getColumnNames(ResultSetMetaData meta) throws SQLException {
        List<String> names = new ArrayList<>();
        for (int i = 1; i <= meta.getColumnCount(); i++) {
            names.add(meta.getColumnLabel(i));
        }
        return names;
    }

    private DataSource createDataSource(String url, String user, String pass) {
        // 使用 HikariCP 创建连接池
        return new com.zaxxer.hikari.HikariDataSource() {{
            setJdbcUrl(url);
            setUsername(user);
            setPassword(pass);
            setMaximumPoolSize(5);
            setMinimumIdle(1);
            setReadOnly(true);
            setConnectionTimeout(5000);
        }};
    }
}
```

### 4.4 文件管理 (Java)

路径安全校验示例：

```java
package com.example;

import com.ailite.mcp.plugin.spi.McpPlugin;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.lang.Nullable;
import java.io.IOException;
import java.nio.file.*;
import java.util.*;
import java.util.stream.Collectors;
import java.util.stream.Stream;

public class FilePlugin implements McpPlugin {

    private List<Path> allowedPaths;

    public void activate(Map<String, Object> config) {
        String paths = (String) config.getOrDefault("allowed_paths", "/data/share");
        this.allowedPaths = Arrays.stream(paths.split(","))
            .map(String::trim).map(Path::of).toList();
    }

    @McpTool(description = "列出指定目录下的文件列表")
    public Map<String, Object> file_list(
            @McpToolParam(description = "目录路径（相对于允许目录）") String path,
            @McpToolParam(description = "是否递归列出子目录") @Nullable Boolean recursive) throws IOException {

        Path resolved = resolveSafePath(path);
        try (Stream<Path> stream = Files.list(resolved)) {
            List<Map<String, Object>> files = stream
                .map(p -> {
                    try {
                        return new LinkedHashMap<String, Object>() {{
                            put("name", p.getFileName().toString());
                            put("is_dir", Files.isDirectory(p));
                            put("size", Files.isRegularFile(p) ? Files.size(p) : 0);
                            put("last_modified", Files.getLastModifiedTime(p).toString());
                        }};
                    } catch (IOException e) {
                        return Map.<String, Object>of("name", p.getFileName().toString(), "error", e.getMessage());
                    }
                })
                .collect(Collectors.toList());
            return Map.of("path", path, "files", files, "count", files.size());
        }
    }

    @McpTool(description = "读取文本文件的内容（支持 txt/md/json/csv/xml/log 等）")
    public Map<String, Object> file_read(
            @McpToolParam(description = "文件路径（相对于允许目录）") String path,
            @McpToolParam(description = "文件编码，默认 UTF-8") @Nullable String encoding) throws IOException {

        Path resolved = resolveSafePath(path);
        if (!Files.isRegularFile(resolved) || !Files.isReadable(resolved)) {
            throw new IllegalArgumentException("文件不可读或不存在: " + path);
        }
        long size = Files.size(resolved);
        if (size > 10 * 1024 * 1024) {
            throw new IllegalArgumentException("文件超过 10MB 限制");
        }
        String content = Files.readString(resolved,
            encoding != null ? java.nio.charset.Charset.forName(encoding)
                             : java.nio.charset.StandardCharsets.UTF_8);
        return Map.of("path", path, "size", size, "content", content);
    }

    private Path resolveSafePath(String userPath) {
        Path resolved = Path.of(userPath).normalize().toAbsolutePath();
        boolean allowed = allowedPaths.stream()
            .anyMatch(p -> resolved.startsWith(p.normalize().toAbsolutePath()));
        if (!allowed) {
            throw new SecurityException("文件路径不在允许范围内");
        }
        return resolved;
    }
}
```

### 4.5 通知消息发送 (Java)

多通道通知示例：

```java
package com.example;

import com.ailite.mcp.plugin.spi.McpPlugin;
import org.springframework.ai.mcp.annotation.McpTool;
import org.springframework.ai.mcp.annotation.McpToolParam;
import org.springframework.lang.Nullable;
import org.springframework.web.client.RestClient;
import java.util.*;

public class NotificationPlugin implements McpPlugin {

    private RestClient restClient;
    private String wechatWebhook;

    public void activate(Map<String, Object> config) {
        this.restClient = RestClient.create();
        this.wechatWebhook = (String) config.getOrDefault("wechat_webhook", "");
    }

    @McpTool(description = "发送通知消息，支持邮件和企业微信机器人（需在配置中设置 Webhook）")
    public Map<String, Object> send_notification(
            @McpToolParam(description = "通道: wechat_bot") String channel,
            @McpToolParam(description = "消息标题") String title,
            @McpToolParam(description = "消息正文（支持 Markdown）") String content,
            @McpToolParam(description = "接收人列表") @Nullable List<String> recipients) {

        return switch (channel) {
            case "wechat_bot" -> sendWechatBot(content);
            default -> throw new IllegalArgumentException("不支持的消息通道: " + channel);
        };
    }

    private Map<String, Object> sendWechatBot(String content) {
        if (wechatWebhook.isEmpty()) {
            throw new IllegalStateException("未配置企业微信机器人 Webhook");
        }
        Map<String, Object> body = Map.of(
            "msgtype", "markdown",
            "markdown", Map.of("content", content));
        Map resp = restClient.post().uri(wechatWebhook).body(body).retrieve().body(Map.class);
        return Map.of("status", "sent", "channel", "wechat_bot", "response", resp);
    }
}
```

### 4.6 文档生成 (Java)

Work in progress - requires Apache POI dependency.

### 4.7 知识库检索 (Python)

使用 `@mcp.tool` 声明工具，对应 §3 的 Python 开发模式：

```python
# my_plugin/tools.py
from mcp.server.fastmcp import FastMCP
from pydantic import Field
import httpx

mcp = FastMCP("knowledge-search")


@mcp.tool(description="在企业知识库中搜索相关内容，支持语义搜索和关键词搜索")
async def knowledge_search(
    query: str = Field(description="搜索关键词或问题"),
    top_k: int = Field(default=5, description="返回结果数量，最大20"),
    search_type: str = Field(default="hybrid", description="搜索方式: hybrid/vector/keyword"),
) -> dict:
    """Search enterprise knowledge base"""
    async with httpx.AsyncClient() as client:
        resp = await client.post(
            "http://localhost:8080/api/v1/knowledge/search",
            json={"query": query, "searchType": search_type, "topK": min(top_k, 20)},
            timeout=10.0,
        )
        resp.raise_for_status()
        return resp.json()


@mcp.tool(description="列出当前用户有权限访问的知识空间列表")
async def knowledge_list_spaces() -> list:
    """List available knowledge spaces"""
    async with httpx.AsyncClient() as client:
        resp = await client.get(
            "http://localhost:8080/api/v1/knowledge/spaces",
            timeout=10.0,
        )
        resp.raise_for_status()
        return resp.json()
```

---

## 5. ConfigFieldDef

管理员安装插件时需要填写的配置项 schema，在 `plugin.json` 的 `configSchema` 字段中声明。

```java
public class ConfigFieldDef {
    private String key;            // 配置键名，如 "api_key"
    private String label;          // 展示标签，如 "API Key"
    private String type;           // string | password | number | select
    private boolean required;      // 是否必填
    private String defaultValue;   // 默认值
    private String description;    // 说明文字
    private List<Option> options;  // select 类型的选项
    private VisibleWhen visibleWhen; // 条件显示

    public static class VisibleWhen {
        private String field;      // 依赖的字段 key
        private String equals;     // 当该字段等于此值时显示
    }

    public static class Option {
        private String label;      // 选项展示文字
        private String value;      // 选项值
    }
}
```

**校验规则：**

| 规则 | 说明 |
|------|------|
| `required: true` 必须填写 | 前端和后端双重校验 |
| `type: number` 必须是有效数字 | 前端校验 |
| `type: select` 值必须在 `options` 中 | 前端校验 |
| `visibleWhen` 条件不满足时字段不提交 | 前端根据条件控制 |

---

## 6. 安全规范

插件开发过程中必须遵循以下安全规范（Java / Python 通用）：

| 规范 | Java 实现 | Python 实现 |
|------|-----------|-------------|
| **SQL 注入防护** | SELECT 关键词拦截 + DML 正则黑名单 | 使用参数化查询，避免 f-string 拼接 SQL |
| **路径遍历防护** | `resolveSafePath()` 白名单前缀校验 | `Path.resolve().relative_to(allowed_path)` |
| **超时控制** | `stmt.setQueryTimeout(10)` | `httpx.Client(timeout=10.0)` |
| **结果截断** | `setMaxRows(limit)` + `truncated` 标记 | 切片 `results[:limit]` + `truncated` 标记 |
| **内网防护** | 域名白名单 + 内网 IP 黑名单 | `ipaddress` 模块判断内网地址 |
| **输入校验** | `@McpToolParam` + 方法内边界检查 | Pydantic `Field` 约束 + 方法内校验 |

---

## 7. 注册与部署

### 7.1 上传插件包

管理员将 JAR 或 WHL 文件上传到市场：

```bash
# 上传 Java 插件
POST /mcp/market/upload
Content-Type: multipart/form-data
file: @dbquery-plugin.jar
pluginId: dbquery
```

上传后系统自动：
1. 计算 MD5 校验和
2. 存储到对象存储
3. 解析 `plugin.json` 更新 `mcp_plugin` 记录
4. 更新 `config_schema` 和 `tool_definitions`（`toolDefinitions` 已在构建时由 `ToolDefinitionGenerator` 写入 `plugin.json`）

> `tool_definitions` 是在构建阶段由 `ToolDefinitionGenerator` 扫描 `@McpTool` 注解自动生成的，见 §2.8。上传时直接读取 `plugin.json` 中的完整内容即可，无需运行期扫描。

### 7.2 上架

设置 `is_market=1` 后插件出现在市场列表中，管理员可安装使用。

### 7.3 安装流程

详见 [安装配置方案](MCP%E6%8F%92%E4%BB%B6%E5%AE%89%E8%A3%85%E9%85%8D%E7%BD%AE%E6%96%B9%E6%A1%88.md) 中的安装流程。
