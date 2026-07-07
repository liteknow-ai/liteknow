# MCP工具模块详细设计方案

> 本文档是MCP工具模块设计方案的**总索引**，文档已拆分为独立主题，方便按需查阅。

---

## 文档结构

```
docs/mcp/
├── MCP工具模块详细设计方案.md          ← 本文档（总索引）
├── MCP架构总览.md                     ← 设计目标、系统架构、安全审计、实施路线
├── MCP协议与引擎实现.md               ← 数据模型、协议通信、引擎核心、API规范
├── MCP集成设计.md                     ← 智能体集成、工作流集成、企业联接器、LLM兼容
├── Agent Core Tool架构设计.md         ← Agent内核级工具分层、Tool Gateway、MCP边界
├── Agent Core Tool清单设计.md         ← Agent Core工具名、开放级别、参数边界、兼容旧名
├── MCP插件市场详细设计.md             ← 10个预制插件的详细设计（Spring AI实现）
└── MCP前端设计.md                     ← 页面结构、数据模型、API层、组件设计
```

---

## 各文档内容概要

| 文档 | 适用读者 | 核心内容 |
|------|---------|---------|
| [**MCP架构总览**](MCP架构总览.md) | 所有人 | 产品定位、能力边界、分层架构、安全与审计、4阶段实施路线 |
| [**MCP协议与引擎实现**](MCP协议与引擎实现.md) | 后端开发 | 5张数据表定义（mcp_server/mcp_tool/mcp_call_log/mcp_agent_binding/mcp_connector_mapping）、stdio/SSE双协议Transport实现、MCP Client接口、工具引擎10步调用流程、OpenAPI转MCP映射规则、全部REST API接口定义 |
| [**MCP集成设计**](MCP集成设计.md) | 全栈/架构 | Agent System Prompt注入与工具调用链路、工作流MCP工具节点与回调触发器、企业联接器7种类型→MCP工具映射与ConnectorMcpAdapter设计、LLM模型兼容适配器（OpenAI/Anthropic/本地模型）、敏感数据分级管控 |
| [**Agent Core Tool架构设计**](Agent%20Core%20Tool架构设计.md) | 架构/后端 | Agent内核级工具不再强制走MCP Server，统一Tool Contract、权限、审计和观测；Core Tool通过Tool Gateway进程内执行，MCP保留给插件、外部工具和远程Server |
| [**Agent Core Tool清单设计**](Agent%20Core%20Tool清单设计.md) | 架构/后端 | `agent.core.*` 工具命名、开放级别、推荐工具清单、定时任务创建/停止边界、旧工具名兼容策略 |
| [**MCP插件市场详细设计**](MCP插件市场详细设计.md) | 开发 | 10个预制插件的完整实现代码（Spring AI `@Tool`注解）、工程结构、部署与MCP Engine集成、安全规范、P0/P1优先级排期 |
| [**MCP前端设计**](MCP前端设计.md) | 前端开发 | 页面结构、路由设计、TypeScript数据模型、API层封装、7个页面的详细布局与交互、Agent页面同步改造方案、现有代码迁移对照 |

---

## 快速导航

| 我想了解... | 看哪个文档 |
|------------|-----------|
| MCP是什么、解决什么问题 | [架构总览 → 设计目标](MCP架构总览.md) |
| 整体架构长什么样 | [架构总览 → 系统架构](MCP架构总览.md) |
| 数据库表怎么建 | [协议与引擎实现 → 数据模型](MCP协议与引擎实现.md) |
| MCP协议怎么通信 | [协议与引擎实现 → 协议通信层](MCP协议与引擎实现.md) |
| API接口有哪些 | [协议与引擎实现 → API设计](MCP协议与引擎实现.md) |
| Agent怎么调用工具 | [集成设计 → 智能体集成](MCP集成设计.md) |
| Agent内核级工具是否必须走MCP Server | [Agent Core Tool架构设计](Agent%20Core%20Tool架构设计.md) |
| Agent Core有哪些工具 | [Agent Core Tool清单设计](Agent%20Core%20Tool清单设计.md) |
| 企业联接器怎么和MCP配合 | [集成设计 → MCP与企业联接器](MCP集成设计.md) |
| 用云API模型网络通不通 | [集成设计 → LLM模型兼容](MCP集成设计.md) |
| 有哪些预制插件可以用 | [MCP插件市场详细设计 → 插件详细实现](MCP插件市场详细设计.md#三插件详细实现) |
| 插件怎么部署 | [MCP插件市场详细设计 → 部署与集成](MCP插件市场详细设计.md#四部署与集成) |
| 前端页面有哪些 | [MCP前端设计 → 页面详细设计](MCP前端设计.md#五页面详细设计) |
| 前端API怎么对接 | [MCP前端设计 → API层设计](MCP前端设计.md#三api-层设计) |
| 现有前端代码怎么迁移 | [MCP前端设计 → 现有代码迁移对照](MCP前端设计.md#六现有代码迁移对照) |
| 什么时候做完 | [架构总览 → 实施路线](MCP架构总览.md) |
