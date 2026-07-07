# Agent 工具安全合规方案

## 1. 概述

本文档定义 LiteKnow Agent 平台所有工具调用的安全策略、风险分级、权限模型和审计机制，覆盖 Agent Core Tool 和 MCP/Plugin Tool 两类工具。

设计原则：

- **策略随定义，不随租户**：工具的风险等级、可见性等安全属性是工具的固有特征，由代码或工具定义声明，不支持按租户/按角色覆盖。
- **统一校验，区分来源**：`ToolPolicyEngine` 对所有工具执行相同的校验项，但不关心策略来自代码还是数据库。
- **审计统一，分类在运行时**：所有工具调用记录写入同一张 `mcp_call_log`，来源判断由 `ToolGateway` 运行时解析。
- **最小权限，分层管控**：Core Tool 默认对所有 Agent 可用但受策略约束，MCP Tool 需要显式绑定。

## 2. 工具分类与安全责任边界

| 维度 | Agent Core Tool | MCP / Plugin Tool |
|---|---|---|
| 执行位置 | `api` 进程内 | `mcp-jhost` / `mcp-pyhost` / remote MCP |
| 策略定义位置 | `CoreTool.spec()` 代码硬编码 | `mcp_my_tool` 扩展列（插件声明） |
| 生命周期 | 随 Agent Runtime 发布 | 插件安装/卸载/外部生命周期 |
| Agent 绑定 | 不绑定，默认可用 | 需要 `mcp_agent_binding` |
| 安全责任 | 框架安全（内核代码审计） | 插件安全（沙箱/隔离/市场审核） |

## 3. 统一风险分级模型

所有工具统一使用五级风险模型：

| 风险等级 | 说明 | Core Tool 示例 | MCP Tool 示例 | 默认策略 |
|---|---|---|---|---|
| `read` | 只读、低风险 | `agent.core.memory.read` | 文件列表、知识检索 | 自动执行，记录审计 |
| `write` | 写入平台状态 | `agent.core.memory.write` | 创建笔记、更新配置 | 记录审计，可配置确认 |
| `action` | 触发执行流 | `agent.core.subagent.run` | 发送消息、启动工作流 | 需要权限，高风险场景确认 |
| `external` | 访问外部系统 | 不允许 | 数据库查询、HTTP 请求 | 严格限流，连接器策略 |
| `dangerous` | 可能造成业务损害 | 不允许 | 批量通知、数据删除 | 默认要求二次确认 |

约束：

- **Core Tool 只允许 `read`、`write`、`action`**，禁止 `external` 和 `dangerous`。
- `external` 和 `dangerous` 级别的工具必须是 MCP Plugin Tool，且必须经过 plugin marketplace 审核。

## 4. Core Tool 策略定义

Core Tool 的策略值直接编码在 `CoreTool.spec()` 返回的 `ToolSpec` 中。

```java
// 示例：agent.core.memory.read
public class MemoryReadTool implements CoreTool {
    @Override
    public ToolSpec spec() {
        return new ToolSpec(
            "agent.core.memory.read",     // name
            "core",                        // namespace
            "检索当前用户、租户和 Agent 范围内的长期记忆", // description
            "{...}",                       // inputSchema
            null,                          // outputSchema
            ToolSource.CORE,               // source
            ToolRiskLevel.READ,            // riskLevel — 代码硬编码
            Set.of(),                      // requiredPermissions
            false,                         // requiresConfirmation
            Duration.ofSeconds(10)         // timeout
        );
    }
}
```

策略属性不受租户影响，所有 Agent 看到的都是同一组值。如需全局调整（如安全审计要求所有 `write` 操作必须确认），修改代码重新发布。

### Core Tool 安全属性对照表

| 属性 | 定义方式 | 是否可运行时覆盖 |
|---|---|---|
| `riskLevel` | `ToolSpec` 代码硬编码 | 否 |
| `visibility` | `ToolSpec` 代码硬编码 | 否 |
| `requiresConfirmation` | `ToolSpec` 代码硬编码 | 否 |
| `timeout` | `ToolSpec` 代码硬编码 | 可在 `CoreTool` 实现中声明 |
| `requiredPermissions` | `ToolSpec` 代码硬编码 | 否 |
| `allowed_modes` | `ToolSpec` 代码硬编码 | 否（由 ToolPolicyEngine 判断） |

## 5. MCP Tool 策略定义

MCP Tool 的策略值在 `mcp_my_tool` 表扩展列中声明，由插件开发者在工具定义时设定、市场审核时确认。

### 扩展字段

```sql
ALTER TABLE mcp_my_tool
    ADD COLUMN risk_level           VARCHAR(32) NOT NULL DEFAULT 'read'
        COMMENT '风险等级：read/write/action/external/dangerous；默认read',
    ADD COLUMN requires_confirmation TINYINT NOT NULL DEFAULT 0
        COMMENT '是否需要用户确认；默认0',
    ADD COLUMN visibility           VARCHAR(32) NOT NULL DEFAULT 'public'
        COMMENT '可见性：public/guarded/internal/admin；默认public',
    ADD COLUMN allowed_modes        VARCHAR(255) DEFAULT NULL
        COMMENT '允许运行模式，逗号分隔；NULL表示不限制';
```

### 导入策略

从市场或自注册服务引入 MCP 工具时，安全策略的加载顺序：

1. **插件声明值**：插件开发者设定初始值（`plugin.tool_definitions` 中声明）
2. **市场审核调整**：市场管理员在审核流程中调整
3. **运行时不变**：上线后策略值不随租户变化

## 6. ToolPolicyEngine 统一校验

`ToolPolicyEngine` 是唯一的工具执行前校验入口，对所有工具执行相同的校验项。

### 校验流程图

```text
ToolGateway.callTool()
  |
  v
ToolPolicyEngine.verify(spec, context)
  |
  +-- 1. 工具是否存在且启用
  |     Core Tool: CoreToolRegistry 存在
  |     MCP Tool: mcp_my_tool.is_enabled = 1
  |
  +-- 2. Agent 绑定校验（仅 MCP）
  |     Core Tool: 跳过（默认可用）
  |     MCP Tool: 当前 Agent 是否绑定了该工具所属的 plugin_instance
  |
  +-- 3. visibility 校验
  |     public: 所有 Agent 可用
  |     guarded: 校验当前运行模式是否有权限
  |     internal: 仅 Agent Runtime 内部调用，不暴露给 LLM
  |     admin: 仅管理员调用
  |
  +-- 4. 风险等级确认
  |     read: 自动执行
  |     write: 记录审计
  |     action: 需要权限
  |     external: 严格限流 + 连接器策略
  |     dangerous: 默认二次确认
  |
  +-- 5. 参数 schema 校验
  |     JSON Schema 验证 inputSchema vs arguments
  |
  +-- 6. 限流检查（滑动窗口）
  |     MCP: mcp_server.rate_limit + mcp_my_tool.rate_limit
  |     Core: ToolSpec 无限流，如需限流由实现自行控制
  |
  +-- 7. 运行模式检查
  |     chat / workflow / schedule 模式限制
  |
  +-- 8. 用户确认检查
  |     requires_confirmation = true → 等待用户确认
  |
  v
执行或拒绝
```

### 策略来源统一

```java
// ToolPolicyEngine 读取策略，不关心来源
ToolSpec spec = toolGateway.resolveSpec(toolName, context);

// 校验项
if (spec.riskLevel() == ToolRiskLevel.DANGEROUS && !context.confirmed()) {
    throw new SecurityException("危险操作需要二次确认");
}
```

## 7. 认证与授权

### 调用方身份识别

`ToolInvocationContext` 中包含完整的调用方身份信息：

```java
public record ToolInvocationContext(
    Long tenantId,
    Long userId,
    Long agentId,
    String sessionId,
    String conversationId,
    String traceId,
    Set<String> permissions,
    boolean userConfirmed,
    Map<String, Object> runtimeAttributes
) {}
```

### 调用来源分类

| callerType | 说明 | 校验逻辑 |
|---|---|---|
| `agent` | Agent ReAct 循环 | 校验 Agent 是否绑定工具（MCP）、Tenant 是否匹配 |
| `user` | 用户手动触发 | 校验用户权限 |
| `schedule` | 定时任务触发 | 校验任务创建者的权限快照 |
| `workflow` | 工作流节点调用 | 校验工作流定义的权限 |
| `admin` | 管理后台调用 | 跳过绑定校验，记录审计 |

### 权限检查

当前权限模型以 **Agent 绑定校验**为主（Agent 是否绑定了包含该工具的 plugin_instance），不引入细粒度 RBAC。

- Core Tool 跳过绑定校验（默认可用）
- MCP Tool 通过 `mcp_agent_binding` 验证绑定关系
- `tool_ids` 支持在实例内进一步限制可用工具

未来如需扩展为 RBAC，可以在 ToolPolicyEngine 中增加 `requiredPermissions` 检查（`ToolSpec` 已预留此字段），当前保持实现简洁。

## 8. 租户隔离

所有工具调用必须校验租户边界。

| 隔离维度 | 校验方式 |
|---|---|
| Agent 级 | Agent 只能使用本租户内的工具实例 |
| 数据级 | 工具执行结果必须限定在本租户数据范围内 |
| 策略级 | MCP 插件实例属于特定租户，其他租户不可见 |

实现：

- `ToolInvocationContext.tenantId` 在请求入口统一装配（从请求上下文或 session 中提取）
- `McpToolEngine` 查询 Agent 绑定时隐式限定了租户范围
- Service 层查询数据时以 `tenantId` 作为过滤条件

## 9. 调用审计

所有工具调用统一写入 `mcp_call_log` 表（表名保留历史兼容，语义为 Tool Call Log）。

### 日志字段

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

### 写入规则

| 工具类型 | `tool_name` | 来源判断方式 |
|---|---|---|
| Core Tool | `agent.core.xxx` | `CoreToolRegistry` 存在 |
| MCP Tool | 实际 MCP 工具名 | `mcp_my_tool` 存在 |

日志写入在 `ToolPolicyEngine` 校验通过后、工具执行后进行。无论成功失败均记录：

- 成功：`result_status = 'success'`，写入 `result_summary`
- 失败：`result_status = 'error'`，写入 `error_code` + `error_message`

## 10. 人工确认流程

### 触发条件

`requires_confirmation = true` 时，工具不会直接执行，而是返回确认请求给前端。

### 流程

```text
LLM → tool_call → ToolPolicyEngine → requires_confirmation = true
  → 返回 pending 状态 + 确认令牌（confirmation_token）
  → 前端展示确认对话框（工具名、参数、风险等级）
  → 用户确认 → 携带 confirmation_token 重新请求
  → ToolPolicyEngine 验证 token → 执行
```

### 确认策略表

| 风险等级 | 默认是否需要确认 | 说明 |
|---|---|---|
| `read` | 否 | 自动执行 |
| `write` | 否（可配置为是） | 记录审计即可 |
| `action` | 是 | 触发执行流前需要确认 |
| `external` | 是 | 访问外部系统需要确认 |
| `dangerous` | 是（二次确认） | 需要用户明确输入确认理由 |

### Token 安全约束

- `confirmation_token` 一次性有效，有效期 5 分钟
- Token 绑定具体的 `tool_name`、`arguments_hash`、`tenant_id`、`user_id`
- 参数变化导致 token 无效，需要重新确认

## 11. 限流控制

### 现有实现

`McpToolEngine` 已有 Server 级滑动窗口限流（`rateLimitBuckets`），配置在 `mcp_server.rate_limit`。

```java
// McpToolEngine 现有逻辑
private synchronized void checkRateLimit(McpServer server) {
    // 滑动窗口，每秒粒度
    Integer rateLimit = server.getRateLimit();
    // ...
}
```

### MCP Tool 扩展

除 Server 级限流外，增加工具级限流作为 `mcp_my_tool` 扩展字段：

```sql
ALTER TABLE mcp_my_tool
    ADD COLUMN rate_limit INT DEFAULT NULL
        COMMENT '工具级每秒限流；NULL表示继承 Server 限流';
```

### Core Tool 限流

Core Tool 默认不限流，由 `ToolSpec.timeout` 控制超时。如需限流（如 `subagent.run` 并发控制），由具体 `CoreTool` 实现自行管理，ToolPolicyEngine 不限制。

### 分层次限流

```text
ToolPolicyEngine
  +-- Core Tool: 不限流（实现自行控制）
  +-- MCP Tool:
        +-- mcp_my_tool.rate_limit（工具级）
        +-- mcp_server.rate_limit（Server 级兜底）
```

## 12. 数据脱敏与输出过滤

复用现有 `McpDataFilter`，对所有 MCP 工具返回结果做三级过滤。

| DataLevel | 行为 | 适用场景 |
|---|---|---|
| `PUBLIC` | 完整返回 | 知识检索、文件列表 |
| `AGGREGATED` | 仅返回统计，屏蔽明细 | 业务数据查询 |
| `SENSITIVE` | 仅返回提示信息 | 包含身份信息、凭证的查询 |

过滤器通过模式匹配识别敏感字段（密码、令牌、证件号等），支持自定义模式扩展。

Core Tool 的输出由各实现自行控制，不经过 `McpDataFilter`（因其直接访问内核上下文，数据本身受业务 service 层控制）。

## 13. 运行模式管控

工具按运行模式限制可用性，避免在非预期场景下被调用。

| 运行模式 | 说明 | 典型场景 |
|---|---|---|
| `chat` | 用户实时对话 | ReAct 循环 |
| `workflow` | 工作流自动执行 | 后台编排 |
| `schedule` | 定时任务执行 | 后台任务 |

控制方式：

- Core Tool 的 `allowed_modes` 在 `ToolSpec` 中硬编码（如 `agent.core.schedule.create` 只允许 `workflow` 和 `schedule`，不允许 `chat`）
- MCP Tool 的 `allowed_modes` 通过 `mcp_my_tool.allowed_modes` 扩展列控制

## 14. 全线校验清单

汇总所有安全维度的校验，按阶段排列：

| 阶段 | 校验项 | Core Tool | MCP Tool |
|---|---|---|---|
| 路由前 | 工具是否存在 | CoreToolRegistry 查找 | `mcp_my_tool` 查询 |
| 路由前 | 工具是否启用 | 代码注册即启用 | `mcp_my_tool.is_enabled` |
| 路由前 | Agent 绑定校验 | 跳过（默认可用） | `mcp_agent_binding` 校验 |
| 执行前 | Tenant 匹配 | `context.tenantId` 验证 | `context.tenantId` 验证 |
| 执行前 | Visibility 级别 | `ToolSpec.visibility` | `mcp_my_tool.visibility` |
| 执行前 | 风险确认 | `ToolSpec.riskLevel` + 确认 | `mcp_my_tool.risk_level` + 确认 |
| 执行前 | 参数 Schema | `ToolSpec.inputSchema` 校验 | `mcp_my_tool.inputSchema` 校验 |
| 执行前 | 限流 | 不限流（实现自控） | `rate_limit` + Server 级限流 |
| 执行前 | 运行模式 | `ToolSpec.allowedModes` | `mcp_my_tool.allowed_modes` |
| 执行后 | 输出过滤 | 不经过（业务层控制） | `McpDataFilter` 三级过滤 |
| 执行后 | 审计日志 | `mcp_call_log` 写入 | `mcp_call_log` 写入 |

## 15. 安全风险场景与应对

| 场景 | 风险 | 应对措施 |
|---|---|---|
| LLM 诱导调用高权限工具 | prompt injection | 风险分级 + 人工确认阻断；internal 工具不暴露给 LLM |
| Agent 越权访问其他租户数据 | 数据泄露 | `ToolInvocationContext.tenantId` 全程透传，Service 层租户过滤 |
| 恶意插件窃取数据 | 数据泄露 | MCP Server 沙箱隔离 + `McpDataFilter` 脱敏 |
| 工具调用频率过高 | DoS / 资源耗尽 | Server 级滑动窗口限流 + 工具级限流 |
| 定时任务长期无人管理 | 资源泄漏 | 定时任务必须设置过期时间或最大执行次数 |
| LLM 错误理解工具参数 | 非预期操作 | JSON Schema 校验 + 必填参数检查 + 枚举值约束 |
