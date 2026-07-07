# Agent Core Tool 清单设计

## 1. 定位

本文档只维护 Agent Core Tool 的工具清单、命名、开放级别和关键参数边界。架构分层、执行链路、Tool Gateway、权限审计模型见 [Agent Core Tool架构设计](Agent%20Core%20Tool架构设计.md)。

Agent Core Tool 是 Agent Runtime 的内核能力，不是插件，不走插件安装路径，不依赖 `mcp-jhost`，也不需要在 Agent 上手动绑定。所有 Agent 默认拥有 `agent.core.*` 能力入口。它们通过统一 `ToolGateway` 暴露给 ReAct/LLM tool calling，并接受统一权限、审计、观测和风险控制。

## 2. 命名规范

Core Tool 统一使用 `agent.core.` 前缀：

```text
agent.core.<domain>.<action>
```

命名要求：

- `agent.core` 表示 Agent 内核级能力。
- `<domain>` 使用稳定领域名，例如 `memory`、`session`、`knowledge`、`context`、`plan`、`subagent`、`workflow`、`schedule`。
- `<action>` 使用动词，例如 `read`、`write`、`search`、`retrieve`、`create`、`update`、`run`、`start`、`stop`。
- 不使用 `system.core` 作为工具前缀；`system.core` 只表示 Agent 内核模块或运行时域。
- 不允许业务插件、企业连接器、第三方工具占用 `agent.core.*` 命名空间。

## 3. 开放级别

| 开放级别 | 说明 | 是否默认进入 LLM 可调用工具 |
| --- | --- | --- |
| `public` | 所有 Agent 默认可用，由 LLM 在授权场景下调用 | 是 |
| `guarded` | 所有 Agent 默认拥有入口，但调用时需要权限、风险策略或确认 | 是 |
| `internal` | 仅 Agent Runtime 内部调用，不对普通 Agent/LLM 公共暴露 | 否 |
| `admin` | 仅管理员、系统运维或平台控制台调用 | 否 |

`agent.core.*` 不进入 Agent 工具绑定表。`internal` 工具可以出现在 Core Tool 只读清单中用于审计和运维查看，但不能进入普通 Agent/LLM 的可调用工具列表。

## 4. 推荐 Core Tool 清单

| 工具名 | 领域 | 开放级别 | 风险 | 说明 |
| --- | --- | --- | --- | --- |
| `agent.core.memory.read` | memory | `public` | read | 检索当前用户、租户和 Agent 范围内的长期记忆 |
| `agent.core.memory.write` | memory | `guarded` | write | 写入长期记忆，需要来源标记和重要性控制 |
| `agent.core.session.search` | session | `public` | read | 搜索当前会话或授权历史会话 |
| `agent.core.knowledge.retrieve` | knowledge | `public` | read | 对 Agent 绑定知识库做检索，替代普通问答中的隐式检索入口 |
| `agent.core.context.get` | context | `public` | read | 获取当前运行上下文摘要，例如 agentId、tenantId、运行模式、可用能力 |
| `agent.core.plan.create` | plan | `public` | write | 创建内部计划步骤，不执行外部动作 |
| `agent.core.plan.update` | plan | `public` | write | 更新内部计划状态 |
| `agent.core.subagent.run` | subagent | `guarded` | action | 运行授权子 Agent |
| `agent.core.workflow.start` | workflow | `guarded` | action | 启动授权工作流 |
| `agent.core.schedule.list` | schedule | `public` | read | 查询当前用户/Agent 有权查看的定时任务 |
| `agent.core.schedule.stop` | schedule | `guarded` | action | 停止当前用户/Agent 有权管理的定时任务 |
| `agent.core.schedule.create` | schedule | `internal` | action | 创建 Agent 级定时任务，仅运行时内部调用，不对普通 Agent/LLM 公共暴露 |

## 5. 定时任务工具边界

定时任务是企业场景必需能力，但“创建定时任务”属于高影响动作，不能作为普通公共工具直接暴露给 LLM。

推荐边界：

- `agent.core.schedule.create` 只允许 Agent Runtime、工作流发布流程、管理员控制台或经过审批的计划编排模块调用。
- 普通 Agent/LLM 可调用工具列表不展示 `agent.core.schedule.create`。
- LLM 不应仅凭用户一句话直接创建后台定时任务；必须经过业务表单、审批、确认或平台策略。
- 允许暴露 `agent.core.schedule.list` 让用户查询自己的任务。
- 允许暴露 `agent.core.schedule.stop` 让用户停止自己有权管理的任务。
- 真正的定时任务执行引擎仍可由 `schedule-task` 官方插件或平台调度服务承载，Core Tool 只作为 Agent Runtime 的受控入口。

### 5.1 `agent.core.schedule.create`

开放级别：`internal`

用途：

- 由 Agent Runtime 在明确授权的计划编排流程中创建定时任务。
- 将 Agent、用户、租户、触发器、执行目标、权限快照和确认记录绑定在一起。

输入建议：

```json
{
  "agentId": "string",
  "taskName": "string",
  "trigger": {
    "type": "cron|once|interval",
    "expression": "string",
    "timezone": "Asia/Shanghai"
  },
  "target": {
    "type": "agent|workflow",
    "id": "string",
    "input": {}
  },
  "approvalId": "string",
  "expiresAt": "string"
}
```

约束：

- 必须校验 `approvalId` 或等价确认记录。
- 必须记录创建来源，不能只记录 LLM 文本。
- 必须有租户、用户、Agent、权限快照和审计日志。
- 必须支持过期时间或最大执行次数策略，避免长期无人管理的后台任务。

### 5.2 `agent.core.schedule.stop`

开放级别：`guarded`

用途：

- 停止当前用户、管理员或授权 Agent 可管理的定时任务。
- 用于用户撤销计划任务、管理员止血、Agent 自我清理后台任务。

输入建议：

```json
{
  "scheduleId": "string",
  "reason": "string"
}
```

约束：

- 只能停止当前租户内任务。
- 普通用户只能停止自己创建或被授权管理的任务。
- 管理员停止任务必须记录操作原因。
- 停止动作必须写入统一 `mcp_call_log` 和调度服务自己的执行日志。

## 6. 旧工具名兼容

短期可保留旧工具名作为兼容别名，但新 Agent 配置和新 Prompt 注入只使用 `agent.core.*`。

| 旧工具名 | 新工具名 |
| --- | --- |
| `memory_read` | `agent.core.memory.read` |
| `memory_write` | `agent.core.memory.write` |
| `session_search` | `agent.core.session.search` |
| `kb_search` | `agent.core.knowledge.retrieve` |
| `subagent_run` | `agent.core.subagent.run` |

兼容别名应标记 `deprecated`，并在审计日志中记录规范工具名。

## 7. 不应进入 Core Tool 的能力

| 能力 | 原因 | 应归属 |
| --- | --- | --- |
| 数据库任意查询/写入 | 业务系统访问，应配置连接器和权限 | MCP / Plugin Tool |
| 文件系统读写 | 资源边界和路径策略复杂 | MCP / Plugin Tool |
| OCR/ASR | 依赖模型和 Python/GPU 环境 | MCP / Plugin Tool |
| 联网搜索 | 外部服务依赖和 API Key 管理 | MCP / Plugin Tool |
| 任意 HTTP 请求 | SSRF 和外部系统风险高 | MCP / Plugin Tool |
| 通知发送 | 外部动作，需要独立审计和确认 | MCP / Plugin Tool 或 schedule-task 目标 |

