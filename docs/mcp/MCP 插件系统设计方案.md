# MCP 插件系统设计方案

## 1. 概述

MCP 插件系统围绕四个核心实体构建，涵盖从插件定义、市场发布、安装配置到工具调用的完整链路。

```
                      ┌──────────────────────────────────────────────┐
                      │              四层实体模型                     │
                      ├──────────────────────────────────────────────┤
                      │                                              │
                      │  mcp_plugin (1)                              │
                      │  插件市场目录 — 描述一个可安装的插件          │
                      │  ├─ config_schema: 安装配置字段定义           │
                      │  └─ tool_definitions: 提供的工具定义          │
                      │         │                                     │
                      │         ▼ 安装                                │
                      │  mcp_plugin_instance (N)                     │
                      │  已安装的插件实例 — 持有独立配置              │
                      │  ├─ config_json: 用户配置（加密存储）          │
                      │  ├─ server_type: python / java                │
                      │  └─ server_id: → mcp_server                   │
                      │         │                                     │
                      │         ▼ syncTools                           │
                      │  mcp_my_tool (N)                             │
                      │  我的工具 — 可绑定到 Agent                   │
                      │  ├─ source_type: plugin_instance / self       │
                      │  ├─ instance_id: → mcp_plugin_instance       │
                      │  ├─ server_id: → mcp_server (路由)            │
                      │  └─ input_schema: LLM 调用参数 Schema         │
                      │                                              │
                      │  mcp_server (传输层，不感知实例)              │
                      │  MCP 协议服务 — Streamable HTTP                    │
                      │  ├─ pyhost :8082 — Python 实例共享              │
                      │  └─ jhost  :8089 — Java 实例共享                │
                      │                                              │
                      └──────────────────────────────────────────────┘
```

### 传输层：Streamable HTTP

MCP 协议定义三种传输方式，我们统一使用 **Streamable HTTP**（MCP 2025 年新增）：

| 方式 | 说明 | 是否使用 |
|------|------|---------|
| **Streamable HTTP** | 纯 HTTP POST，请求/响应模式。同步返回 JSON，流式返回 `text/event-stream`。无状态，无需长连接 | ✅ pyhost / jhost / 自注册服务 |
| SSE | Server-Sent Events，需长连接 + session 管理 | ❌ |
| stdio | 子进程 stdin/stdout 通信 | ❌ |

Streamable HTTP 的优势：
- **无状态**：每个请求独立，无需 session 协商，标准 HTTP 负载均衡即可
- **简单**：`POST /mcp` + JSON-RPC 请求体，响应体即结果
- **兼容**：可复用现有 HTTP 基础设施（反向代理、CDN、鉴权中间件）

通信方式：
```
后端 → POST http://pyhost:8082/mcp/{instance_id}  → JSON-RPC
后端 → POST http://jhost:8089/mcp/{instance_id}   → JSON-RPC
```

### 核心设计决策

| 决策 | 说明 |
|------|------|
| **mcp_server 无 instance_id** | mcp_server 是纯传输层，不感知插件实例。由 `mcp_plugin_instance.server_id` 指向它 |
| **mcp_plugin_instance 持 config** | 每个实例独立存储用户配置（加密），互不干扰 |
| **mcp_my_tool 替代 mcp_tool** | 从工具定义改为"我的工具"，区分来源（插件实例/自注册服务） |
| **一份代码，多实例运行** | JAR/Python 包只安装一次。Java 通过 ClassLoader + ServiceLoader 多次 new 创建实例；Python 通过 pyhost 按 instance_id 路由到同一份代码的不同配置上下文 |
| **mcp_plugin.tool_definitions** | 插件在市场中声明工具定义，LLM 据此理解插件能力 |

### MCP Server 认证机制

MCP Server 认证分两个场景：

| 场景 | 认证方式 | 说明 |
|------|---------|------|
| **内部宿主（pyhost/jhost）** | `MCP_INTERNAL_TOKEN` | 后端与宿主之间预共享的 Bearer Token，双方配置在 `application.yml` 中 |
| **自注册 Streamable HTTP 服务** | 管理员配置（按需） | `mcp_server.auth_type` + `mcp_server.auth_config`，支持多种认证类型 |

#### 内部宿主认证

pyhost/jhost 是系统内部组件，使用预共享 Token 认证：

```
后端 → POST http://pyhost:8082/mcp/{instance_id}
       Header: Authorization: Bearer ${mcp.internal-token}
       
后端 → POST http://jhost:8089/mcp/{instance_id}
       Header: Authorization: Bearer ${mcp.internal-token}
```

pyhost/jhost 收到请求后校验 `Authorization` 头，Token 不匹配则返回 401。

```yaml
# application.yml
mcp:
  internal-token: "a1b2c3d4-..."    # 启动时自动生成，或管理员配置
```

#### 自注册服务认证

管理员添加 Streamable HTTP MCP 服务时，可配置认证信息，存入 `mcp_server` 表：

| 认证类型 (`auth_type`) | 说明 | `auth_config` 示例 |
|------------------------|------|-------------------|
| `none` | 无认证 | `{}` |
| `bearer` | Bearer Token | `{"token": "sk-xxx..."}` |
| `api_key` | 自定义请求头 | `{"header": "X-API-Key", "value": "xxx..."}` |
| `basic` | HTTP Basic | `{"username": "admin", "password": "xxx..."}` |
| `oauth2` | OAuth2 客户端凭证 | `{"token_url": "...", "client_id": "...", "client_secret": "..."}` |

**认证流程：**

```
管理员注册服务
  ↓ 选择 auth_type + 填写凭证
  ↓ 后端加密存储到 mcp_server.auth_config
  ↓
后端调用工具时：
  → 读取 mcp_server.auth_type + auth_config（解密）
  → 根据 auth_type 构造 HTTP 请求头
  → 发起 Streamable HTTP 请求
  → 401？→ 记录错误 → 管理员更新凭证
```

`auth_config` 加密方式与 `mcp_plugin_instance.config_json` 一致（AES-256），密钥由系统配置。

## 2. 数据模型

### 2.1 mcp_plugin — 插件市场

| 字段 | 类型 | 说明 |
|------|------|------|
| id | INTEGER PK | 主键 |
| name | TEXT | 插件名称 |
| description | TEXT | 描述 |
| version | TEXT | 版本号 |
| category | TEXT | 分类（office/finance/ai/…） |
| status | TEXT | installed / uninstalled |
| plugin_key | TEXT | 插件唯一标识 |
| launch_type | TEXT | python / jar |
| config_schema | TEXT | **安装配置字段定义**（ConfigFieldDef JSON 数组） |
| **tool_definitions** | TEXT | **插件提供的工具定义**（name, description, input_schema, output_schema） |
| icon / author / tags | TEXT | 市场展示信息 |
| jar_key / md5 / file_size | TEXT/INT | JAR 存储信息 |

**tool_definitions 示例：**

```json
[
  {
    "name": "query_database",
    "description": "执行 SQL 查询语句，返回查询结果",
    "input_schema": {
      "type": "object",
      "properties": {
        "sql": {"type": "string", "description": "SQL 查询语句"},
        "database": {"type": "string", "description": "目标数据库名称"}
      },
      "required": ["sql"]
    },
    "output_schema": {
      "type": "array",
      "items": {"type": "object"}
    }
  }
]
```

市场列表返回时携带 `tool_definitions`，供 LLM 和用户理解插件能力。

### 2.2 mcp_plugin_instance — 插件实例

| 字段 | 类型 | 说明 |
|------|------|------|
| id | INTEGER PK | 主键 |
| plugin_id | INTEGER FK | → mcp_plugin.id |
| name | TEXT | 用户自定义实例名称（如"线上数据库"） |
| config_json | TEXT | **用户配置（加密 JSON 存储）** |
| server_type | TEXT | python / java — 实例运行的宿主类型 |
| server_id | INTEGER FK | → mcp_server.id — 关联的宿主 server |
| status | TEXT | running / stopped / error |

**关键规则：**
- Python 实例的 `server_id` → 共享的 pyhost Streamable HTTP server
- Java 实例的 `server_id` → 共享的 jhost Streamable HTTP server（同进程，ClassLoader 加载）
- 删除任意实例不删共享 server（pyhost/jhost 均为共享宿主，一个进程托管所有实例）

### 2.3 mcp_my_tool — 我的工具（替代 mcp_tool）

| 字段 | 类型 | 说明 |
|------|------|------|
| id | INTEGER PK | 主键 |
| name | TEXT | 工具名称 |
| description | TEXT | 工具描述（LLM 据此判断何时调用） |
| input_schema | TEXT | **输入参数 JSON Schema**（LLM 据此构造参数） |
| output_schema | TEXT | 输出结果 JSON Schema |
| source_type | TEXT | **来源：** `plugin_instance` / `self_registered` |
| instance_id | INTEGER FK | → mcp_plugin_instance.id（插件工具） |
| server_id | INTEGER FK | → mcp_server.id（路由到哪个 server 执行） |
| is_enabled | INTEGER | 是否启用 |

**来源说明：**

| 来源 | 创建时机 | instance_id | server_id |
|------|---------|-------------|-----------|
| `plugin_instance` | 安装/添加实例时通过 syncTools 创建 | 有值 | 实例关联的 server |
| `self_registered` | 管理员注册 Streamable HTTP 服务时 tools/list 发现 | NULL | 对应的 server |

### 2.4 mcp_server — MCP 协议传输层

| 字段 | 类型 | 说明 |
|------|------|------|
| id | INTEGER PK | 主键 |
| name | TEXT | 服务器名称 |
| transport_type | TEXT | streamable_http（MCP Streamable HTTP 传输协议） |
| source_type | TEXT | system / market |
| source_id | TEXT | system→python-host/java-host, market→plugin_key |

**与旧方案的关键区别：**

| 项目 | 旧方案（V021 之前） | 新方案 |
|------|-------------------|--------|
| mcp_server.instance_id | 有（V021 错误添加） | **代码不再使用该字段** |
| config 存储位置 | mcp_server.env_vars | **mcp_plugin_instance.config_json** |
| 工具表 | mcp_tool（工具定义） | **mcp_my_tool（我的工具）** |
| mcp_plugin.tool_definitions | 无 | **新增**，展示插件能力 |

## 3. 插件定义

Plugin `plugin.json` 是插件的元数据文件，包含两个核心 schema：`configSchema`（安装配置）和 `toolDefinitions`（工具定义）。

### 3.1 configSchema vs toolDefinitions

| 维度 | configSchema | toolDefinitions |
|------|-------------|-----------------|
| 用途 | 安装时用户填写 | LLM 调用时理解工具 |
| 消费方 | 前端 McpPluginConfigDialog | LlmToolAdapter → LLM |
| 字段类型 | ConfigFieldDef（string/password/number/select） | JSON Schema（object/properties/required） |
| 存储 | mcp_plugin.config_schema | mcp_plugin.tool_definitions |
| 运行时 | 传递给插件 on_activate(config) | 通过 syncTools 同步到 mcp_my_tool.input_schema |

`plugin.json` 的完整格式、`ConfigFieldDef` 类定义和示例参见 [MCP插件开发指南](MCP%E6%8F%92%E4%BB%B6%E5%BC%80%E5%8F%91%E6%8C%87%E5%8D%97.md)。

### 3.2 Input Schema 自动生成

每个 tool 的 `input_schema` 应**自动从代码生成**，而非硬编码。直接使用 Spring AI MCP Annotations 已有的实现，无需自定义注解和反射处理器。

#### Java 插件：Spring AI `@McpTool` 注解

**依赖：**

```xml
<dependency>
    <groupId>org.springframework.ai</groupId>
    <artifactId>spring-ai-mcp-annotations</artifactId>
</dependency>
```

**插件代码：**

```java
@Component
public class DatetimeTools {

    @McpTool(description = "获取当前日期时间，包括年月日时分秒、星期几、时区信息")
    public Map<String, Object> datetime_now(
            @McpToolParam(description = "时区，如 Asia/Shanghai") @Nullable String timezone) {
        // ... 方法体
    }

    @McpTool(description = "日期加减计算")
    public Map<String, Object> datetime_calc(
            @McpToolParam(description = "天数") int days,
            @McpToolParam(description = "月数") @Nullable Integer months,
            @McpToolParam(description = "输出格式 yyyy-MM-dd") String format) {
        // ...
    }

    @McpTool(description = "计算两个日期的差值")
    public Map<String, Object> datetime_diff(
            @McpToolParam(description = "开始日期 yyyy-MM-dd") String startDate,
            @McpToolParam(description = "结束日期 yyyy-MM-dd") String endDate,
            @McpToolParam(description = "单位: days/hours/minutes") String unit) {
        // ...
    }
}
```

**自动生成的 JSON Schema：**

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

**自动注册机制分为两层：**

| 场景 | 注册方式 | 说明 |
|------|---------|------|
| **静态插件**（Spring Boot 项目中） | `@Component` + `@McpTool` 自动扫描 | Spring Boot 启动时扫描上下文中的 `@Component` bean，自动注册到 `McpSyncServer` |
| **动态加载插件**（外部 JAR） | `ToolCallbacks.from(plugin)` 程序化注册 | PluginManager 通过 ServiceLoader 加载插件后，调用 Spring AI API 注册 |

动态加载插件的注册流程：

```java
// jhost PluginManager 中：
// 1. ServiceLoader 加载插件实例
ServiceLoader<McpPlugin> loader = ServiceLoader.load(pluginClass);
for (McpPlugin plugin : loader) {
    // 2. Spring AI 反射扫描 @McpTool 注解方法
    ToolCallback[] callbacks = ToolCallbacks.from(plugin);
    // 3. 转换为 MCP 协议规范
    for (ToolCallback cb : callbacks) {
        SyncToolSpecification spec = McpToolUtils.toSyncToolSpecifications(cb);
        mcpSyncServer.addTool(spec);
    }
}
```

**Spring AI 底层 JsonSchemaGenerator：**

`org.springframework.ai.util.json.schema.JsonSchemaGenerator` 负责将方法签名的 Java 类型映射为 JSON Schema：

| Java 类型 | JSON Schema type | 说明 |
|-----------|-----------------|------|
| `String` | `"string"` | 基础字符串 |
| `int` / `Integer` | `"integer"` | 整型 |
| `long` / `Long` | `"integer"` | 长整型 |
| `float` / `double` | `"number"` | 浮点 |
| `boolean` | `"boolean"` | 布尔 |
| `List` / `Collection` | `"array"` | 数组 |
| `Map` / POJO / `record` | `"object"` | 嵌套对象（递归展开） |

**Python 插件注册方式（pyhost）：**

FastMCP 实例的 `@mcp.tool` 注解等价于 Java 的 `@McpTool`，注册机制一致：

```python
# pyhost PluginManager 中：
# 1. 导入插件模块，发现 FastMCP 实例
import my_plugin.tools
mcp_instance = my_plugin.tools.mcp

# 2. FastMCP 已自动扫描 @mcp.tool 注解方法
#    内部维护了 tool_manager，包含所有工具定义

# 3. 直接获取工具定义列表
for tool in mcp_instance._tool_manager.list_tools():
    tool_name = tool.name
    input_schema = tool.input_schema  # 自动推导的 JSON Schema

# 4. 注册到 pyhost 的 MCP Server（Streamable HTTP）
pyhost_mcp_server.register_tools(tool_name, input_schema)
```
| `enum` | `"string", enum: [...]` | 自动提取枚举值 |
| `Optional<T>` | 按 T 映射 + 非必填 | 包装类型的空安全 |

额外的注解支持：

| 注解 | 来源 | 用途 |
|------|------|------|
| `@McpToolParam(required, description)` | Spring AI | 参数描述 + 必填标记 |
| `@Nullable` | Spring / JSpecify | 标记参数为非必填 |
| `@JsonProperty(required)` | Jackson | 必填标记 |
| `@JsonPropertyDescription` | Jackson | 字段描述 |
| `@JsonClassDescription` | Jackson | 类/方法描述 |
| `@Schema(description, required)` | Swagger | Swagger 兼容 |

**与 Swagger 的类比：**

| Swagger | Spring AI MCP |
|---------|--------------|
| `@ApiOperation(value = "xxx")` | `@McpTool(description = "xxx")` |
| `@ApiParam(value = "xxx", required = true)` | `@McpToolParam(description = "xxx")` + `@Nullable` |
| Spring Boot 自动扫描 `@RestController` | Spring Boot 自动扫描 `@Component` + `@McpTool` |
| 自动生成 OpenAPI JSON | `JsonSchemaGenerator` 自动生成 JSON Schema |
| Swagger UI 交互式调试 | Agent 自动调用 + McpPluginConfigDialog |

**编译期要求：**

- 方法参数名通过 `Method.getParameters().getName()` 获取，需编译时加 `-parameters` 参数（Maven compiler plugin 配置）
- 或使用 Spring 的 `ParameterNameDiscoverer` + `-debug` 编译选项
- 这一要求与 Spring AI 本身一致，非额外负担

#### Python 插件：MCP SDK `@mcp.tool` 注解

**依赖：** `mcp>=1.0.0`

```python
# tools.py
from mcp.server.fastmcp import FastMCP
from pydantic import Field

mcp = FastMCP("datetime")

@mcp.tool(description="获取当前日期时间，包括年月日时分秒、星期几、时区信息")
async def datetime_now(
    timezone: str = Field(default="Asia/Shanghai", description="时区，如 Asia/Shanghai"),
) -> dict:
    """Get current datetime"""
    # ... 方法体
    return {"datetime": "2025-01-01T12:00:00"}


@mcp.tool(description="日期加减计算")
async def datetime_calc(
    days: int = Field(default=0, description="天数"),
    months: int = Field(default=0, description="月数"),
) -> dict:
    """Calculate date offset"""
    return {"result": "2025-01-02"}
```

`FastMCP` 内部的 `JsonSchemaConverter` 与 Java 的 `JsonSchemaGenerator` 功能一致，都根据类型注解自动推导 JSON Schema。

#### tool_definitions 的两条写入路径

`mcp_plugin.tool_definitions`（市场展示）和 `mcp_my_tool.input_schema`（LLM 调用）来源不同：

**① 构建时写入（mcp_plugin.tool_definitions — 供市场列表展示）**

```
@McpTool 注解
    │
    ▼ 构建时 ToolDefinitionGenerator
扫描 class + JsonSchemaGenerator 生成 input_schema/output_schema
    │
    ▼ 写入 plugin.json
上传 JAR → 后端解析 plugin.json → mcp_plugin.tool_definitions
    │
    ▼
市场列表展示工具能力
```

**② 运行时写入（mcp_my_tool.input_schema — 供 LLM 调用）**

```
插件代码（注解/类型注解）
       │
       ▼ 编译期 / 加载时扫描
自动生成 JSON Schema（方法名→工具名，参数类型→Schema，注解→描述）
       │
       ▼
宿主返回 tools/list 响应
       │
       ▼
后端 syncTools() 写入 mcp_my_tool.input_schema
       │
       ▼
LlmToolAdapter 转换为 LLM 格式（OpenAI / Anthropic / Prompt）
```

## 4. 安装与多实例

### 5.1 首次安装流程

```
用户点击安装

  Step 1: 远程宿主安装插件代码（仅首次执行）
  ┌─ launchType=python → POST pyhost /api/plugins/install (pip install)
  └─ launchType=jar    → POST jhost /api/plugins/install-by-key (jar download)
  → plugin.status = 'installed'

  Step 2: 创建插件实例
  → INSERT INTO mcp_plugin_instance (plugin_id, name, config_json, ...)
  → config = 用户填写 → JSON 序列化 → AES 加密 → 存储

  Step 3: 创建 mcp_server
  ┌─ python → transport_type='streamable_http', url=pyhost/mcp/{instance_id}
  └─ jar    → transport_type='streamable_http', url=jhost/mcp/{instance_id}
  → 回填 instance.server_id = server.id
  → 回填 instance.server_type = launchType

  Step 4: 注册实例到远程宿主
  → POST pyhost/jhost /api/plugins/instances { instance_id, plugin_key, config }

  Step 5: 同步工具定义
  → syncTools(serverId) → MCP client.tools/list()
  → 写入 mcp_my_tool (source_type='plugin_instance', instance_id 回填)
```

### 5.2 添加实例（已有插件）

```
用户点击添加实例

  Step 1-5 与首次安装相同
  但跳过 Step 1（不重复安装插件代码）
```

### 5.3 卸载

```
用户点击卸载

  Step 1: 遍历所有实例
  → 对每个实例：
    a) 删除 mcp_my_tool (WHERE instance_id = ?)
    b) 删除 agent binding (通过 server_id 查找)
    c) 不删共享 server（pyhost/jhost 均为共享宿主进程）
    d) 删除实例本身

  Step 2: 远程宿主编卸载（best-effort）
  → POST pyhost/jhost /api/plugins/uninstall

  Step 3: plugin.status = 'uninstalled'
```

### 5.4 实例管理 REST API

| Method | Path | 说明 |
|--------|------|------|
| GET | `/v1/mcp/plugin-instance?pluginId=X` | 列出插件的所有实例 |
| GET | `/v1/mcp/plugin-instance/{id}` | 实例详情（含 config 脱敏、server 信息） |
| DELETE | `/v1/mcp/plugin-instance/{id}` | 删除实例（级联清理 tools+bindings+server） |

## 6. 我的工具（mcp_my_tool）

### 6.1 来源对比

| 方面 | plugin_instance | self_registered |
|------|----------------|-----------------|
| 触发 | 安装/添加插件实例 | 用户注册 Streamable HTTP URL |
| 发现方式 | syncTools() → MCP tools/list | syncTools() → MCP tools/list |
| 存储 | mcp_my_tool (instance_id=有值) | mcp_my_tool (instance_id=NULL) |
| 关联 server | 实例关联的 server | 注册时创建的 Streamable HTTP server |
| 生命周期 | 随实例创建/删除 | 随 server 创建/删除 |

### 6.2 工具同步 syncTools()

```java
@Transactional
public int syncTools(Long serverId, Long instanceId) {
    McpServer server = serverMapper.selectById(serverId);
    var client = clientManager.getOrCreateClient(server);
    List<McpSchema.Tool> tools = client.listTools().tools();

    // 删除该 server 的旧工具
    myToolMapper.delete(new LambdaQueryWrapper<McpMyTool>()
        .eq(McpMyTool::getServerId, serverId));

    // 批量插入新工具
    List<McpMyTool> newTools = tools.stream().map(t -> {
        McpMyTool tool = new McpMyTool();
        tool.setServerId(serverId);
        tool.setName(t.name());
        tool.setDescription(t.description());
        tool.setInputSchema(t.inputSchema() != null ? JSON.toJSONString(t.inputSchema()) : "{}");
        tool.setSourceType(instanceId != null ? "plugin_instance" : "self_registered");
        tool.setInstanceId(instanceId);
        tool.setIsEnabled(1);
        return tool;
    }).collect(Collectors.toList());

    for (McpMyTool tool : newTools) {
        myToolMapper.insert(tool);
    }
    return newTools.size();
}
```

### 6.3 工具调用流程

```
Agent 决定调用工具
  → McpToolEngine.listAvailableTools(agentId)
    → 从 mcp_my_tool 查询（按 agent binding 过滤）
    → 返回 McpToolVO 列表（name, description, input_schema, server_id）

  → LlmToolAdapter 转换为 LLM 原生格式
    ├── toOpenAiFormat()    → OpenAI function calling
    ├── toAnthropicFormat() → Claude tool use
    └── toPromptText()      → 本地模型纯文本

  → LLM 返回工具调用参数
  → McpToolEngine.callTool(McpCallRequest)
    → 从 mcp_my_tool 查找工具定义 + 参数校验
    → 通过 server_id 找到 McpServer
    → McpClientManager 获取客户端连接
    → MCP 协议调用 tools/call
    → 记录调用日志
```

### 6.4 工具绑定到 Agent

`mcp_agent_binding` 表维持现有结构：

| 字段 | 说明 |
|------|------|
| agent_id | FK → ai_agent.id |
| server_id | FK → mcp_server.id（通过 server 绑定所有工具） |
| tool_ids | 逗号分隔的工具 ID 列表（null=全部） |

绑定页面按 `mcp_my_tool` 展示可选工具，按 `source_type` 区分来源。

> **安全性和前端流程详见**：[MCP插件安装配置方案](MCP%E6%8F%92%E4%BB%B6%E5%AE%89%E8%A3%85%E9%85%8D%E7%BD%AE%E6%96%B9%E6%A1%88.md) §6 密钥安全处理 和 §8 前端流程

## 7. 数据迁移（V022）

```sql
-- ① mcp_plugin 增加 tool_definitions
ALTER TABLE mcp_plugin ADD COLUMN tool_definitions TEXT DEFAULT NULL;

-- ② mcp_plugin_instance 增加 server_type, server_id
ALTER TABLE mcp_plugin_instance ADD COLUMN server_type TEXT DEFAULT 'python';
ALTER TABLE mcp_plugin_instance ADD COLUMN server_id INTEGER DEFAULT NULL;

-- ③ 创建 mcp_my_tool 表
CREATE TABLE IF NOT EXISTS mcp_my_tool (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT NOT NULL,
    description     TEXT,
    input_schema    TEXT NOT NULL,
    output_schema   TEXT,
    source_type     TEXT NOT NULL DEFAULT 'plugin_instance',
    instance_id     INTEGER DEFAULT NULL,
    server_id       INTEGER NOT NULL,
    is_enabled      INTEGER DEFAULT 1,
    created_at      TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (server_id) REFERENCES mcp_server(id) ON DELETE CASCADE,
    FOREIGN KEY (instance_id) REFERENCES mcp_plugin_instance(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_mcp_my_tool_instance ON mcp_my_tool(instance_id);
CREATE INDEX IF NOT EXISTS idx_mcp_my_tool_server ON mcp_my_tool(server_id);

-- ④ 数据迁移：从 mcp_tool 复制到 mcp_my_tool
INSERT INTO mcp_my_tool (name, description, input_schema, output_schema, 
                         source_type, instance_id, server_id, is_enabled, created_at, updated_at)
SELECT t.name, t.description, t.input_schema, t.output_schema,
       'plugin_instance',
       (SELECT i.id FROM mcp_plugin_instance i 
        JOIN mcp_plugin p ON i.plugin_id = p.id 
        JOIN mcp_server s ON s.source_id = p.plugin_key 
        WHERE s.id = t.server_id AND s.source_type = 'market' LIMIT 1),
       t.server_id, t.is_enabled, t.created_at, t.updated_at
FROM mcp_tool t;

-- ⑤ 数据迁移：回填存量实例的 server_type/server_id
UPDATE mcp_plugin_instance i SET
    server_type = CASE WHEN s.source_id = 'java-host' OR p.launch_type = 'jar' THEN 'java' ELSE 'python' END,
    server_id = s.id
FROM mcp_server s
JOIN mcp_plugin p ON s.source_id = p.plugin_key AND s.source_type = 'market'
WHERE i.plugin_id = p.id;
```

## 8. 后端代码变更

### 新增

| 文件 | 说明 |
|------|------|
| `McpMyTool.java` | 实体，`@TableName("mcp_my_tool")` |
| `McpMyToolMapper.java` | BaseMapper |
| `McpMyToolService.java` | 接口 |
| `McpMyToolServiceImpl.java` | 实现 |

### 修改

| 文件 | 变更 |
|------|------|
| `McpPluginInstance.java` | 新增 serverType, serverId 字段 |
| `McpMarketController.java` | 移除 `server.setInstanceId()`，回填 `instance.setServerId()` |
| `McpPluginInstanceServiceImpl.java` | delete() 通过 server_id 找 server，python 不删 |
| `McpPluginInstanceController.java` | 通过 `instance.getServerId()` 查 server |
| `McpServerServiceImpl.java` | syncTools() 写入 mcp_my_tool，移除 findByInstanceId() |
| `McpToolEngine.java` | 使用 McpMyToolMapper 替代 McpToolMapper |
| `McpServerController.java` | 注入 McpMyToolService |

### REST API 不变

- `/v1/mcp/tool/...` 端点路径不变
- 前端 `McpTool` 类型保持兼容
- 请求/响应格式不变

## 9. 端到端示例：录音转写插件

### 场景

用户安装"录音转写"插件，配置阿里云 ASR 引擎，然后通过 Agent 调用转写功能。

```
① 市场浏览
  GET /mcp/market/plugins
  → toolDefinitions 显示 transcribe_audio 工具的 input_schema
  → 用户/LLM 理解：需要传 audio_path 和 language 参数

② 安装
  点击安装 → McpPluginConfigDialog
  选择引擎 "阿里云 ASR" → 自动显示 aliyun_api_key 字段
  填写密钥 → 确认安装
  POST /mcp/market/{id}/install { config: { engine: "aliyun_asr", aliyun_api_key: "..." } }
  → 后端创建 mcp_plugin_instance（config 加密存储）
  → 创建 mcp_server（pyhost Streamable HTTP /mcp/{instance_id}）
  → 注册实例到 pyhost
  → syncTools() → 写入 mcp_my_tool

③ 再次添加实例
  用户需要另一个阿里云 ASR 实例（不同密钥）
  POST /mcp/market/{id}/instances { config: { engine: "aliyun_asr", aliyun_api_key: "..." } }
  → 新建 instance + server + syncTools
  → 两个实例独立运行，互不干扰

④ Agent 绑定工具
  Agent A 绑定实例 A 的工具
  Agent B 绑定实例 B 的工具
  → 各自使用不同的阿里云 ASR 密钥

⑤ LLM 调用
  用户问："转写这段音频"
  → LlmToolAdapter 将 mcp_my_tool 转为 LLM 格式
  → LLM 返回：{ tool: "transcribe_audio", args: { audio_path: "/path/to/audio.wav" } }
  → McpToolEngine.callTool() → MCP 协议 → pyhost 路由到对应实例
  → 实例的 on_activate(config) 已初始化阿里云 ASR 客户端
  → 执行转写 → 返回结果
```
