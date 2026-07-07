# MCP工具模块 — 集成设计

> 本文档涵盖MCP与智能体、工作流、企业联接器的集成设计，以及不同LLM模型的兼容方案。
> 配套文档：[架构总览](MCP架构总览.md) · [协议与引擎实现](MCP协议与引擎实现.md) · [插件市场详细设计](MCP插件市场详细设计.md)

---

## 一、智能体集成设计

### 1.1 System Prompt注入

Agent调用LLM时，将可用工具列表注入system prompt，格式：

```
你可以在需要时调用以下MCP工具获取实时数据或执行操作：

工具列表：
1. 工具名称: getSalesReport
   描述: 查询销售报表，支持按月份和区域筛选
   参数: {"month": "字符串，格式YYYY-MM", "region": "字符串，区域名称"}
   
2. 工具名称: getInventoryStatus
   描述: 查询库存状态
   参数: {"sku": "字符串，商品编码"}

调用规则：
- 当用户询问需要实时数据时，优先使用工具
- 调用格式：__MCP_CALL__:{"serverId":1,"toolName":"xxx","arguments":{...}}
- 等待工具返回结果后，再组织回答
```

### 1.2 AgentService调用MCP工具

```java
public AiAgentCallResult callAgent(Long agentId, String userMessage) {
    // 1. 获取Agent信息及其绑定的MCP工具
    AiAgent agent = agentMapper.selectById(agentId);
    List<McpToolVO> tools = mcpToolService.listAvailableTools(agentId);
    
    // 2. 构建包含工具列表的Prompt
    String systemPrompt = buildPromptWithTools(agent.getPromptTemplate(), tools);
    
    // 3. 调用LLM
    String llmResponse = llmService.chat(systemPrompt, conversationHistory, userMessage);
    
    // 4. 解析LLM响应，检查是否有工具调用
    List<McpCallRequest> toolCalls = parseMcpCalls(llmResponse);
    
    // 5. 执行工具调用
    List<McpCallResultVO> results = new ArrayList<>();
    for (McpCallRequest call : toolCalls) {
        McpCallResultVO result = mcpToolService.callTool(call);
        results.add(result);
    }
    
    // 6. 如果有工具调用结果，将结果回传给LLM生成最终回答
    if (!results.isEmpty()) {
        String finalPrompt = buildFinalPromptWithResults(systemPrompt, results);
        llmResponse = llmService.chat(finalPrompt, conversationHistory, userMessage);
    }
    
    // 7. 返回结果（包含工具调用记录）
    return buildResult(llmResponse, results);
}
```

### 1.3 Agent与MCP工具联动（完整链路）

```
① User: "查询上个月的销售数据"
        │
        ▼
② Agent（LLM）分析用户意图
   → 识别需要调用工具
   → 从 McpToolService.listAvailableTools(agentId) 获取可用工具列表
        │
        ▼
③ Agent 判断应调用 getSalesReport 工具
   → LLM 自行组装参数 {"month": "2026-05", "region": "全部"}
        │
        ▼
④ Agent 调用 McpToolService.callTool(...)
        │
        ▼
⑤ MCP Engine 执行调用
   → 返回结构化结果
        │
        ▼
⑥ Agent 收到工具结果
   → 将结果组合到回答中
   → 返回给用户
```

**关键设计要点**：
- 工具列表作为system prompt的一部分注入Agent上下文
- 工具的描述质量直接影响LLM能否正确选择工具
- 参数schema的清晰度影响LLM能否组装正确的参数
- 需要在System Prompt中描述工具的调用规则和约束

---

## 二、工作流集成设计

### 2.1 MCP工具节点

在工作流编排中新增"MCP工具调用"节点类型：

```
节点类型: mcp-tool
配置属性:
  - serverId: 选择MCP Server
  - toolName: 选择该Server下的工具
  - parameters: 固定值/上游变量引用/表达式
  - resultMapping: 结果变量映射
  - timeout: 超时时间
  - retryOnFailure: 失败是否重试
```

### 2.2 触发类型：MCP回调

```json
{
  "triggerType": "mcp_callback",
  "config": {
    "serverId": 1,
    "toolName": "qualityCheck",
    "resultFilter": {
      "status": "failed"
    }
  }
}
```

---

## 三、MCP与企业联接器的关系及联合设计

### 3.1 定位差异

企业联接器（Enterprise Connector）解决"最后一公里"连接，MCP提供AI与工具的标准化交互协议。联接器是"管道"，MCP是"水龙头"。

| 维度 | 企业联接器（Connector） | MCP工具模块 |
|------|------------------------|-------------|
| **定位** | 系统集成层 | 协议执行层 |
| **关注点** | 与外部系统的连接、认证、数据同步 | 工具的发现、调用、结果解析、编排 |
| **核心能力** | 多协议适配（LDAP/JDBC/HTTP/OAuth2） | MCP协议通信、JSON-RPC调度、参数校验 |
| **输出** | 连接实例、同步任务、连接状态 | 工具定义、调用结果、调用日志 |
| **协议范围** | 具体系统协议 | 统一MCP协议（JSON-RPC 2.0） |

### 3.2 联合架构

```
AI Agent / 工作流
    │  tools/call
    ▼
MCP工具引擎（Engine）
    │  MCP协议转发
    ▼
MCP协议通信层（Transport）
    │  HTTP/gRPC
    ▼
企业联接器（Connector Layer）
    ├── 数据库联接器 → JDBC → MySQL/Postgres
    ├── LDAP联接器   → JNDI  → LDAP Server
    ├── API联接器    → HTTP  → ERP/CRM API
    ├── IM联接器     → SDK   → 微信/钉钉/飞书
    └── 知识库联接器  → gRPC  → Milvus/ES
```

### 3.3 Connector类型→MCP工具映射

| Connector类型 | MCP工具 | 工具名称示例 |
|--------------|---------|-------------|
| 数据库 | SQL查询工具 | `db_query` / `db_execute` |
| API | HTTP调用工具 | `api_request` |
| LDAP | 组织查询工具 | `ldap_search_user` / `ldap_list_dept` |
| 微信 | 通讯录/消息工具 | `wechat_send_msg` / `wechat_search_contact` |
| 钉钉 | 通讯录/消息工具 | `dingtalk_send_msg` / `dingtalk_search_dept` |
| 飞书 | 通讯录/消息工具 | `feishu_send_msg` / `feishu_search_user` |
| 知识库 | 知识检索工具 | `knowledge_retrieve` / `knowledge_search` |

### 3.4 完整调用链路示例

以"Agent查询上月销售数据"为例：Agent识别意图 → MCP Engine校验参数/鉴权/限流 → Transport转发 → Connector Adapter执行JDBC查询 → 结果原路返回 → Agent生成回答。

### 3.5 ConnectorMcpAdapter

```java
public class ConnectorMcpAdapter {
    
    private final ConnectorService connectorService;
    
    // 根据Connector类型自动生成tools/list响应
    public List<McpToolDefinition> generateToolDefinitions(EcConnector connector) {
        switch (connector.getType()) {
            case "database": return generateDatabaseTools(connector);
            case "api":      return generateApiTools(connector);
            case "ldap":     return generateLdapTools(connector);
            case "wechat":
            case "dingtalk":
            case "feishu":   return generateImTools(connector);
            case "knowledge":return generateKnowledgeTools(connector);
            default: return Collections.emptyList();
        }
    }
}
```

**4个复用点**：
1. 连接配置 — MCP Server引用Connector的config
2. 连接测试 — MCP healthCheck委托给Connector的testConnection
3. 认证体系 — 复用Connector的加密存储方案
4. 错误处理 — 复用Connector的超时重连机制

---

## 四、LLM模型兼容与网络拓扑设计

### 4.1 MCP是应用层协议

MCP工具调用不是模型内部能力，而是**应用层的编排协议**。模型只负责决定调用哪个工具、传什么参数，实际执行由MCP Engine在私有网络内完成。

### 4.2 网络拓扑

```
                   云API大模型（GPT-4/Claude/DeepSeek 等）
                         ↑  HTTPS 出站（仅文本通信）
                         │  ① 发工具定义
                         │  ② 收 tool_call
                         │  ③ 发工具执行结果
                         │  ④ 收最终回答
                         ↑
┌────────────────────────┴────────────────────────┐
│            LiteKnow 服务器（私有网络）               │
│  MCP Engine —— 全部工具执行在内网完成               │
│   ├── 数据库查询 → JDBC 内网直连                   │
│   ├── 通讯录查询 → LDAP 内网直连                   │
│   ├── 知识库检索 → Milvus/ES 内网直连              │
│   └── 通知发送 → SMTP/Webhook 由内网发起出站        │
└─────────────────────────────────────────────────┘
```

**关键结论**：云API全程不需要访问内网。它只接收文本格式的工具定义和调用结果，不参与实际执行。所有MCP工具在私有网络内完成调用，不存在"云到私网不通"的问题。

### 4.3 LLM工具调用适配器

```java
@Component
public class LlmToolAdapter {

    // OpenAI Function Calling 格式
    public List<FunctionDefinition> toOpenAiFormat(List<McpToolVO> mcpTools) {
        return mcpTools.stream().map(tool -> {
            FunctionDefinition fn = new FunctionDefinition();
            fn.setName(tool.getName());
            fn.setDescription(tool.getDescription());
            fn.setParameters(tool.getInputSchema());
            return fn;
        }).collect(Collectors.toList());
    }

    // Anthropic Tool Use 格式
    public List<ToolDefinition> toAnthropicFormat(List<McpToolVO> mcpTools) {
        return mcpTools.stream().map(tool -> {
            ToolDefinition td = new ToolDefinition();
            td.setName(tool.getName());
            td.setDescription(tool.getDescription());
            td.setInputSchema(tool.getInputSchema());
            return td;
        }).collect(Collectors.toList());
    }

    // 本地模型 Prompt注入格式（不支持原生function calling的模型）
    public String toPromptText(List<McpToolVO> mcpTools) {
        // 拼接工具列表 + __MCP_CALL__ 格式说明
    }

    // 解析模型响应的工具调用意图
    public List<McpCallRequest> parseToolCalls(LlmProvider provider, 
                                                 String llmResponse,
                                                 List<ToolCall> openAiCalls,
                                                 List<ContentBlock> anthropicContent) {
        switch (provider) {
            case OPENAI:    return parseOpenAiToolCalls(openAiCalls);
            case ANTHROPIC: return parseAnthropicToolCalls(anthropicContent);
            case LOCAL:     return parsePromptToolCalls(llmResponse);
        }
    }
}
```

### 4.4 模型选择对比

| 维度 | 云API模型 | 本地小模型 |
|------|----------|-----------|
| 工具选择准确率 | 高（10+工具选对>90%） | 低（超过5个准确率下降） |
| 参数组装 | 能理解复杂嵌套JSON Schema | 常出现参数名幻觉 |
| 多工具协同 | 支持并行tool_calls | 只能串行调一个 |
| 工具定义容量 | 100K+上下文 | 列表太长压缩对话空间 |
| 网络要求 | 需要HTTPS出站能力 | 完全离线 |

### 4.5 敏感数据管控

```java
public class McpDataFilter {
    public enum DataLevel {
        PUBLIC,      // 可发给云端
        AGGREGATED,  // 仅发聚合结果
        SENSITIVE    // 不发云端，仅本地展示
    }
    
    public String filterResult(String toolResult, DataLevel level) {
        switch (level) {
            case AGGREGATED: return aggregateOnly(toolResult);
            case SENSITIVE:  return "【敏感数据，已获取相关信息】";
            default: return toolResult;
        }
    }
}
```

### 4.6 架构原则

1. **MCP是应用层协议** — 所有工具执行由MCP Engine完成，模型只负责决策
2. **云API只做两件事** — 收工具定义、收工具结果，不碰触内网
3. **适配器模式统一差异** — 不同LLM的tool calling格式在LlmToolAdapter层统一
4. **敏感数据可控** — 分级策略决定工具结果是否发给云端
5. **本地模型无网络依赖** — MCP Engine + 本地模型 + 本地工具全部内网闭环
