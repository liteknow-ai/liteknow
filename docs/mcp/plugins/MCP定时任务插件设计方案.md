# CoreTool 定时任务设计方案

## 1. 命名说明

定时任务是 Agent 内核级能力，作为 `CoreTool` 注册在 API 侧，不走 MCP 插件链路。

`CoreTool` 是 LiteKnow 内置工具，直接注册在 `CoreToolRegistry` 中，由 `ToolGateway` 路由执行。定时任务涉及的 Agent 规划（Plan）和调度（Schedule）已经是 API 侧的业务服务（`AgentPlanService`、`AgentScheduleService`），作为 CoreTool 可以直接调用这些服务，无需经过 MCP 插件栈。

CoreTool 命名如下：

| 字段 | 值 |
| --- | --- |
| toolId | `schedule_task` |
| name | 定时任务工具 |
| module | `api` 模块 |
| category | `core` |
| implementation | `CoreTool` + API 持久化调度服务 |

## 2. 背景

定时任务是企业 Agent 场景的基础能力。常见需求包括：

- 每天 9 点生成并推送经营日报、运维巡检报告。
- 每 5 分钟检查接口健康状态，异常时通知值班人员。
- 每周同步外部系统数据到知识库或业务库。
- 在指定时间提醒负责人处理审批、合同、工单。
- 按计划触发 Agent 工作流，例如检索知识库、调用数据库、发送通知。

LiteKnow 现有 MCP 工具侧重即时调用。如果没有统一的定时任务插件，Agent 只能回答“你可以设置 cron”，不能真正承接企业里的周期性自动化。

## 3. 设计目标

`schedule-task` CoreTool 提供一组工具，让 Agent 可以在授权范围内创建、查询、暂停、恢复、删除和立即触发定时任务。

核心目标：

- 持久化：任务配置和执行历史落库，服务重启后不丢失。
- 租户隔离：任务按 tenant、agent、owner 隔离。
- 可审计：记录创建人、变更人、触发来源、执行输入输出摘要。
- 可控执行：任务只能触发白名单目标，不允许执行任意系统命令。
- 企业可运维：支持失败重试、超时、并发策略、误触发策略和执行历史查询。
- CoreTool 化：所有管理能力实现为 CoreTool，通过 `CoreToolRegistry` 注册，不走 MCP 插件链路。

## 4. 总体架构

```text
LLM
  |
  | CoreTool call: schedule_create / schedule_list / schedule_pause ...
  v
ToolGateway
  |
  v
CoreToolRegistry -> ScheduleCoreTool
  |
  +-- AgentPlanService    (创建/更新 Plan)
  +-- AgentScheduleService (创建/更新 Schedule)
  +-- XxlJobAdminClient   (XXL-Job 调度执行)
  |
  v
数据库: agent_plan / agent_schedule / agent_schedule_log
```

调度器使用 XXL-Job 作为分布式调度引擎，CoreTool 只负责管理任务元数据（CRUD），实际触发执行由 XXL-Job 负责。

CoreTool 直接调用 API 侧的业务 Service，不走 MCP 插件栈，减少链路延迟和故障点。

## 5. 执行目标模型

定时任务不直接执行 shell、SQL 或任意 HTTP。任务只允许触发受控目标。

| targetType | 说明 | 典型场景 |
| --- | --- | --- |
| `agent_run` | 调用指定 Agent，传入固定输入和上下文 | 每日报告、知识库巡检 |
| `mcp_tool` | 调用指定 MCP 工具，传入固定参数 | 定时搜索、读取状态、发送通知 |
| `notification` | 发送固定通知内容 | 提醒、告警、日报推送 |

实际执行由 XXL-Job 触发，CoreTool 只负责管理任务元数据。

## 6. 工具清单

### 6.1 `schedule_create`

创建定时任务。

适用语义：

- “每天早上 9 点给我发销售日报”
- “每 10 分钟检查一次服务健康”
- “下周一 10 点提醒我跟进合同”

输入：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | string | 是 | 任务名称 |
| `description` | string | 否 | 任务说明 |
| `schedule_type` | string | 是 | `cron` / `fixed_rate` / `fixed_delay` / `once` |
| `cron` | string | 否 | Cron 表达式，`schedule_type=cron` 时必填 |
| `interval_seconds` | integer | 否 | 间隔秒数，`fixed_rate` 或 `fixed_delay` 时必填 |
| `run_at` | string | 否 | ISO-8601 时间，`once` 时必填 |
| `timezone` | string | 否 | 时区，默认 `Asia/Shanghai` |
| `target_type` | string | 是 | `agent_run` / `mcp_tool` / `workflow_run` / `notification` |
| `target_ref` | string | 是 | 目标 ID，例如 agentId、toolName、workflowId |
| `target_input` | object | 是 | 执行输入，必须是 JSON object |
| `enabled` | boolean | 否 | 创建后是否启用，默认 `true` |
| `misfire_policy` | string | 否 | `skip` / `run_once` / `run_all`，默认 `skip` |
| `concurrency_policy` | string | 否 | `forbid` / `replace` / `parallel`，默认 `forbid` |
| `timeout_seconds` | integer | 否 | 单次执行超时，默认 300，最大 3600 |
| `max_retry` | integer | 否 | 失败重试次数，默认 0，最大 5 |
| `retry_interval_seconds` | integer | 否 | 重试间隔，默认 60 |

工具定义：

```json
{
  "name": "schedule_create",
  "description": "创建企业定时任务，可按 cron、固定间隔或指定时间触发 Agent、MCP 工具、工作流或通知。适用于定时报表、巡检、提醒、数据同步和告警。",
  "inputSchema": {
    "type": "object",
    "properties": {
      "name": {"type": "string", "description": "任务名称"},
      "description": {"type": "string", "description": "任务说明"},
      "schedule_type": {"type": "string", "enum": ["cron", "fixed_rate", "fixed_delay", "once"]},
      "cron": {"type": "string", "description": "Cron 表达式"},
      "interval_seconds": {"type": "integer", "description": "固定间隔秒数"},
      "run_at": {"type": "string", "description": "一次性执行时间，ISO-8601"},
      "timezone": {"type": "string", "description": "时区，默认 Asia/Shanghai"},
      "target_type": {"type": "string", "enum": ["agent_run", "mcp_tool", "workflow_run", "notification"]},
      "target_ref": {"type": "string", "description": "目标引用 ID 或工具名"},
      "target_input": {"type": "object", "description": "目标执行输入"},
      "enabled": {"type": "boolean", "default": true},
      "misfire_policy": {"type": "string", "enum": ["skip", "run_once", "run_all"], "default": "skip"},
      "concurrency_policy": {"type": "string", "enum": ["forbid", "replace", "parallel"], "default": "forbid"},
      "timeout_seconds": {"type": "integer", "default": 300, "maximum": 3600},
      "max_retry": {"type": "integer", "default": 0, "maximum": 5},
      "retry_interval_seconds": {"type": "integer", "default": 60}
    },
    "required": ["name", "schedule_type", "target_type", "target_ref", "target_input"]
  }
}
```

返回：

```json
{
  "task_id": "sched_1898123456789017600",
  "name": "每日销售日报",
  "status": "enabled",
  "next_fire_time": "2026-06-19T09:00:00+08:00",
  "timezone": "Asia/Shanghai"
}
```

### 6.2 `schedule_update`

更新定时任务。只允许修改任务名称、触发规则、启停状态、目标输入和执行策略，不允许跨租户修改。

必填参数：

- `task_id`：任务 ID。

可选参数：

- `name`
- `description`
- `schedule_type`
- `cron`
- `interval_seconds`
- `run_at`
- `timezone`
- `target_input`
- `enabled`
- `misfire_policy`
- `concurrency_policy`
- `timeout_seconds`
- `max_retry`

### 6.3 `schedule_list`

查询当前用户或当前 Agent 可见的定时任务。

输入：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `status` | string | 否 | `enabled` / `paused` / `disabled` / `deleted` |
| `target_type` | string | 否 | 按目标类型筛选 |
| `keyword` | string | 否 | 按名称或说明搜索 |
| `limit` | integer | 否 | 默认 20，最大 100 |
| `offset` | integer | 否 | 默认 0 |

### 6.4 `schedule_get`

查询单个任务详情。

输入：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `task_id` | string | 是 | 任务 ID |

返回任务配置、下一次触发时间、最近执行记录摘要。

### 6.5 `schedule_pause`

暂停任务。暂停后不再触发，但保留配置和历史。

输入：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `task_id` | string | 是 | 任务 ID |
| `reason` | string | 否 | 暂停原因 |

### 6.6 `schedule_resume`

恢复已暂停任务，并重新计算下一次触发时间。

输入：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `task_id` | string | 是 | 任务 ID |

### 6.7 `schedule_delete`

软删除任务。默认不删除历史记录。

输入：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `task_id` | string | 是 | 任务 ID |
| `reason` | string | 否 | 删除原因 |

高风险规则：

- 删除别人创建的任务需要管理员权限。
- 删除带有写入、通知、外部调用目标的任务需要二次确认。

### 6.8 `schedule_run_now`

立即触发一次任务，不影响原调度计划。

输入：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `task_id` | string | 是 | 任务 ID |
| `override_input` | object | 否 | 本次执行临时输入，不写回任务配置 |
| `reason` | string | 否 | 手动触发原因 |

返回：

```json
{
  "run_id": "run_1898123456789017601",
  "task_id": "sched_1898123456789017600",
  "status": "running",
  "started_at": "2026-06-18T14:31:00+08:00"
}
```

### 6.9 `schedule_history`

查询任务执行历史。

输入：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `task_id` | string | 是 | 任务 ID |
| `status` | string | 否 | `success` / `failed` / `timeout` / `cancelled` |
| `limit` | integer | 否 | 默认 20，最大 100 |
| `offset` | integer | 否 | 默认 0 |

### 6.10 `schedule_get_run`

查询单次执行详情。

输入：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `run_id` | string | 是 | 执行记录 ID |

返回输入摘要、输出摘要、错误信息、耗时、重试次数、触发来源。

## 7. 数据模型

使用已有表 `agent_schedule`（在 `V059__create_agent_plan_and_schedule.sql` 中定义），不再新建表。

### 7.1 `agent_schedule`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | INTEGER PK | 主键 |
| `agent_id` | INTEGER | 关联 Agent ID |
| `user_id` | INTEGER | 创建用户 |
| `tenant_id` | INTEGER | 租户 ID，可为空 |
| `name` | VARCHAR(200) | 任务名称 |
| `description` | VARCHAR(2000) | 任务描述 |
| `cron_expr` | VARCHAR(100) | Cron 表达式 |
| `task_type` | VARCHAR(50) | 任务类型：`agent_run` / `mcp_tool` / `notification` |
| `task_params` | TEXT | 执行参数（JSON） |
| `status` | VARCHAR(20) | `active` / `paused` / `disabled` |
| `xxl_job_id` | INTEGER | XXL-Job 任务 ID |
| `total_run_count` | INTEGER | 累计执行次数 |
| `last_run_at` | TIMESTAMP | 上次执行时间 |
| `last_run_result` | VARCHAR(50) | 上次执行结果 |
| `start_at` | TIMESTAMP | 生效开始时间 |
| `end_at` | TIMESTAMP | 生效结束时间 |
| `created_at` | TIMESTAMP | 创建时间 |
| `updated_at` | TIMESTAMP | 更新时间 |

索引：`agent_id`、`user_id`、`status`。

执行日志由 XXL-Job 服务端管理，不在业务库中新建执行历史表。

## 8. 调度引擎

使用 XXL-Job 作为分布式调度引擎。

与 Spring TaskScheduler + DB 轮询锁方案相比，XXL-Job 的优势：

- 自带分布式调度、集群互斥、失败重试。
- 支持 cron、fixed_rate、API 触发等多种调度类型。
- 提供管理后台，可运维查看任务执行状态。
- 避免每 10 秒扫表轮询带来的数据库压力。
- API 侧已有 `XxlJobAdminClient` 封装，直接复用。

数据模型使用已有的 `agent_schedule` 表，不再新建 `system_scheduled_task` 和 `system_scheduled_task_run`。

## 9. 执行流程

### 9.1 创建任务

```text
LLM -> schedule_create (CoreTool)
  -> AgentScheduleService.create()
  -> 写入 agent_schedule 表
  -> XxlJobAdminClient.addJob() 注册到 XXL-Job
  -> 返回任务信息
```

### 9.2 自动触发

```text
XXL-Job 调度器到期触发
  -> XxlJobAdminClient 回调 API
  -> AgentScheduleService.execute()
     -> agent_run: AgentController/ReActLoopExecutor
     -> mcp_tool: McpToolEngine.callTool
     -> notification: 通知工具
  -> 更新执行状态

### 9.3 失败重试

```text
execution failed
  -> if retry_count < max_retry
       create retry run after retry_interval_seconds
     else
       mark failed
       optionally notify owner/admin
```

## 10. 权限与安全

### 10.1 权限

| 操作 | 权限 |
| --- | --- |
| 创建任务 | 当前用户可使用目标 Agent/工具/工作流 |
| 查看任务 | owner、Agent 管理员、租户管理员 |
| 修改任务 | owner 或管理员 |
| 删除任务 | owner 或管理员 |
| 立即执行 | 需要对目标有执行权限 |

### 10.2 安全策略

- 任务目标必须是系统登记过的 `agent_run`、`mcp_tool`、`workflow_run`、`notification`。
- `target_input` 必须通过目标 schema 校验。
- 对写入类、通知类、外部调用类目标，需要在创建或更新时做风险标记。
- 每个用户、Agent、租户设置任务数量上限。
- 每个任务设置最小触发间隔，默认不允许小于 60 秒。
- 单次输出按长度截断，完整敏感数据不进入历史表。
- 所有变更写入操作日志。

### 10.3 LLM 使用边界

Agent 可以建议并创建任务，但以下场景必须要求用户确认：

- 创建会发送消息、写入数据、调用外部系统的任务。
- 修改已有任务的执行目标。
- 删除任务。
- 将触发频率提高到高频，例如低于 5 分钟。
- 创建跨部门、跨租户可见任务。

## 11. 配置项

配置前缀建议为 `ailite.schedule`。每个 YAML 配置项必须带 inline comment。

```yaml
ailite:
  schedule:
    enabled: true                    # 是否启用系统定时任务调度，单位：布尔值，默认 true
    poll-interval-seconds: 10         # 到期任务扫描间隔，单位：秒，默认 10
    lock-ttl-seconds: 60              # 任务执行锁过期时间，单位：秒，默认 60
    min-interval-seconds: 60          # 普通任务最小触发间隔，单位：秒，默认 60
    max-timeout-seconds: 3600         # 单次任务最大执行超时，单位：秒，默认 3600
    default-timezone: Asia/Shanghai   # 默认调度时区，单位：时区 ID，默认 Asia/Shanghai
    history-retention-days: 90        # 执行历史保留天数，单位：天，默认 90
    max-tasks-per-user: 100           # 单用户最大任务数，单位：个，默认 100
    max-tasks-per-agent: 200          # 单 Agent 最大任务数，单位：个，默认 200
```

## 12. CoreTool 实现建议

### 12.1 API 侧实现

CoreTool 直接实现在 `api` 模块的 `com.ailite.tool.core` 包下：

```text
api/src/main/java/com/ailite/tool/core/
  SchedulePlanTool.java       # 创建/更新 Plan（规划）
  ScheduleListTool.java       # 查询任务列表（已有）
  ScheduleStopTool.java       # 暂停/停止任务（已有）
```

CoreTool 命名采用 `agent.core.schedule.xxx` 格式：
- `agent.core.schedule.list` — 查询定时任务列表（已有）
- `agent.core.schedule.stop` — 暂停/停止任务（已有）
- `agent.core.schedule.plan` — 创建定时规划（依托 AgentPlanService）

每个 CoreTool 实现 `CoreTool` 接口，通过 `@Component` 注册为 Spring Bean，由 `CoreToolRegistry` 自动扫描注册。

### 12.2 CoreTool 实现示例

```java
@Component
@RequiredArgsConstructor
public class ScheduleListTool implements CoreTool {

    private final AgentScheduleService agentScheduleService;

    @Override
    public ToolSpec spec() {
        return new ToolSpec(
            "agent.core.schedule.list",
            "core",
            "查询当前用户、Agent 或租户范围内的定时任务列表",
            "{\"type\":\"object\",\"properties\":{...}}",
            null,
            ToolSource.CORE,
            ToolRiskLevel.READ,
            Set.of(),
            false,
            Duration.ofSeconds(10),
            "public",
            Set.of("chat", "schedule")
        );
    }

    @Override
    public ToolResult invoke(ToolInvocation invocation) {
        var ctx = invocation.context();
        JSONObject args = JSON.parseObject(invocation.argumentsJson());
        IPage<AgentSchedule> result = agentScheduleService.listSchedules(
            ctx.agentId(), ctx.userId(), status, page, pageSize);
        return ToolResult.okStructured("共 N 个定时任务", resp.toJSONString());
    }
}
```

### 12.3 注册方式

CoreTool 在 `CoreToolRegistry` 中自动注册，无需手动配置：

- `CoreToolRegistry` 扫描 `com.ailite.tool.core` 包下的所有 `CoreTool` Bean
- 工具定义写入 `mcp_my_tool` 表，`source_type = 'builtin'`
- 通过 `ToolGateway` 统一路由执行

### 12.4 权限与审计

CoreTool 复用 API 层的权限系统和审计日志：

- 权限：通过 `ToolPolicyEngine` 校验当前用户/Agent 是否有权执行
- 审计：通过 `@OperationLog` 或 `ToolInvocationContext` 记录操作日志
- 风险等级：写入类操作（create/update/delete/run-now）标记为 `write` 级别，需要二次确认

## 13. 不需要 Internal API

CoreTool 直接调用 API 侧 Service（`AgentPlanService`、`AgentScheduleService`），不需要通过 `InternalToolController` 暴露内部端点。

XXL-Job 的回调通知直接连接 API 的 `XxlJobAdminClient` 处理，也不需要额外端点。

对比 MCP 插件方案（需要通过 InternalToolController 桥接），CoreTool 方案减少了链路和序列化开销。

## 14. 典型场景

### 14.1 每日知识库巡检

用户：

```text
每天早上 8 点检查知识库里昨天新增的运维文档，生成摘要发给我。
```

Agent 规划：

- 创建 cron 任务：`0 0 8 * * ?`
- targetType：`agent_run`
- targetInput：固定问题和知识库范围
- 输出由通知工具发送给用户

### 14.2 服务健康巡检

用户：

```text
每 5 分钟检查一次生产 API 健康状态，失败时通知值班群。
```

Agent 规划：

- `schedule_create`
- targetType：`mcp_tool`
- 使用 HTTP 检查工具和通知工具
- 并发策略：forbid
- 重试：2 次

### 14.3 一次性提醒

用户：

```text
明天下午 3 点提醒我跟进采购合同。
```

Agent 规划：

- scheduleType：`once`
- targetType：`notification`
- runAt：按用户时区解析

## 15. 实施计划

| 阶段 | 内容 | 预估 |
| --- | --- | --- |
| 1 | CoreTool 接口定义 + 工具注册 | 0.5 人日 |
| 2 | AgentScheduleService CRUD + XXL-Job 集成 | 1 人日 |
| 3 | CoreTool 工具实现（create/list/pause/resume/delete/run-now） | 0.5 人日 |
| 4 | 权限、审计、风险确认机制 | 0.5 人日 |
| 5 | 单元测试和集成测试 | 1 人日 |

## 16. 决策建议

建议将 `schedule-task` 作为 CoreTool 优先实现。它是 Agent 内核级能力，不应作为外部 MCP 插件。

第一版控制范围：

- 支持 `cron` 表达式定时触发。
- 支持 `agent_run`、`mcp_tool`、`notification` 三种执行目标。
- 使用 XXL-Job 作为调度引擎。
- 默认禁止并发执行。
- 所有创建、修改、删除、立即执行均写审计日志。

后续增强：

- 接入 Quartz JDBC Store。
- 支持企业日历和节假日规则。
- 支持任务依赖和 DAG。
- 支持任务 SLA、告警升级和失败自动派单。
- 支持前端可视化任务管理页面。
