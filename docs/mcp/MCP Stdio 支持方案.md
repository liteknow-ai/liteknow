# MCP Stdio 支持方案 — npx / uvx 本地进程

## 1. 背景

MCP 生态中大量 Server 通过包管理器发布，用户习惯用一行命令启动：

| 运行时 | 命令 | 典型场景 |
|--------|------|---------|
| Node.js | `npx -y @modelcontextprotocol/server-filesystem /dir` | 文件系统、数据库、API 网关等 |
| Python (uv) | `uvx mcp-server-git --repository /path` | Git、SQLite、Playwright 等 |
| Python (pip) | `python -m mcp_server_time` | 时间、日期、计算等 |
| 本地二进制 | `./mcp-server` | 内部分发工具 |

这些 Server 统一使用 **MCP stdio 传输协议**：启动子进程，通过 stdin/stdout 交换 JSON-RPC 消息，无需 HTTP 端口。

## 2. 传输方式对比

| 方式 | 启动方式 | 优点 | 缺点 | 适用场景 |
|------|---------|------|------|---------|
| stdio | `npx/uvx/python` 子进程 | 免端口、免部署、生态丰富 | 进程生命周期管理、资源占用 | 开发者本地调试、单用户场景 |
| Streamable HTTP | HTTP POST | 无状态、可水平扩展 | 需要独立部署 | 生产环境、多用户共享 |
| SSE | 长连接 + 事件流 | 实时推送 | session 管理复杂，已被 Streamable HTTP 取代 | 遗留 MCP Server |

## 3. 架构

```
┌──────────────────────────────────────────┐
│              LiteKnow 后端                │
│  ┌────────────────────────────────────┐   │
│  │       McpClientManager             │   │
│  │  ┌──────────┐  ┌───────────────┐   │   │
│  │  │ buildStdio│  │ buildStreamable│   │   │
│  │  │  Client() │  │  HttpClient() │   │   │
│  │  └────┬─────┘  └───────┬───────┘   │   │
│  └───────┼─────────────────┼───────────┘   │
└──────────┼─────────────────┼───────────────┘
           │                 │
           ▼                 ▼
    ┌──────────────┐  ┌──────────────┐
    │ 子进程 MCP    │  │ 远程 HTTP    │
    │  Server      │  │  MCP Server  │
    │ npx/uvx/node │  │  :8080       │
    └──────────────┘  └──────────────┘
```

## 4. 数据模型

mcp_server 表已有 stdio 所需字段：

| 字段 | 类型 | 说明 |
|------|------|------|
| `transport_type` | TEXT | `stdio` / `sse` / `streamable_http` |
| `command` | VARCHAR(500) | 启动命令，如 `npx -y @modelcontextprotocol/server-filesystem /tmp` |
| `working_dir` | VARCHAR(500) | 子进程工作目录（可选） |
| `env_vars` | TEXT | 环境变量 JSON（可选），如 `{"API_KEY":"sk-xxx"}` |
| `timeout_ms` | INTEGER | 超时时间 |

## 5. 后端实现

### 5.1 McpClientManager.buildStdioClient()

```java
private McpClientWrapper buildStdioClient(String name, McpServer server) {
    if (server.getCommand() == null || server.getCommand().isBlank()) {
        throw new IllegalArgumentException("stdio传输类型需要配置启动命令");
    }
    String[] parts = server.getCommand().trim().split("\\s+");
    String command = parts[0];
    List<String> args = parts.length > 1
            ? java.util.Arrays.asList(parts).subList(1, parts.length)
            : List.of();

    Map<String, String> env = parseJsonMap(server.getEnvVars());

    // 使用 AgentScope McpClientBuilder 构建 stdio 客户端
    if (env != null && !env.isEmpty()) {
        return McpClientBuilder.create(name)
                .stdioTransport(command, args, env)
                .timeout(Duration.ofMillis(
                        server.getTimeoutMs() != null ? server.getTimeoutMs() : 30000))
                .buildSync();
    }
    return McpClientBuilder.create(name)
            .stdioTransport(command, args.toArray(new String[0]))
            .timeout(Duration.ofMillis(
                    server.getTimeoutMs() != null ? server.getTimeoutMs() : 30000))
            .buildSync();
}
```

关键行为：
- 命令按空格切分为 `command[]` + `args[]`
- AgentScope McpClientBuilder 代理 Spring AI MCP SDK 创建 `StdioClientTransport`
- 子进程由 SDK 内部通过 `ProcessBuilder` 启动，标准 I/O 管道自动连接
- 支持自定义环境变量注入

### 5.2 子进程生命周期

| 阶段 | 行为 |
|------|------|
| 初始化 | `getOrCreateClient()` → `buildStdioClient()` → `ProcessBuilder.start()` |
| 工具调用 | `client.callTool(name, args).block()` → MCP JSON-RPC over stdin/stdout |
| 空闲超时 | AgentScope 内部无内置空闲回收，依赖调用方管理 |
| 应用关闭 | `@PreDestroy destroyAll()` → `client.close()` → `process.destroy()` |
| 异常退出 | 下次调用时 `getOrCreateClient()` `computeIfAbsent` 不命中 → 抛出异常 → 调用方重建 |

设计决策：**不复用 stdio 子进程**。每个 `serverId` 只维护一个 `McpClientWrapper` 实例，子进程随客户端创建而启动、随关闭而终止。这与 Streamable HTTP 共用的 `clientCache` 一致。

### 5.3 传输协议路由

```java
private McpClientWrapper buildClient(McpServer server) {
    String type = server.getTransportType() != null ? server.getTransportType() : "sse";
    return switch (type) {
        case "stdio" -> buildStdioClient(clientName, server);
        case "sse" -> buildSseClient(clientName, server);
        case "streamable_http" -> buildStreamableHttpClient(clientName, server);
        default -> throw new IllegalArgumentException("未知传输类型: " + type);
    };
}
```

三种传输协议统一由 `buildClient()` 根据 `transport_type` 分发，对上层调用方（`McpToolEngine`）完全透明。

## 6. 前端实现

### 6.1 配置方式设计：向导 + JSON 双模式

MCP Server 的配置本质上只有 `command + args + env` 三个字段，没有复杂的业务逻辑。当前主流客户端清一色选择 JSON 配置而非向导：

| 客户端 | 配置方式 | 示例 |
|--------|---------|------|
| Claude Desktop | JSON | `mcpServers.filesystem = {command, args}` |
| Cline (VS Code) | JSON | `mcpServers.filesystem = {command, args}` |
| Continue | JSON | `mcpServers.filesystem = {command, args}` |
| Cursor | JSON | `mcpServers.filesystem = {command, args}` |
| Open WebUI | 向导 | 表单分步填写 |

**为什么 JSON 更流行：**

1. **目标用户是开发者** — MCP Server 的受众天然是开发者，JSON 一眼看完所有字段，比在 3-4 个输入框里逐个填写高效得多。开发者习惯从 README 复制一行命令直接粘贴
2. **可分享、可版本控制** — JSON 可以贴到 GitHub Issue / PR / Chat 里："这是我的配置"。向导方式需要截多个图
3. **MCP 生态标准** — 社区围绕 `claude_desktop_config.json` 形成了配置分享文化，几乎所有 MCP Server 的安装文档都直接提供 JSON 片段
4. **配置结构简单** — 就是 `command + args + env`，不需要分步引导。向导的每一步都只有一个输入框，反而增加了不必要的交互

**为什么仍需向导：**

| 场景 | 说明 |
|------|------|
| 非技术用户 | 不知道什么是 JSON，需要表单引导 |
| 系统内置插件（pyhost/jhost） | 后端自动创建 mcp_server 记录，不需要用户配置命令 |
| HTTP 远程服务（SSE/Streamable HTTP） | 字段较多（地址、认证、限流），向导可分组展示 |
| 配置字段有业务含义 | 如"超时时间"需要解释单位、默认值、推荐值 |

**决策：LiteKnow 两者都支持**，类似 Kubernetes 的 `kubectl run`（命令式/向导」 vs YAML（声明式/JSON）。具体表现为添加服务时默认展示向导，右上角提供"JSON 模式"切换按钮。

### 6.2 向导模式（McpAddServiceSection）

传输协议选择增加 `stdio`：

```
传输协议: [● SSE（远程服务） ○ Streamable HTTP ○ stdio（本地进程 — npx/uvx/pip）]
```

选择 stdio 时，连接配置区域切换为：

```
┌─ 本地进程配置 ───────────────────────────────────┐
│ 启动命令 *                                       │
│ ┌──────────────────────────────────────────────┐ │
│ │ npx -y @modelcontextprotocol/server-filesystem│ │
│ └──────────────────────────────────────────────┘ │
│ 支持 npx、uvx、pip 等命令                        │
│                                                  │
│ 工作目录                                         │
│ ┌──────────────────────────────────────────────┐ │
│ │ /home/user/project                           │ │
│ └──────────────────────────────────────────────┘ │
│                                                  │
│ 环境变量（JSON）                                  │
│ ┌──────────────────────────────────────────────┐ │
│ │ {"API_KEY":"sk-xxx"}                         │ │
│ └──────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────┘
```

### 6.3 JSON 编辑器模式

右上角 "JSON 模式" 切换后，向导表单折叠为一个 JSON 编辑器：

```
┌─ 添加 MCP 服务 ─── [⚡向导模式] [●JSON模式] ───┐
│                                                   │
│ ┌───────────────────────────────────────────────┐ │
│ │ {                                              │ │
│ │   "name": "文件系统",                          │ │
│ │   "transportType": "stdio",                    │ │
│ │   "command": "npx",                            │ │
│ │   "args": ["-y", "@modelcontextprotocol/       │ │
│ │     server-filesystem", "/tmp"],               │ │
│ │   "env": {                                     │ │
│ │     "API_KEY": "sk-xxx"                        │ │
│ │   },                                           │ │
│ │   "timeoutMs": 30000                           │ │
│ │ }                                              │ │
│ └───────────────────────────────────────────────┘ │
│                                                   │
│  [测试连接]         [创建服务]                      │
└───────────────────────────────────────────────────┘
```

**JSON 结构与社区标准对齐：**

```json
{
  "name": "文件系统",
  "description": "本地文件读写服务",
  "transportType": "stdio",
  "command": "npx",
  "args": ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"],
  "env": {
    "API_KEY": "sk-xxx"
  },
  "timeoutMs": 30000
}
```

**双模式同步：** 向导模式下填写的内容实时映射为 JSON 预览，反之亦然。切换模式时数据不丢失。

```typescript
// 两种模式共享同一份 form state
const [editMode, setEditMode] = useState<'wizard' | 'json'>('wizard');
const [form, setForm] = useState({...});

// jsonValue 由 form 序列化/反序列化得来，始终保持同步
const jsonValue = useMemo(() => JSON.stringify(toJsonFormat(form), null, 2), [form]);
```

### 6.4 服务卡片展示

服务卡片顶部显示 `stdio` 标签，与服务 URL 不同，stdio 模式展示启动命令摘要：

```
┌─ 我的文件系统 ───────────────────┐
│ npx -y ...filesystem /tmp  stdio │
│ 运行中                           │
│ 命令行: npx -y @model...         │
└──────────────────────────────────┘
```

### 6.5 类型定义

```typescript
// mcp.ts
export interface McpServer {
  transportType: 'stdio' | 'sse' | 'streamable_http';
  command?: string;
  args?: string[];
  workingDir?: string;
  envVars?: string;
  // ... 其余字段
}

/** JSON 编辑器模式下与社区标准对齐的结构 */
export interface McpServerJsonConfig {
  name: string;
  description?: string;
  transportType: 'stdio' | 'sse' | 'streamable_http';
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  serverUrl?: string;
  authType?: string;
  authConfig?: string;
  timeoutMs?: number;
}
```

## 7. 使用流程

### 7.1 向导模式流程（适合新手 / 非技术用户）

```
用户点击"添加服务"
  → 选择"stdio（本地进程 — npx/uvx/pip）"
  → 填写"启动命令":
    - 可直接粘贴 npx 命令: npx -y @modelcontextprotocol/server-filesystem /tmp
    - 或 uvx 命令: uvx mcp-server-git --repository /path/to/repo
  → 可选"工作目录"和"环境变量"
  → 点击"测试连接"（先 initialize 验证子进程可启动）
  → 点击"创建服务"
    → 后端 INSERT mcp_server (transport_type='stdio', command='...')
    → 调用 syncTools() → 子进程启动 → tools/list 获取工具列表
    → 写入 mcp_my_tool
  → 完成后可在"可使用的工具"中看到该 Server 提供的工具
```

### 7.2 JSON 模式流程（适合开发者 / 配置迁移）

```
用户从社区 README 复制 JSON 配置：
  {
    "command": "npx",
    "args": ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"]
  }

  → 点击"添加服务" → 切换到 JSON 模式
  → 粘贴 JSON（或直接粘贴一行命令到编辑器自动解析）
  → 编辑器自动补全 name、transportType 等字段
  → 点击"测试连接"
  → 点击"创建服务"
```

**从一行命令到配置的自动补全：**

用户直接粘贴 `npx -y @modelcontextprotocol/server-filesystem /tmp` 到 JSON 编辑器时，前端自动解析为结构化配置：

```typescript
function parseCommandLine(input: string): Partial<McpServerJsonConfig> {
  const parts = input.trim().split(/\s+/);
  return {
    command: parts[0],
    args: parts.slice(1),
  };
}
```

这与社区 UX 一致 —— 用户在任何 MCP Server 的 README 上看到的都是 `npx ...` 或 `uvx ...` 一行命令，复制粘贴即可，不需要理解字段结构。

## 8. 注意事项

### 8.1 进程管理

| 问题 | 影响 | 处理方式 |
|------|------|---------|
| 子进程不退出 | 资源泄漏 | 后端 `@PreDestroy` 关闭所有客户端；每 serverId 单实例不重复创建 |
| 子进程崩溃 | 下次调用报错 | 调用方捕获异常后需显式 `destroyClient()` 重建 |
| 僵尸进程 | 系统资源占用 | 依赖 JVM 退出时操作系统回收，Java Process.destroy() 发送 SIGTERM |
| 多用户共享 | 进程隔离 | 每个 `serverId` 一个独立子进程，不跨用户复用 |

### 8.2 安全

- 启动命令由管理员配置，视为可信输入
- 工作目录限制在系统允许范围内
- 环境变量可包含敏感信息，需加密存储（与 `auth_config` 一致）
- npx/uvx 首次运行会下载包，需确保后端服务器有外网访问权限（或预装包）

### 8.3 适用限制

| 场景 | 建议 |
|------|------|
| 开发者本机 / 演示环境 | stdio 最便捷，无需端口管理 |
| 生产环境多用户 | 建议将 stdio Server 封装为 Streamable HTTP 服务独立部署 |
| 需要高可用 | 走 Streamable HTTP + 负载均衡 |
| Agent 需频繁调用 | stdio 进程常驻，性能与 HTTP 相当（同进程内 IPC） |
