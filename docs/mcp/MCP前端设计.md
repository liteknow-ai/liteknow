# MCP工具模块 — 前端设计

> 本文档定义 MCP 工具模块的前端页面结构、数据模型、API 层和组件设计。
> 配套文档：[架构总览](MCP架构总览.md) · [协议与引擎实现](MCP协议与引擎实现.md) · [集成设计](MCP集成设计.md) · [插件市场详细设计](MCP插件市场详细设计.md)

---

## 一、现有前端代码评估

当前 `McpToolsPage` 目录下的代码基于**旧的商业模型**构建，与后端新设计完全不兼容：

| 维度 | 当前代码（旧） | 后端设计（新） |
|------|---------------|--------------|
| 核心概念 | `MCPPlugin`（插件/商品） | `McpServer`（服务实例）→ `McpTool`（工具） |
| 数据模型 | `IMcpPlugin`：`type: free\|paid\|custom`、`price`、`subscriptionType`、`rating`、`downloadCount` | `McpServer`：`transportType`、`command`、`serverUrl`、`authConfig`、`status` |
| API 端点 | `/mcp/plugin/*`、`/mcp/market/*` | `/api/v1/mcp/server/*`、`/api/v1/mcp/tool/*`、`/api/v1/mcp/binding/*` |
| 商业化字段 | `isFree`、`price`、`subscriptionType`、`tier` | 无（后端已移除商业化字段） |
| 数据来源 | `mock-data.ts` 硬编码 | 真实 API 调用 |
| Agent 关联 | Agent 页面直接引用 `IMcpService` mock 类型 | 通过 `mcp_agent_binding` 表管理 |
| 测试控制台 | `McpToolDetailSection` 中有占位"在线测试"Tab，未实现 | 需实现真实参数输入 + 调用 + 结果展示 |

**Agent 页面 (`AgentCreatePage.tsx`) 也直接引用了旧的 `IMcpService` 和 `MCPPlugin` 类型**，需同步改造。

---

## 二、数据模型（TypeScript）

### 2.1 McpServer

与后端 `mcp_server` 表对齐：

```ts
export type TransportType = 'stdio' | 'sse';
export type ServerStatus = 'running' | 'stopped' | 'error';
export type AuthType = 'none' | 'api_key' | 'basic' | 'bearer' | 'oauth2';
export type SourceType = 'native' | 'connector' | 'openapi';

export interface McpServer {
  id: number;
  name: string;
  description?: string;
  version?: string;

  // 传输协议
  transportType: TransportType;

  // stdio 配置
  command?: string;
  workingDir?: string;
  envVars?: Record<string, string>;

  // SSE 配置
  serverUrl?: string;
  healthCheckUrl?: string;

  // 认证
  authType: AuthType;
  authConfig?: Record<string, string>;

  // 状态
  status: ServerStatus;
  errorMessage?: string;
  lastHeartbeat?: string;

  // 权限分层
  category?: string;
  visibility: 'private' | 'public';
  allowedAgents?: number[];
  allowedUsers?: number[];

  // 调控制
  rateLimit: number;
  timeoutMs: number;
  retryCount: number;
  retryInterval: number;

  // 元信息
  isSystem: boolean;
  icon?: string;
  tags?: string[];
  sourceType: SourceType;
  sourceId?: string;
  connectorId?: number;

  createdAt: string;
  updatedAt: string;
}
```

### 2.2 McpTool

与后端 `mcp_tool` 表对齐：

```ts
export interface McpTool {
  id: number;
  serverId: number;
  name: string;
  description?: string;

  // JSON Schema
  inputSchema: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;

  // 前端展示
  exampleParams?: Record<string, unknown>;
  exampleResponse?: Record<string, unknown>;

  // 分类
  category?: string;
  tags?: string[];

  // 启用状态
  isEnabled: boolean;

  // 服务名（冗余，跨表查询时使用）
  serverName?: string;
}
```

### 2.3 McpCallLog

与后端 `mcp_call_log` 表对齐：

```ts
export type CallStatus = 'pending' | 'success' | 'error' | 'timeout';

export interface McpCallLog {
  id: number;
  serverId: number;
  toolName: string;
  callerType: 'agent' | 'workflow' | 'api' | 'test';
  callerId?: string;
  callerName?: string;

  requestParams: Record<string, unknown>;
  requestTime: string;

  responseStatus: CallStatus;
  responseData?: Record<string, unknown>;
  errorMessage?: string;
  durationMs?: number;

  conversationId?: string;
  traceId?: string;

  createdAt: string;

  // 冗余展示字段
  serverName?: string;
}
```

### 2.4 McpAgentBinding

与后端 `mcp_agent_binding` 表对齐：

```ts
export interface McpAgentBinding {
  id: number;
  agentId: number;
  serverId: number;
  toolIds?: number[]; // 空=全部可用
  isEnabled: boolean;
  createdAt: string;

  // 冗余展示
  agentName?: string;
  serverName?: string;
}
```

---

## 三、API 层设计

替换现有 `api/mcp.ts`（旧 `MCPPlugin` 模型），新建 `api/mcp-server.ts`：

```ts
import { apiClient } from './axios';
import type { McpServer, McpTool, McpCallLog, McpAgentBinding } from '@/types/mcp';

// ===== Server 管理 =====

export const mcpServerApi = {
  list(params?: { page?: number; size?: number; category?: string; status?: string }) {
    return apiClient.get<PageResult<McpServer>>('/api/v1/mcp/server', { params });
  },

  get(id: number) {
    return apiClient.get<McpServer>(`/api/v1/mcp/server/${id}`);
  },

  create(data: Partial<McpServer>) {
    return apiClient.post<McpServer>('/api/v1/mcp/server', data);
  },

  update(id: number, data: Partial<McpServer>) {
    return apiClient.put<McpServer>(`/api/v1/mcp/server/${id}`, data);
  },

  remove(id: number) {
    return apiClient.delete(`/api/v1/mcp/server/${id}`);
  },

  start(id: number) {
    return apiClient.post(`/api/v1/mcp/server/${id}/start`);
  },

  stop(id: number) {
    return apiClient.post(`/api/v1/mcp/server/${id}/stop`);
  },

  syncTools(id: number) {
    return apiClient.post(`/api/v1/mcp/server/${id}/sync-tools`);
  },

  testConnection(id: number) {
    return apiClient.post<{ success: boolean; message: string; durationMs: number }>(
      `/api/v1/mcp/server/${id}/test-connection`
    );
  },

  status(id: number) {
    return apiClient.get<{ status: ServerStatus; lastHeartbeat: string }>(
      `/api/v1/mcp/server/${id}/status`
    );
  },
};

// ===== Tool 调用 =====

export const mcpToolApi = {
  listAvailable(agentId: number) {
    return apiClient.get<McpTool[]>('/api/v1/mcp/tool/available', { params: { agentId } });
  },

  call(request: { serverId: number; toolName: string; arguments: Record<string, unknown> }) {
    return apiClient.post<{ success: boolean; content: unknown; durationMs: number }>(
      '/api/v1/mcp/tool/call', request
    );
  },

  testCall(request: { serverId: number; toolName: string; arguments: Record<string, unknown> }) {
    return apiClient.post<{ success: boolean; content: unknown; durationMs: number }>(
      '/api/v1/mcp/tool/test-call', request
    );
  },

  batchCall(requests: Array<{ serverId: number; toolName: string; arguments: Record<string, unknown> }>) {
    return apiClient.post<Array<{ success: boolean; content: unknown; durationMs: number }>>(
      '/api/v1/mcp/tool/batch-call', requests
    );
  },
};

// ===== 调用日志 =====

export const mcpLogApi = {
  list(params: { page?: number; size?: number; status?: string; startTime?: string; endTime?: string; serverId?: number }) {
    return apiClient.get<PageResult<McpCallLog>>('/api/v1/mcp/log', { params });
  },

  get(id: number) {
    return apiClient.get<McpCallLog>(`/api/v1/mcp/log/${id}`);
  },

  statistic(timeRange: string) {
    return apiClient.get<{ totalCalls: number; successRate: number; avgDuration: number; activeServers: number; callsTrend: Array<{ date: string; count: number }> }>(
      '/api/v1/mcp/statistic', { params: { timeRange } }
    );
  },

  export(params: { startTime: string; endTime: string }) {
    return apiClient.get('/api/v1/mcp/log/export', { params, responseType: 'blob' });
  },
};

// ===== Agent 绑定 =====

export const mcpBindingApi = {
  list(params?: { agentId?: number }) {
    return apiClient.get<McpAgentBinding[]>('/api/v1/mcp/binding', { params });
  },

  create(data: { agentId: number; serverId: number; toolIds?: number[] }) {
    return apiClient.post<McpAgentBinding>('/api/v1/mcp/binding', data);
  },

  update(id: number, data: { toolIds?: number[]; isEnabled?: boolean }) {
    return apiClient.put<McpAgentBinding>(`/api/v1/mcp/binding/${id}`, data);
  },

  remove(id: number) {
    return apiClient.delete(`/api/v1/mcp/binding/${id}`);
  },
};
```

**分页响应类型**：

```ts
export interface PageResult<T> {
  records: T[];
  total: number;
  page: number;
  size: number;
  pages: number;
}
```

---

## 四、页面结构与路由

### 4.1 路由设计

```tsx
// router.tsx 新增路由
{
  path: '/mcp',
  element: <McpLayout />,
  children: [
    { index: true, redirect: '/mcp/servers' },
    { path: 'servers', element: <McpServerListPage /> },
    { path: 'servers/add', element: <McpServerAddPage /> },
    { path: 'servers/:serverId', element: <McpServerDetailPage /> },
    { path: 'servers/:serverId/tools/:toolId', element: <McpToolDetailPage /> },
    { path: 'logs', element: <McpLogPage /> },
    { path: 'console', element: <McpTestConsolePage /> },
    { path: 'bindings', element: <McpBindingPage /> },
    { path: 'market', element: <McpMarketPage /> }, // P1 插件市场
  ],
}
```

### 4.2 导航结构

主侧边栏新增"MCP工具"入口，展开二级菜单：

```
MCP工具
  ├── 服务管理     → /mcp/servers
  ├── 调用日志     → /mcp/logs
  ├── 测试控制台   → /mcp/console
  ├── Agent绑定    → /mcp/bindings
  └── 插件市场     → /mcp/market（P1）
```

### 4.3 页面打开方式

- **服务管理 / 调用日志 / 测试控制台 / Agent绑定** — 独立页面（全页路由）
- **添加服务** — 独立页面（`/mcp/servers/add`），含多步骤表单
- **服务详情 / 工具详情** — 独立页面（`/mcp/servers/:serverId`），右侧 Tab 切换

---

## 五、页面详细设计

### 5.1 MCP Server 管理（McpServerListPage）

替换现有 `McpServiceListSection.tsx`，从"插件管理"改为"服务管理"。

**页面布局（卡片风格）**：

```
┌─────────────────────────────────────────────────────────┐
│  MCP服务管理                          [+ 添加服务]      │
│  管理MCP Server实例，一个Server可提供多个Tool            │
│                                                         │
│  ┌─────┐ ┌─────┐ ┌─────┐ ┌─────┐                      │
│  │ 总数 │ │ 运行 │ │ 停止 │ │ 异常 │   ← 统计卡片      │
│  │  12  │ │  8  │ │  3  │ │  1  │                      │
│  └─────┘ └─────┘ └─────┘ └─────┘                      │
│                                                         │
│  [搜索...]          [类别筛选 ▼] [状态筛选 ▼]          │
│                                                         │
│  ┌────────────────────┐ ┌────────────────────┐          │
│  │ ● 运行中           │ │ ○ 已停止           │          │
│  │ MCP预制插件        │ │ OA系统             │          │
│  │ stdio · 10个工具   │ │ sse · 0个工具      │          │
│  │ 12.5k次调用        │ │ 0次调用            │          │
│  │ ─────────────      │ │ ─────────────      │          │
│  │ [▶ 启动] [详情]    │ │ [▶ 启动] [详情]    │          │
│  └────────────────────┘ └────────────────────┘          │
│                                                         │
│  ┌────────────────────┐ ┌────────────────────┐          │
│  │ ● 运行中           │ │ ● 异常             │          │
│  │ ERP联接器          │ │ 数据库查询服务     │          │
│  │ sse · 8个工具      │ │ stdio · 3个工具    │          │
│  │ 3.2k次调用         │ │ 调用失败           │          │
│  │ ─────────────      │ │ ─────────────      │          │
│  │ [▶ 启动] [详情]    │ │ [重启] [详情]      │          │
│  └────────────────────┘ └────────────────────┘          │
│                                                         │
│  加载更多...                                            │
└─────────────────────────────────────────────────────────┘
```

**关键交互**：
- 卡片点击 → 跳转到服务详情页（或卡片底部"详情"按钮）
- 卡片顶部左侧：状态指示灯 + 状态文字
- 卡片顶部右侧：传输协议标签（stdio/sse）
- 卡片中间行：工具数量、调用次数（若异常则显示错误信息）
- 卡片底部：▶ 启动/⏹ 停止操作按钮（状态不同显示不同）
- 统计卡片：总数、运行中、已停止、异常
- 筛选：按类别(category)、按状态(status)

**组件树**：

```
McpServerListPage
├── PageHeader（标题+描述+添加按钮）
├── StatCards（总数/运行/停止/异常）
├── FilterBar（搜索输入+类别下拉+状态下拉）
├── ServerCardGrid
│   ├── ServerCard
│   │   ├── StatusIndicator（● 状态灯 + 状态文字）
│   │   ├── TransportBadge（stdio/sse 标签）
│   │   ├── ServerInfo（名称 + 描述）
│   │   ├── StatsRow（工具数 + 调用次数）
│   │   └── ActionBar（启动/停止按钮 + 详情链接）
│   └── ...
└── LoadMore / Pagination
```

### 5.2 添加 MCP Server（McpServerAddPage）

基于现有 `McpAddServiceSection.tsx` 改造，从 4 步表单改为 2 步：

**步骤 1：连接配置**

```
┌─────────────────────────────────────────────┐
│  连接配置                                    │
│                                              │
│  传输协议: [● stdio（本地进程） ○ SSE（远程）]│
│                                              │
│  ── stdio 模式下 ──                          │
│  启动命令:  [java -jar /opt/plugins/xxx.jar] │
│  工作目录:  [/opt/plugins]                   │
│  环境变量:  [{...}]  (JSON编辑器)            │
│                                              │
│  ── SSE 模式下 ──                           │
│  服务URL:   [http://192.168.1.100:8000/mcp] │
│  健康检查:  [http://.../health]              │
│                                              │
│  ── 通用配置 ──                             │
│  服务名称:  [ERP系统联接]                    │
│  服务描述:  [对接金蝶ERP...]                 │
│  分类:      [系统集成 ▼]                     │
│  标签:      [ERP, 金蝶, 财务]               │
│                                              │
│  可见范围: [● 私有 ○ 公开]                   │
│                                              │
│                    [取消] [测试连接] [下一步] │
└─────────────────────────────────────────────┘
```

**步骤 2：认证与调控制（仅在 SSE 模式下展示，stdio 无需认证）**

```
┌─────────────────────────────────────────────┐
│  认证与调控制                                │
│                                              │
│  认证类型: [API Key ▼]                       │
│  API Key:      [············]                │
│  请求头字段:   [X-API-Key]                   │
│                                              │
│  ── 调控制 ──                               │
│  限流(次/秒): [1000]  超时(ms): [30000]     │
│  重试次数:    [3]      重试间隔(ms): [1000]  │
│                                              │
│                    [上一步] [保存并连接]      │
└─────────────────────────────────────────────┘
```

**与旧代码的差异**：
- 移除"选择模板"步骤（ERP/OA/数据库模板不在此处，由企业联接器管理）
- 移除"OpenAPI导入"步骤（作为独立功能，不在添加服务流程中）
- 移除"接口配置"步骤（Server 添加后自动 tools/list 发现工具）
- 新增传输协议选择（stdio/SSE）

### 5.3 服务详情页（McpServerDetailPage）

替换现有 `McpServiceDetailSection.tsx`，以 Server 为核心组织信息。

**页面布局**：

```
┌────────────────────────────────────────────────────────┐
│  ← 返回服务列表                                         │
│                                                         │
│  ERP系统联接器                         ● 运行中          │
│  对接金蝶ERP系统，提供订单/库存/财务查询工具             │
│  ──────────────────────────────────────────────────────  │
│  协议: SSE    URL: http://...   上次心跳: 2026-06-04...  │
│  ──────────────────────────────────────────────────────  │
│                                                         │
│  [工具列表] [配置] [调用日志] [Agent绑定]  ← Tab        │
│                                                         │
│  ┌─ 工具列表 ─────────────────────────────────────────┐│
│  │                                                     ││
│  │  ├─ order_query      查询订单信息      [JSON参数]   ││
│  │  ├─ inventory_query  查询库存信息      [JSON参数]   ││
│  │  ├─ finance_report   生成财务报表     [JSON参数]   ││
│  │  └─ ...                                             ││
│  │                                                     ││
│  │  点击任意工具 → 右侧弹出工具详情（Schema + 示例）   ││
│  └─────────────────────────────────────────────────────┘│
└────────────────────────────────────────────────────────┘
```

**工具详情弹出**：复用现有 `McpToolDetailSection.tsx` 的 Schema 展示 + 代码示例功能，但移除 Mock 数据，接入真实 API。

### 5.4 调用日志（McpLogPage）

基于现有 `McpCallLogsSection.tsx` 改造，保留其统计卡片和图表，数据改为 API 驱动：

**保留**：
- 统计卡片（总调用次数、成功率、平均耗时、活跃服务数）
- 调用趋势图表（最近7天）
- 服务分布图表
- 日志表格（服务/工具/状态/耗时/时间）
- 搜索、筛选、分页、导出

**改造**：
- 数据源：`mcpLogApi.list()` + `mcpLogApi.statistic()` 替代 mock 数据
- 状态筛选：与后端 `responseStatus` 字段对齐（`pending/success/error/timeout`）
- 日志详情：弹出完整请求参数 + 响应数据
- 导出：对接 `mcpLogApi.export()` 下载 CSV

### 5.5 测试控制台（McpTestConsolePage）— 新增

现有 `McpToolDetailSection` 的"在线测试"Tab 是占位状态，需要作为独立页面实现。

**页面布局**：

```
┌────────────────────────────────────────────────────────┐
│  MCP测试控制台                                          │
│  在线测试MCP工具调用，验证参数和查看返回结果             │
│                                                         │
│  ┌── 选择工具 ───────────────────────────────────┐     │
│  │  MCP Server: [ERP系统 ▼]                      │     │
│  │  工  具:     [order_query ▼]                  │     │
│  │  描  述:     查询订单信息                     │     │
│  └────────────────────────────────────────────────┘     │
│                                                         │
│  ┌── 参数输入 ───────────────────────────────────┐     │
│  │  Schema自动生成输入表单：                      │     │
│  │  orderId:   [ORD-20240601-001]  (string,必填) │     │
│  │  status:    [全部 ▼]          (enum)          │     │
│  │  page:      [1]               (integer,默认)  │     │
│  │  size:      [10]              (integer,默认)  │     │
│  │                                                 │     │
│  │  或 [编辑原始 JSON]                             │     │
│  └────────────────────────────────────────────────┘     │
│                                                         │
│  [发送请求]                                               │
│                                                         │
│  ┌── 响应结果 ───────────────────────────────────┐     │
│  │  ✔ 成功 · 耗时 45ms                            │     │
│  │  {                                            │     │
│  │    "orderId": "ORD-20240601-001",             │     │
│  │    "status": "shipped",                       │     │
│  │    "items": [...]                             │     │
│  │  }                                            │     │
│  │  [复制结果]                                    │     │
│  └────────────────────────────────────────────────┘     │
└────────────────────────────────────────────────────────┘
```

**根据 inputSchema 自动生成表单**：

```tsx
// 根据 JSON Schema 自动渲染参数输入表单
function SchemaForm({ schema, value, onChange }: {
  schema: Record<string, unknown>;
  value: Record<string, unknown>;
  onChange: (v: Record<string, unknown>) => void;
}) {
  // schema.properties 遍历:
  //   string → Input
  //   number/integer → Input type=number
  //   boolean → Switch
  //   array → TagInput / MultiSelect
  //   object → nested SchemaForm
  //   enum → Select
  //   required 字段标记 *
  //   default 值预填
}
```

### 5.6 Agent 绑定管理（McpBindingPage）— 新增

管理哪些 Agent 可以使用哪些 MCP Server/Tool。

**页面布局**：

```
┌────────────────────────────────────────────────────────┐
│  Agent绑定管理                                          │
│  配置Agent与MCP工具的绑定关系                           │
│                                                         │
│  Agent: [销售助手 ▼]                                    │
│                                                         │
│  ┌── 可用的 MCP 服务 ─────────────────────────────┐    │
│  │  ☑ ERP系统            全部工具可用               │    │
│  │  ☐ OA系统                                       │    │
│  │  ☑ 数据库查询器       仅选择工具: [▼ 2/10]      │    │
│  │     ├─ ☑ order_query                             │    │
│  │     ├─ ☐ inventory_query                        │    │
│  │     └─ ...                                      │    │
│  │  ☐ 通知发送                                      │    │
│  └─────────────────────────────────────────────────┘    │
│                                                         │
│                                        [保存绑定关系]   │
└────────────────────────────────────────────────────────┘
```

### 5.7 Agent 页面同步改造

`AgentCreatePage.tsx` 和 `AgentDetailSection.tsx` 中当前引用旧的 `IMcpService` 和 `MCPPlugin` 类型，需要：

1. 替换为 `McpServer` + `McpTool` 类型
2. Agent 配置 MCP 工具时，改为从 `mcpBindingApi.list(agentId)` 获取已绑定的 Server/Tool
3. 对接 `mcpToolApi.listAvailable(agentId)` 获取 Agent 可用工具列表

Agent 侧 MCP 配置 UI 保持不变（选择可用的工具），底层数据源改为绑定关系 API。

### 5.8 插件市场（McpMarketPage）— P1

保留现有 `McpMarketplaceSection.tsx` 的 UI 设计，但进行以下改造：
- 移除商业化字段（`price`、`tier`、`subscriptionType`、`rating`、`downloadCount`）
- 数据源改为 `mcpServerApi.list({ category, sourceType: 'native' })`
- "安装" → 自动创建 Server 实例配置
- 插件分类保留（预设 category 筛选）

---

## 六、现有代码迁移对照

| 旧文件 | 新文件 | 迁移策略 |
|-------|-------|---------|
| `McpToolsPage.tsx` | `pages/mcp/McpServerListPage.tsx` | 重写，从 3Tab 布局改为独立路由页面 |
| `McpServiceListSection.tsx` | 合并入 `McpServerListPage` | 重写组件逻辑，Mock → API |
| `McpMarketplaceSection.tsx` | `pages/mcp/McpMarketPage.tsx` | P1，去除商业字段，数据源改为 API |
| `McpCallLogsSection.tsx` | `pages/mcp/McpLogPage.tsx` | 保留 UI 组件，数据源改为 API |
| `McpAddServiceSection.tsx` | `pages/mcp/McpServerAddPage.tsx` | 重写为 2 步表单，传输协议选择 + 认证配置 |
| `McpServiceDetailSection.tsx` | `pages/mcp/McpServerDetailPage.tsx` | 重写以 Server 为主视角 |
| `McpToolDetailSection.tsx` | 合并入 `McpServerDetailPage` 或独立 `McpToolDetailPage` | 保留 Schema 展示 + 代码示例 UI |
| `api/mcp.ts` | `api/mcp-server.ts` + `api/mcp-log.ts` + `api/mcp-binding.ts` | 完全重写，与后端 API 对齐 |
| `mock-data.ts` 中的 `IMcpService`/`IMcpTool`/`IMcpCallLog` | `types/mcp.ts` | 新建类型定义文件 |
| `AgentCreatePage.tsx` 中 MCP 引用 | — | 改为 `mcpBindingApi` 调用 |

---

## 七、实施优先级

| 优先级 | 页面 | 开发量 | 说明 |
|--------|------|-------|------|
| P0 | 类型定义 `types/mcp.ts` + API 层 | 0.5天 | 基础依赖 |
| P0 | McpServerListPage（服务列表 + 统计） | 1天 | 核心列表页，替代旧列表 |
| P0 | McpServerAddPage（添加服务，2步表单） | 1天 | 替代旧添加弹窗 |
| P0 | McpServerDetailPage（服务详情 + 工具列表） | 1.5天 | 替代旧详情页 |
| P0 | Agent 绑定改造（AgentCreatePage 同步） | 0.5天 | 阻塞 Agent 功能 |
| P1 | McpLogPage（调用日志） | 0.5天 | 保留现有 UI，接入 API |
| P1 | McpTestConsolePage（测试控制台） | 1天 | 需要 Schema 表单渲染组件 |
| P1 | McpBindingPage（绑定管理独立页面） | 1天 | Agent 侧已有绑定功能，此为管理视图 |
| P2 | McpMarketPage（插件市场简化版） | 1天 | 去除商业字段，复用现有 UI |
