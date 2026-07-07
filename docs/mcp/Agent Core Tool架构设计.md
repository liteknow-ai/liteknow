# Agent Core Tool 架构设计

## 1. 背景

当前 LiteKnow 的工具体系强调“所有工具通过 MCP”。这个原则对第三方工具、企业系统连接器、插件市场和跨进程扩展是正确的，但用于 Agent 内核级工具时会出现明显问题：

- 内核工具也要经过 `api -> McpSyncClient -> mcp-jhost -> plugin -> InternalToolController -> api`，调用链过长。
- 内核能力需要跟随 Agent Runtime 强一致发布，却被迫走插件安装、同步、启停路径。
- Agent 核心能力依赖 mcp-jhost 可用性，增加启动顺序、故障域和排障成本。
- 内核工具通常需要访问内存、会话、权限、编排状态等运行时上下文，跨进程传输会造成上下文损失或重复查库。
- 插件市场是扩展机制，不应承载 Agent 内核能力的生命周期。

行业实践上，MCP 适合做“外部能力标准化协议”。Agent Runtime 内部的核心工具更适合走 in-process tool registry / tool bus，由应用侧执行，再统一暴露给模型。Spring AI 官方也明确：模型只请求工具调用，应用负责执行工具；MCP 官方定义的是 Host/Client/Server 之间的标准化外部集成协议，不要求应用内部所有函数都必须跨 MCP Server。

## 2. 设计结论

LiteKnow 应从“所有工具必须经过 MCP Server”调整为：

> 所有可被 LLM 使用的能力必须进入统一 Tool Contract、统一权限、统一审计和统一观测；外部扩展工具通过 MCP Server，Agent Core Tool 通过内核内置 Tool Bus 直接执行。

也就是说：

- **统一的是 ToolSpec 和治理模型，不是统一走 MCP transport。**
- MCP 仍然是外部工具和插件工具的标准协议。
- Agent Core Tool 是 Agent Runtime 的一部分，不走插件安装，不依赖 mcp-jhost。
- 对 LLM 来说，Core Tool 和 MCP Tool 都是同一种 tool definition。
- 对执行层来说，Core Tool 是本进程直接调用，MCP Tool 是远程/插件调用。

## 3. 分层模型

### 3.1 Tool 治理分类

不建议把工具实现切成很多层。LiteKnow 只需要按生命周期、信任边界和执行路径分成两类：

| 类型 | 例子 | 执行位置 | 生命周期 | 治理重点 |
| --- | --- | --- | --- | --- |
| Agent Core Tool | 记忆读写、会话检索、知识注入、子 Agent 调用、计划状态、受控任务调度入口 | `api` 进程内 | 随 Agent Runtime 发布 | 内核上下文、低延迟、高可用 |
| MCP / Plugin Tool | OCR、ASR、联网搜索、文档生成、数据库、文件系统、HTTP 请求、通知发送、自定义插件、第三方 MCP Server | `mcp-jhost` / `mcp-pyhost` / remote MCP | 插件安装卸载或外部生命周期 | 隔离、安装治理、远程协议兼容 |

### 3.2 运行时职责

```text
LLM
  |
  | tool_calls
  v
ReActLoopExecutor / Agent Runtime
  |
  v
Tool Gateway
  |
  +-- Tool Catalog
  |     +-- CoreToolRegistry
  |     +-- McpToolRegistry
  |
  +-- Tool Policy Engine
  |     +-- auth
  |     +-- tenant boundary
  |     +-- risk level
  |     +-- confirmation
  |     +-- rate limit
  |
  +-- Tool Executor
        +-- CoreToolExecutor       in-process
        +-- McpToolExecutor        McpSyncClient -> mcp-jhost / pyhost / remote MCP
```

## 4. 核心原则

### 4.1 Tool Contract 统一

所有工具，无论来源，都必须转换为统一的 `ToolSpec`：

```java
public record ToolSpec(
        String name,
        String namespace,
        String description,
        String inputSchema,
        String outputSchema,
        ToolSource source,
        ToolRiskLevel riskLevel,
        Set<String> requiredPermissions,
        boolean requiresConfirmation,
        Duration timeout
) {}
```

`ToolSource`：

```java
public enum ToolSource {
    CORE,
    MCP_PLUGIN,
    REMOTE_MCP
}
```

LLM 看到的是统一工具定义；执行层根据 `source` 路由。

### 4.2 Transport 不等于治理边界

治理边界应落在 `Tool Gateway`，而不是落在 MCP transport。

MCP 解决的是跨进程、跨产品、跨语言的标准化连接，不应被误用为所有内部函数的强制通信路径。内部核心工具走本地调用，并不降低安全性，前提是它们必须经过同一套：

- 参数 schema 校验。
- 权限校验。
- 租户隔离。
- 风险确认。
- 调用审计。
- 输出脱敏。
- 观测埋点。

### 4.3 Core Tool 不走插件安装

Agent Core Tool 必须随 `api` 启动自动注册，并且对所有 Agent 默认存在：

- 不需要 plugin marketplace 记录。
- 不需要上传 JAR。
- 不需要 mcp-jhost 同步。
- 不允许用户卸载。
- 不需要在 Agent 工具配置中手动绑定。
- 所有 Agent 都拥有 `agent.core.*` 能力入口。
- 可以通过配置或策略禁用具体 tool。
- 仍然必须经过权限、租户、风险和运行模式策略校验。

## 5. Agent Core Tool 范围

Agent Core Tool 必须严格限制在“Agent Runtime 内核能力”，不能把业务插件伪装成 core。

具体工具清单、参数边界、开放级别和兼容旧名见 [Agent Core Tool清单设计](Agent%20Core%20Tool清单设计.md)。

### 5.1 不应进入 Core Tool 的能力

| 能力 | 原因 | 应归属 |
| --- | --- | --- |
| 数据库查询/写入 | 业务系统访问，应配置连接器和权限 | MCP / Plugin Tool |
| 文件系统读写 | 资源边界和路径策略复杂 | MCP / Plugin Tool |
| OCR/ASR | 依赖模型和 Python/GPU 环境 | MCP / Plugin Tool |
| 联网搜索 | 外部服务依赖和 API Key 管理 | MCP / Plugin Tool |
| 任意 HTTP 请求 | SSRF 和外部系统风险高 | MCP / Plugin Tool |
| 通知发送 | 外部动作，需要独立审计和确认 | MCP / Plugin Tool 或 schedule-task 目标 |

## 6. 命名规范

Core Tool 使用 `agent.core.` 命名空间，不使用 `system.core`。

推荐：

```text
agent.core.memory.read
agent.core.memory.write
agent.core.session.search
agent.core.knowledge.retrieve
agent.core.plan.create
agent.core.subagent.run
agent.core.schedule.stop
```

保留命名：

```text
system.core
```

`system.core` 只表示 Agent 内核模块或运行时域，不作为插件 ID、插件 Key 或工具 namespace。

`agent.core.schedule.create` 属于内核内部入口，不进入普通 Agent/LLM 可调用工具列表；普通用户侧只暴露查询和停止等受控能力。

插件命名继续使用业务域：

```text
schedule-task
web-search
audio-transcription
ocr-recognition
notification
```

## 7. 核心接口设计

### 7.1 CoreTool

```java
public interface CoreTool {

    ToolSpec spec();

    ToolResult invoke(ToolInvocation invocation);
}
```

### 7.2 ToolInvocation

```java
public record ToolInvocation(
        String toolName,
        String argumentsJson,
        ToolInvocationContext context
) {}
```

### 7.3 ToolInvocationContext

```java
public record ToolInvocationContext(
        Long tenantId,
        Long userId,
        Long agentId,
        String sessionId,
        String conversationId,
        String traceId,
        Set<String> permissions,
        Map<String, Object> runtimeAttributes
) {}
```

### 7.4 ToolResult

```java
public record ToolResult(
        boolean success,
        String content,
        String structuredJson,
        String errorCode,
        String errorMessage,
        Map<String, Object> metadata
) {}
```

## 8. Tool Gateway

`ToolGateway` 是 Agent Runtime 唯一的工具执行入口。

```java
public interface ToolGateway {

    List<ToolSpec> listTools(ToolQuery query, ToolInvocationContext context);

    ToolResult callTool(String toolName, String argumentsJson, ToolInvocationContext context);
}
```

执行流程：

```text
1. ToolGateway 根据 agentId/userId/tenantId 获取可用工具。
2. ToolPolicyEngine 过滤不可用工具。
3. ReActLoopExecutor 将 ToolSpec 转为 Spring AI ToolCallback。
4. LLM 返回 tool_call。
5. ToolGateway 校验 toolName、schema、权限、风险确认。
6. ToolRouter 根据 ToolSource 路由到对应 executor。
7. Executor 返回 ToolResult。
8. ToolAuditLogger 记录调用。
9. ToolResult 被转换为 ToolResponseMessage 回填给 LLM。
```

## 9. Core Tool Registry

Core Tool 通过 Spring Bean 自动注册。

```java
@Component
public class CoreToolRegistry {

    private final Map<String, CoreTool> tools;

    public CoreToolRegistry(List<CoreTool> coreTools) {
        this.tools = coreTools.stream()
                .collect(Collectors.toUnmodifiableMap(t -> t.spec().name(), Function.identity()));
    }

    public List<ToolSpec> list() {
        return tools.values().stream().map(CoreTool::spec).toList();
    }

    public CoreTool get(String name) {
        return Optional.ofNullable(tools.get(name))
                .orElseThrow(() -> BusinessException.notFound("coreTool", name));
    }
}
```

Core Tool 不通过 `mcp_plugin_instance` 安装，不进入插件启停生命周期，也不进入 Agent 工具绑定流程。前端展示和权限策略应从 `CoreToolRegistry` 读取（策略值由代码中 `ToolSpec` 定义），不把 Core Tool 复制成 MCP 工具数据。

## 10. 数据模型调整

数据库设计应尊重现有 MCP 插件模型，不再新增一套与 `mcp_my_tool`、`mcp_agent_binding` 平行竞争的通用工具绑定表。

核心结论：

- `agent.core.*` 不写入 `mcp_plugin`、`mcp_plugin_instance`、`mcp_my_tool`、`mcp_agent_binding`。
- `agent.core.*` 不安装、不生成实例、不绑定 Agent，所有 Agent 默认拥有 Core Tool 入口。
- MCP 插件、插件实例、MCP 工具和 Agent 绑定继续使用现有 MCP 表。
- Core Tool 策略由代码中 `ToolSpec` 定义（风险等级、可见性等为工具固有属性），所有 Agent 默认拥有能力入口；工具调用审计统一复用 `mcp_call_log`。

### 10.1 现有 MCP 表职责

| 表 | 职责 | 是否保存 Core Tool |
| --- | --- | --- |
| `mcp_plugin` | MCP 插件市场目录，保存插件元数据、版本、配置 schema、市场展示用 `tool_definitions` | 否 |
| `mcp_plugin_instance` | MCP 插件安装实例，一个插件可以安装多次，每个实例有独立配置和 `server_id` | 否 |
| `mcp_my_tool` | 可调用的 MCP 工具实例，来自插件实例或自注册 MCP 服务，保存 LLM 调用所需 schema | 否 |
| `mcp_agent_binding` | Agent 与 MCP 插件实例的绑定关系，`tool_ids` 可限制实例内具体工具 | 否 |
| `mcp_call_log` | 统一工具调用日志，历史名称保留；覆盖 Core、MCP 调用 | 不保存工具定义，只保存调用记录 |

这组表只表达 MCP / Plugin Tool 生命周期：

```text
mcp_plugin
  -> mcp_plugin_instance
  -> mcp_my_tool
  -> mcp_agent_binding
```

`mcp_my_tool` 替代旧 `mcp_tool`，后续文档和实现不应再新增或依赖 `mcp_tool`。

### 10.2 Core Tool 不建安装表和绑定表

Core Tool 的来源是代码中的 `CoreToolRegistry`：

```text
CoreTool Spring Bean
  -> CoreToolRegistry
  -> ToolGateway
```

因此不需要：

- 不需要 `agent_core_tool` 安装表。
- 不需要 `agent_core_tool_instance` 实例表。
- 不需要 `agent_core_tool_binding` 绑定表。
- 不需要往 `mcp_my_tool` 写 `agent.core.*`。
- 不需要往 `mcp_agent_binding` 写 `agent.core.*`。

ToolGateway 组装某个 Agent 的可用工具时：

```text
Core tools:
  CoreToolRegistry.list()
  -> ToolPolicyEngine 过滤 visibility、enabled、allowed_modes、permission

MCP tools:
  mcp_agent_binding
  -> mcp_plugin_instance
  -> mcp_my_tool
  -> ToolPolicyEngine 校验实例状态、tool_ids、权限、限流
```

### 10.3 `mcp_call_log`

不新增 `agent_tool_call_log`，也不为了 Core Tool 新增日志字段。统一工具调用审计复用现有 `mcp_call_log`。

`mcp_call_log` 的表名保留历史兼容，但语义调整为”Tool Call Log”：覆盖 Core Tool 和 MCP / Plugin Tool。日志表只记录调用事实，不承担工具分类和来源建模。

现有表应保留以下关键字段：

```sql
CREATE TABLE mcp_call_log (
    id               BIGINT PRIMARY KEY,
    tenant_id        BIGINT,
    user_id          BIGINT,
    agent_id         BIGINT,
    session_id       VARCHAR(128),
    trace_id         VARCHAR(128),
    tool_name        VARCHAR(128) NOT NULL,
    arguments_hash   VARCHAR(128),
    arguments_json   TEXT,
    result_status    VARCHAR(32),
    result_summary   TEXT,
    error_code       VARCHAR(64),
    error_message    TEXT,
    duration_ms      BIGINT,
    created_at       DATETIME DEFAULT CURRENT_TIMESTAMP,
    KEY idx_agent_time (agent_id, created_at),
    KEY idx_tool_time (tool_name, created_at),
    KEY idx_trace_id (trace_id)
);
```

日志写入规则：

- 调用 `agent.core.*`：`tool_name` 直接写 `agent.core.xxx`。
- 调用 `mcp_my_tool`：`tool_name` 仍写实际 MCP 工具名。
- 链路排障继续使用已有 `trace_id`、错误码和错误信息。
- 如需要判断工具来源，由 `ToolGateway` 根据 `tool_name` 在 `CoreToolRegistry`、`mcp_my_tool` 中解析，不在日志表中冗余保存。

### 10.4 可用工具视图

不建议落一张物理 `tool_catalog` 表来复制所有工具。运行时由 `ToolGateway` 动态合并：

| 来源 | 查询方式 |
| --- | --- |
| Core Tool | `CoreToolRegistry`（策略由代码中 `ToolSpec` 定义） |
| MCP / Plugin Tool | `mcp_agent_binding` + `mcp_plugin_instance` + `mcp_my_tool` |

如前端需要统一展示，可以做后端只读接口或数据库视图，例如 `v_agent_available_tool`，但不要把 Core Tool 同步成 `mcp_my_tool` 数据。

## 11. 与 MCP 的关系

### 11.1 内部调用

Agent Runtime 内部调用路径：

```text
ReActLoopExecutor
  -> ToolGateway
  -> CoreToolExecutor
  -> Core service
```

特点：

- 无 MCP transport。
- 无插件安装。
- 无 Agent 工具绑定。
- 保留统一 ToolSpec、policy、audit。
- 适合内存、知识注入、会话、计划、子 Agent 等低延迟内核能力。

### 11.2 外部调用

插件和第三方工具路径：

```text
ReActLoopExecutor
  -> ToolGateway
  -> McpToolExecutor
  -> McpSyncClient
  -> mcp-jhost / remote MCP
```

特点：

- 保持 MCP 标准化和跨语言扩展能力。
- 适合业务系统、插件市场、远程工具。

## 12. 风险分级

| 风险等级 | 说明 | 示例 | 策略 |
| --- | --- | --- | --- |
| `read` | 只读、低风险 | agent.core.memory.read、agent.core.session.search | 自动执行 |
| `write` | 写入平台状态 | agent.core.memory.write、agent.core.plan.update | 记录审计，可配置确认 |
| `action` | 触发工作流、子 Agent、停止任务 | agent.core.subagent.run、agent.core.schedule.stop | 需要权限，部分场景确认 |
| `external` | 访问外部系统 | db_query、http_request | MCP 插件策略，严格限流 |
| `dangerous` | 可能造成业务损害 | db_execute、批量通知 | 默认要求二次确认 |

Core Tool 原则上只允许 `read`、`write`、`action`，不允许 `external` 和 `dangerous`。

## 13. Tool Policy Engine

`ToolPolicyEngine` 在所有工具执行前运行。

校验项：

- 工具是否存在且启用。
- 非 Core 工具校验当前 Agent 是否绑定该工具；`agent.core.*` 跳过绑定校验。
- 当前用户是否有调用权限。
- 租户是否匹配。
- 参数是否符合 schema。
- 是否超过限流。
- 是否需要用户确认。
- 是否允许在当前运行模式执行，例如自动任务、子 Agent、后台执行。

Core Tool 的策略值直接定义在 `ToolSpec` 代码中（见 §4.1 的 `ToolSpec` record），不同工具类型的策略来源：

- **Core Tool**：`riskLevel`、`visibility` 等字段在 `CoreTool.spec()` 中硬编码，属于工具固有属性，所有 Agent 一致
- **MCP Tool**：对应字段从 `mcp_my_tool` 扩展列读取，由插件开发者在工具定义中声明

`ToolPolicyEngine` 统一读取 `ToolSpec` 的字段执行校验，不关心策略来自代码还是数据库。

## 14. ReActLoopExecutor 改造建议

当前 ReAct 直接从 `McpToolRegistry` 获取工具。建议调整为：

```java
List<ToolSpec> specs = toolGateway.listTools(query, context);
List<ToolCallback> callbacks = toolCallbackFactory.fromSpecs(specs);
```

执行工具时：

```java
String result = toolGateway.callTool(toolName, argumentsJson, context).content();
```

`ToolCallbackFactory` 只负责把统一 `ToolSpec` 适配给 Spring AI：

```java
public ToolCallback toCallback(ToolSpec spec) {
    return FunctionToolCallback.builder(spec.name(), (String args) -> {
        ToolResult result = toolGateway.callTool(spec.name(), args, contextProvider.current());
        return result.content();
    })
    .description(spec.description())
    .inputSchema(spec.inputSchema())
    .build();
}
```

这样 ReAct 不需要知道工具来自 Core、MCP 还是 Plugin。

## 15. 迁移路径

### 阶段 1：建立统一 Tool Gateway

- 新增 `ToolSpec`、`ToolGateway`、`ToolRouter`、`ToolPolicyEngine`。
- 将现有 `McpToolRegistry` 包装为 `McpToolProvider`。
- ReActLoopExecutor 改为依赖 `ToolGateway` 获取工具。
- 不改变现有 MCP 插件行为。

### 阶段 2：抽离 Core Tool

将以下工具从 MCP 插件路径迁移到 Core Tool：

- `memory_read`
- `memory_write`
- `session_search`
- `kb_search` 或 Agent 绑定知识检索入口
- `subagent_run`
- 内部计划/上下文工具

统一使用 `agent.core.*` 命名空间，无旧名兼容需求。

### 阶段 3：建立策略和审计

- 保留现有 `mcp_plugin`、`mcp_plugin_instance`、`mcp_my_tool`、`mcp_agent_binding`。
- 扩展 `mcp_call_log`，统一记录 Core、MCP 工具调用审计。
- 前端工具页面按来源展示：Core Tool 展示默认能力和代码定义策略；MCP Tool 仍按 `mcp_my_tool` 与 `mcp_agent_binding` 展示安装和绑定状态。

## 16. 反模式

以下做法不建议：

1. 把 Agent 内核能力做成普通插件安装。
2. 为了“统一 MCP”强制核心工具跨进程走 mcp-jhost。
3. 让 Core Tool 直接绕过权限和审计。
4. 在 ReActLoopExecutor 中写大量特殊工具分支。
5. 把 `system.core` 当成 pluginId 或 tool namespace。
6. 让业务工具进入 Agent Core 命名空间。

## 17. 推荐决策

建议采纳“三层工具执行架构”：

```text
Unified Tool Contract
  |
  +-- Agent Core Tool       in-process, no plugin install
  +-- MCP Plugin/Remote     MCP transport, plugin lifecycle
```

这比“所有工具都走 MCP Server”更符合企业级架构实践：

- 内核能力低延迟、高可用、强上下文。
- 外部能力标准化、可扩展、可插拔。
- 治理能力统一，不牺牲安全和审计。
- ReAct 和 LLM tool calling 保持统一接口。
- 后续可以平滑兼容 MCP 生态，而不被 MCP transport 绑架内部架构。

## 18. 参考依据

- MCP 官方规范：MCP 是 Host、Client、Server 之间的开放协议，用于把外部数据源和工具标准化接入 LLM 应用；协议使用 JSON-RPC，并包含 tools、resources、prompts 等 server capabilities。
- Spring AI Tool Calling：模型只请求工具调用和参数，应用负责执行工具并返回结果；这是关键安全边界。
- OpenAI Function Calling：工具调用是应用和模型之间的多步对话，应用收到 tool call 后执行代码，再把 tool output 回填给模型。
- Spring AI 2.0 Tool Calling 设计方向：工具调用循环被提升为可组合的应用层机制，便于观测、拦截和组合，而不是隐藏在某个 transport 内。
