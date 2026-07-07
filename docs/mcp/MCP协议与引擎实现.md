# MCP工具模块 — 协议与引擎实现

> 本文档包含数据模型定义、MCP协议通信层实现、工具引擎核心设计以及API接口规范。
> 配套文档：[架构总览](MCP架构总览.md) · [集成设计](MCP集成设计.md) · [插件市场详细设计](MCP插件市场详细设计.md)

---

## 一、数据模型设计

### 1.1 mcp_server（MCP服务实例）

```sql
CREATE TABLE mcp_server (
    id              BIGINT       PRIMARY KEY AUTO_INCREMENT,
    name            VARCHAR(100) NOT NULL COMMENT '服务名称',
    description     TEXT                  COMMENT '服务描述',
    version         VARCHAR(20)           COMMENT '版本号',
    
    -- 传输协议：stdio / sse
    transport_type  VARCHAR(10)  NOT NULL DEFAULT 'sse' COMMENT '传输协议类型',
    
    -- stdio 配置
    command         VARCHAR(500)          COMMENT 'stdio启动命令（如：python mcp_server.py）',
    working_dir     VARCHAR(500)          COMMENT '工作目录',
    env_vars        TEXT                  COMMENT '环境变量（JSON格式，如 {"API_KEY":"xxx"}）',
    
    -- SSE 配置
    server_url      VARCHAR(500)          COMMENT 'SSE服务地址（如 http://192.168.1.100:8000/mcp）',
    health_check_url VARCHAR(500)         COMMENT '健康检查地址',
    
    -- 认证配置
    auth_type       VARCHAR(20)  DEFAULT 'none' COMMENT '认证类型：none/api_key/basic/bearer/oauth2',
    auth_config     TEXT                  COMMENT '认证配置（JSON格式，密钥加密存储）',
    
    -- 状态管理
    status          VARCHAR(20)  DEFAULT 'stopped' COMMENT '运行状态：running/stopped/error',
    error_message   TEXT                  COMMENT '最近错误信息',
    last_heartbeat  DATETIME              COMMENT '最近心跳时间',
    
    -- 权限分层
    category        VARCHAR(50)           COMMENT '分类：通用办公/生产制造/财税合规/系统集成/数据处理/AI增强',
    visibility      VARCHAR(20)  DEFAULT 'private' COMMENT '可见范围：private/public',
    allowed_agents  TEXT                  COMMENT '允许调用的Agent ID列表（逗号分隔，空=全部允许）',
    allowed_users   TEXT                  COMMENT '允许调用的用户ID列表（逗号分隔，空=全部允许）',
    
    -- 调控制
    rate_limit      INT          DEFAULT 0    COMMENT '每秒最大调用次数（0=不限制）',
    timeout_ms      INT          DEFAULT 30000 COMMENT '超时时间（毫秒）',
    retry_count     INT          DEFAULT 0    COMMENT '失败重试次数',
    retry_interval  INT          DEFAULT 1000  COMMENT '重试间隔（毫秒）',
    
    -- 市场信息
    is_system       TINYINT      DEFAULT 0    COMMENT '是否系统预制',
    icon            VARCHAR(100)              COMMENT '图标',
    tags            VARCHAR(500)              COMMENT '标签（逗号分隔）',
    
    -- 来源
    source_type     VARCHAR(20)  DEFAULT 'native' COMMENT '来源类型：native/connector/openapi',
    source_id       VARCHAR(100)             COMMENT '来源ID（connector_id / openapi_doc_id）',
    connector_id    BIGINT                   COMMENT '关联的企业联接器ID',
    
    -- 元信息
    created_by      BIGINT                   COMMENT '创建者',
    created_at      DATETIME     DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    UNIQUE KEY idx_server_name (name, created_by),
    KEY idx_status (status),
    KEY idx_category (category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='MCP服务实例表';
```

### 1.2 mcp_tool（工具定义）

```sql
CREATE TABLE mcp_tool (
    id              BIGINT       PRIMARY KEY AUTO_INCREMENT,
    server_id       BIGINT       NOT NULL COMMENT '所属MCP Server ID',
    name            VARCHAR(100) NOT NULL COMMENT '工具名称（MCP tool name）',
    description     TEXT                  COMMENT '工具描述',
    
    -- 参数模式（JSON Schema格式）
    input_schema    TEXT         NOT NULL COMMENT '输入参数JSON Schema',
    output_schema   TEXT                  COMMENT '输出结果JSON Schema（可选）',
    
    -- 用于前端展示
    example_params  TEXT                  COMMENT '示例参数（JSON）',
    example_response TEXT                 COMMENT '示例响应（JSON）',
    
    -- 分类与搜索
    category        VARCHAR(50)           COMMENT '工具分类',
    tags            VARCHAR(500)          COMMENT '标签',
    
    -- 启用状态
    is_enabled      TINYINT      DEFAULT 1 COMMENT '是否启用',
    
    created_at      DATETIME     DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    UNIQUE KEY idx_server_tool (server_id, name),
    KEY idx_name (name),
    KEY idx_category (category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='MCP工具定义表';
```

### 1.3 mcp_call_log（工具调用日志）

```sql
CREATE TABLE mcp_call_log (
    id              BIGINT       PRIMARY KEY AUTO_INCREMENT,
    server_id       BIGINT       NOT NULL COMMENT '调用的MCP Server ID',
    tool_name       VARCHAR(100) NOT NULL COMMENT '调用的工具名称',
    caller_type     VARCHAR(20)  NOT NULL COMMENT '调用方类型：agent/workflow/api/test',
    caller_id       VARCHAR(100)           COMMENT '调用方ID（Agent ID / Workflow ID / 用户ID）',
    caller_name     VARCHAR(200)           COMMENT '调用方名称（冗余，便于查询）',
    
    -- 请求信息
    request_params  TEXT         NOT NULL COMMENT '请求参数（JSON）',
    request_time    DATETIME     NOT NULL COMMENT '发起时间',
    
    -- 响应信息
    response_status VARCHAR(20)  NOT NULL DEFAULT 'pending' COMMENT '状态：pending/success/error/timeout',
    response_data   LONGTEXT              COMMENT '响应数据（JSON）',
    error_message   TEXT                  COMMENT '错误信息',
    duration_ms     INT                   COMMENT '耗时（毫秒）',
    
    -- 上下文
    conversation_id VARCHAR(100)           COMMENT '关联会话ID（Agent对话链路追踪）',
    trace_id        VARCHAR(100)           COMMENT '全链路追踪ID',
    
    created_at      DATETIME     DEFAULT CURRENT_TIMESTAMP,
    
    KEY idx_server_id (server_id),
    KEY idx_tool_name (tool_name),
    KEY idx_caller_type (caller_type, caller_id),
    KEY idx_response_status (response_status),
    KEY idx_request_time (request_time),
    KEY idx_conversation_id (conversation_id),
    KEY idx_trace_id (trace_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='MCP工具调用日志表';
```

### 1.4 mcp_agent_binding（Agent-工具绑定关系）

```sql
CREATE TABLE mcp_agent_binding (
    id              BIGINT       PRIMARY KEY AUTO_INCREMENT,
    agent_id        BIGINT       NOT NULL COMMENT 'Agent ID',
    server_id       BIGINT       NOT NULL COMMENT 'MCP Server ID',
    tool_ids        TEXT                  COMMENT '该Agent可用的Tool ID列表（逗号分隔，空=全部可用）',
    is_enabled      TINYINT      DEFAULT 1 COMMENT '是否启用',
    created_at      DATETIME     DEFAULT CURRENT_TIMESTAMP,
    
    UNIQUE KEY idx_agent_server (agent_id, server_id),
    KEY idx_agent_id (agent_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Agent-MCP工具绑定关系表';
```

### 1.5 mcp_connector_mapping（MCP-企业联接器映射）

```sql
CREATE TABLE mcp_connector_mapping (
    id              BIGINT       PRIMARY KEY AUTO_INCREMENT,
    server_id       BIGINT       NOT NULL COMMENT 'MCP Server ID',
    connector_id    BIGINT       NOT NULL COMMENT '企业联接器ID',
    tool_to_action  TEXT                  COMMENT '工具到联接器操作的映射规则（JSON格式）',
    auto_sync       TINYINT      DEFAULT 1 COMMENT '是否自动同步工具定义',
    created_at      DATETIME     DEFAULT CURRENT_TIMESTAMP,
    
    UNIQUE KEY idx_server_connector (server_id, connector_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='MCP-企业联接器映射表';
```

### 1.6 数据关系总览

```
mcp_server (1) ──── (N) mcp_tool
    │                       │
    │                       │
    ├── mcp_call_log        │
    │                       │
    └── mcp_agent_binding ──┘
         │
         └── ai_agent
```

---

## 二、MCP协议通信层设计

### 2.1 MCP协议实现

MCP协议基于JSON-RPC 2.0，核心交互流程：

```
Client                          Server
  │                                │
  │── initialize  ────────────────►│
  │◄── initialized ─────────────── │
  │                                │
  │── tools/list  ────────────────►│
  │◄── tools/list response ─────── │
  │                                │
  │── tools/call {"name":"xxx",   │
  │    "arguments":{...}} ────────►│
  │◄── tools/call response ─────── │
  │                                │
  │── notifications/initialized ──►│
```

### 2.2 Transport实现（基于 Spring AI）

Spring AI 已内置 MCP 协议传输层，Engine 侧无需手写 JSON-RPC 解析。

#### stdio传输（本地 MCP Server）

使用 `StdioClientTransport`：

```java
// Spring AI StdioClientTransport — 替代手写的 StdioTransport + JSON-RPC 解析
import org.springframework.ai.mcp.client.McpClient;
import org.springframework.ai.mcp.client.transport.StdioClientTransport;

public McpClient createStdioClient(String command, String workingDir, Map<String, String> envVars) {
    ProcessBuilder pb = new ProcessBuilder(command.split("\\s+"));
    pb.directory(new File(workingDir));
    pb.environment().putAll(envVars);

    var transport = new StdioClientTransport(pb.start());
    McpClient client = McpClient.sync(transport).build();
    client.initialize();
    return client;
}
```

`StdioClientTransport` 自动处理：
- stdin/stdout JSON-RPC 消息读写
- 请求-响应的关联匹配
- 进程生命周期管理

#### SSE传输（远程 MCP Server）

使用 `WebFluxSseClientTransport`（替代手写 `SseTransport` + `OkHttpClient`）：

```java
import org.springframework.ai.mcp.client.transport.WebFluxSseClientTransport;
import org.springframework.web.reactive.function.client.WebClient;

// Spring Boot 自动配置 WebClient.Builder
var transport = new WebFluxSseClientTransport(
    WebClient.builder().baseUrl("http://192.168.1.100:8000/mcp"));
McpClient client = McpClient.sync(transport).build();
client.initialize();
```

`WebFluxSseClientTransport` 自动处理：
- SSE 长连接建立与自动重连
- JSON-RPC 消息双向收发
- 请求-响应的关联匹配

### 2.3 MCP Client 管理（Engine 侧封装）

Engine 需要管理多个 MCP Server 连接，通过 `McpClientManager` 统一管理连接生命周期：

```java
import org.springframework.ai.mcp.client.McpClient;
import org.springframework.ai.mcp.client.transport.StdioClientTransport;
import org.springframework.ai.mcp.client.transport.WebFluxSseClientTransport;
import org.springframework.ai.mcp.spec.McpSchema.CallToolResult;
import org.springframework.ai.mcp.spec.McpSchema.ToolDefinition;

@Component
public class McpClientManager {

    private final Map<Long, McpClient> clientCache = new ConcurrentHashMap<>();

    public McpClient getOrCreateClient(McpServerConfig config) {
        return clientCache.computeIfAbsent(config.getId(), id -> {
            var transport = createTransport(config);
            McpClient client = McpClient.sync(transport).build();
            client.initialize();
            return client;
        });
    }

    private McpTransport createTransport(McpServerConfig config) {
        return switch (config.getTransportType()) {
            case "stdio" -> new StdioClientTransport(buildProcess(config));
            case "sse"   -> new WebFluxSseClientTransport(
                WebClient.builder().baseUrl(config.getServerUrl()));
            default -> throw new IllegalArgumentException("未知传输类型: " + config.getTransportType());
        };
    }

    public List<ToolDefinition> listTools(Long serverId) {
        return getOrCreateClient(serverConfig(serverId)).listTools();
    }

    public CallToolResult callTool(Long serverId, String toolName, Map<String, Object> args) {
        return getOrCreateClient(serverConfig(serverId)).callTool(toolName, args);
    }

    private Process buildProcess(McpServerConfig config) { /* ... */ }
}
```

**不再需要自定义类型**（Spring AI 已提供标准实现）：

| 自定义类型 | 替换为 Spring AI 类型 |
|-----------|----------------------|
| `McpClient` 接口 | `org.springframework.ai.mcp.client.McpClient` |
| `McpToolDefinition` | `org.springframework.ai.mcp.spec.McpSchema.ToolDefinition` |
| `McpCallResult` | `org.springframework.ai.mcp.spec.McpSchema.CallToolResult` |
| `StdioTransport` / `SseTransport` | `StdioClientTransport` / `WebFluxSseClientTransport` |
| `McpException` | 框架内置异常体系 |

---

## 三、MCP工具引擎设计

### 3.1 核心调用流程

```
Agent/Workflow 发起工具调用请求
        │
        ▼
  ① MCP Engine 接收请求
        │
        ▼
  ② 参数校验（根据input_schema校验入参）
        │
        ▼
  ③ 权限校验（检查调用方是否有该工具权限）
        │
        ▼
  ④ 限流检查（rate_limit）
        │
        ▼
  ⑤ 查找目标MCP Server
        │
        ▼
  ⑥ Transport层发送请求（stdio/SSE）
        │
        ▼
  ⑦ 接收响应 + 超时控制
        │
        ▼
  ⑧ 重试逻辑（失败时可配置重试）
        │
        ▼
  ⑨ 结果解析 + 格式标准化
        │
        ▼
  ⑩ 记录调用日志 → 返回结果
```

### 3.2 核心服务接口

```java
@Service
public class McpToolService {

    public List<McpToolVO> listAvailableTools(Long agentId) { /* ... */ }

    public McpCallResultVO callTool(McpCallRequest request) { /* ... */ }

    public List<McpCallResultVO> batchCallTools(List<McpCallRequest> requests) { /* ... */ }

    public McpCallResultVO testCall(McpCallRequest request) { /* ... */ }

    public PageResult<McpCallLogVO> queryCallLogs(McpCallLogQuery query) { /* ... */ }

    public McpStatisticVO getStatistic(String timeRange) { /* ... */ }
}
```

### 3.3 工具发现与缓存

**方式一：自动发现（MCP Server tools/list）**
```
1. MCP Server注册/启动时
2. Engine发送 tools/list JSON-RPC请求
3. 解析响应，将工具定义写入 mcp_tool 表
4. 定时同步（如每5分钟），检测工具变更
```

**方式二：手动注册（适用于OpenAPI转换场景）**
```
1. 用户在控制台导入OpenAPI文档
2. 系统自动解析 path/operation → MCP tool
3. 用户校验参数映射规则
4. 保存到 mcp_server + mcp_tool
```

**缓存策略**：
- 工具定义缓存到Redis（key: `mcp:tools:{serverId}`）
- 缓存 TTL = 300s
- 调用时先查缓存，miss 时从库加载并回填

---

## 四、OpenAPI转MCP工具设计

### 4.1 转换流程

```
用户输入OpenAPI 3.0 JSON/YAML
        │
        ▼
① 解析文档 → 提取server url、paths、components
        │
        ▼
② 每个path+operation → 一个MCP tool
   tool name = operationId (或 method+path 驼峰)
   description = operation summary/description
   inputSchema = 自动从 parameters + requestBody 生成 JSON Schema
        │
        ▼
③ 生成MCP Server配置
   transportType = sse
   serverUrl = 从 OpenAPI servers[0].url
   authType = 从 security schema 识别
        │
        ▼
④ 用户校验映射规则 → 保存到 mcp_server + mcp_tool
```

### 4.2 参数映射规则

| OpenAPI定义 | MCP Tool inputSchema映射 |
|-------------|-------------------------|
| path参数 /users/{id} → `id` | `{"type": "object", "properties": {"id": {"type": "string"}}}` |
| query参数 ?page=1&size=20 | properties中对应字段 |
| header参数 X-API-KEY | properties中对应字段 |
| requestBody application/json | 直接映射为properties |
| 嵌套对象定义($ref) | 递归解析components -> 展平为完整schema |

---

## 五、API设计

### 5.1 MCP Server管理

```java
POST   /api/v1/mcp/server                              // 注册MCP服务
PUT    /api/v1/mcp/server/{serverId}                    // 更新MCP服务
DELETE /api/v1/mcp/server/{serverId}                    // 删除MCP服务
GET    /api/v1/mcp/server/{serverId}                    // 获取服务详情
GET    /api/v1/mcp/server?page=&size=&category=&status= // 分页查询
POST   /api/v1/mcp/server/{serverId}/start              // 启动服务
POST   /api/v1/mcp/server/{serverId}/stop               // 停止服务
GET    /api/v1/mcp/server/{serverId}/status             // 获取服务状态
POST   /api/v1/mcp/server/{serverId}/sync-tools         // 同步工具定义
POST   /api/v1/mcp/server/{serverId}/test-connection    // 测试连接
```

### 5.2 MCP工具调用

```java
POST   /api/v1/mcp/tool/call                            // 调用工具
POST   /api/v1/mcp/tool/batch-call                      // 批量调用工具
POST   /api/v1/mcp/tool/test-call                       // 测试调用
GET    /api/v1/mcp/tool/available?agentId=xxx           // Agent可用工具列表
```

### 5.3 调用日志与统计

```java
GET    /api/v1/mcp/log?page=&size=&status=&startTime=   // 查询调用日志
GET    /api/v1/mcp/log/{logId}                          // 调用详情
GET    /api/v1/mcp/statistic?timeRange=7d               // 调用统计
GET    /api/v1/mcp/log/export?startTime=&endTime=       // 导出日志
```

### 5.4 Agent绑定管理

```java
POST   /api/v1/mcp/binding                              // 绑定Agent与MCP Server
DELETE /api/v1/mcp/binding/{bindingId}                  // 解绑
PUT    /api/v1/mcp/binding/{bindingId}                  // 更新绑定
GET    /api/v1/mcp/binding?agentId=xxx                  // 查询绑定关系
```
