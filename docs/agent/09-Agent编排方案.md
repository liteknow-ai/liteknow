# LiteKnow Agent 编排方案

> 基于：`02-Skill落地方案（可开发交付版）` Phase 4 + `08-Tool与Skill调度决策机制` 第6章  
> 范围：Agent 编排的整体架构、三种复杂度分类、专家团队模板 + 自由 ReAct 混合模式、系统工具设计  
> 本文是 Skill 落地方案中 Agent 编排部分的独立深化文档

---

## 目录

1. [背景与问题](#一背景与问题)
2. [整体架构：三层分离](#二整体架构三层分离)
3. [任务复杂度三分法](#三任务复杂度三分法)
4. [混合编排模式：模板 + 自由 ReAct](#四混合编排模式模板--自由-react)
5. [三种编排执行器](#五三种编排执行器)
6. [万物皆工具：统一 ReAct Loop](#六万物皆工具统一-react-loop)
7. [专家团队模板系统](#七专家团队模板系统)
8. [执行流程详解](#八执行流程详解)
9. [数据库表设计](#九数据库表设计)
10. [配置文件](#十配置文件)
11. [文件修改清单](#十一文件修改清单)

---

## 一、背景与问题

### 1.1 当前架构的问题

当前 Agent 的入口是 3 路并行的，编排逻辑分散：

```
AgentController（当前）
    ├─ /api/rag/chat/agent/stream    → RAG 问答（Python service）
    ├─ /api/mcp/call-tool             → MCP 工具执行（Java McpToolEngine）
    ├─ /api/workflow/trigger          → 工作流（Java WorkflowService）
    └─ /api/agent/call                → Agent 对话（含记忆拼接，Java+Python）
```

编排逻辑有的在 Java（workflow 状态机），有的在 Python（ReAct 循环），有的在各处硬编码。导致：

- 新增一种能力（如 sub_agent 委派），要改多处代码
- 调用链路不统一，审计日志分散
- LLM 看到的工具列表和实际可用能力不完全匹配

### 1.2 解决思路

借鉴 Hermes Agent 的设计理念，做三个统一：

| 维度 | 现状 | 目标 |
|------|------|------|
| 入口统一 | 多入口分散 | 单一 ReAct Loop |
| 能力统一 | 记忆/子Agent/工具 各自独立 | 全部包装为 Tool |
| 编排统一 | 硬编码 + 散落各层 | 模板模式 + 自由模式混合 |

---

## 二、整体架构：三层分离


```
┌─────────────────────────────────────────────────────────────┐
│  Controller 层（薄层 — 仅做 HTTP 协议适配）                    │
│                                                             │
│  AgentController     # 仅保留 HTTP/SSE 入口，无业务逻辑        │
│  ExpertTeamController # 专家团队模板手动触发端点               │
└──────────────────────┬──────────────────────────────────────┘
                       ↓ 调用
┌──────────────────────┴──────────────────────────────────────┐
│  Orchestration 层（编排层 — Agent 决策核心）                   │
│                                                             │
│  ┌──────────────────────────────────────────────────────┐    │
│  │              混合入口决策                              │    │
│  │                                                      │    │
│  │  用户请求 → TeamIntentMatcher.match()                │    │
│  │              ├─ 命中模板 → TemplateExecutor          │    │
│  │              └─ 未命中   → ReActLoopExecutor         │    │
│  └──────────────────────────────────────────────────────┘    │
│                                                             │
│  ┌──────────────────┐  ┌───────────────┐                  │
│  │  TemplateExecutor  │  │ReActLoopExecutor │                  │
│  │  (确定性编排)      │  │ (自由 ReAct)     │                  │
│  │  串行/并行/depends │  │                  │                  │
│  └──────────┬─────────┘  └──────────┬─────────┘                  │
│            └─────────┬──────────┬─────────┘                            │
│                       ↓                                      │
│                SubAgentExecutor                               │
│              (统一的 sub_agent 工具执行器)                      │
└──────────────────────┬──────────────────────────────────────┘
                       ↓ 调用
┌──────────────────────┴──────────────────────────────────────┐
│  Skill + MCP 层（工具执行）                                    │
│                                                             │
│  SkillManager    # Skill 注入与分组输出                       │
│  McpToolEngine   # MCP 工具调用 + 审批拦截                    │
│  SkillScriptRunner # ProcessBuilder 脚本执行                  │
└─────────────────────────────────────────────────────────────┘
```

**分层职责**：

| 层 | 职责 | 不做什么 |
|----|------|---------|
| Controller | HTTP 参数校验、响应包装、SSE 流式推送 | 不包含业务逻辑、不直接调 LLM |
| Orchestration | Agent 决策循环、模板匹配、子 Agent 调度 | 不直接调 MCP 工具、不操作 DB |
| Skill + MCP | 工具分组注入、脚本执行、工具注册与调用 | 不决策调用哪个工具 |

---

## 三、任务复杂度三分法

根据任务的复杂程度，采用不同的执行策略：

| 复杂度 | 特征 | 执行策略 | 示例 |
|--------|------|---------|------|
| **简单** | 1-2 步工具调用，无需拆解 | 直调 McpToolEngine | 搜索知识库、查天气 |
| **中等** | 3-5 步，有顺序依赖 | sub_agent 委派（自由模式） | 写周报、分析日志 |
| **复杂** | 5+ 步，含并行分支或条件分支 | 专家团队模板 | 标书评审、故障排查 |

其中"中等"和"复杂"都会走编排层，区别在于：

- **中等** → ReActLoopExecutor（LLM 自主决定 sub_agent 调用）
- **复杂（确定场景）** → TemplateExecutor（专家团队模板）
- **复杂（不确定场景）** → ReActLoopExecutor（LLM 自主拆解）

---

## 四、混合编排模式：模板 + 自由 ReAct

### 4.1 核心思想

```
确定场景 → 走模板（确定性、可测试、低 Token 消耗）
未知场景 → 走 LLM 自由拆（灵活性、覆盖长尾）
           ↑
   两种模式底层都走同一个 sub_agent 工具机制
```

### 4.2 决策流程

```
收到用户请求
    │
    ├─ TeamIntentMatcher.match(query)
    │     ├─ 匹配到已知专家团队模板？
    │     │     ├─ 是 → TemplateExecutor.execute()
    │     │     │     ├─ 按 flow 定义的 stage 顺序调 SubAgentExecutor
    │     │     │     ├─ 子 Agent 的 role/profile/tools 由模板定义
    │     │     │     ├─ 支持串行/并行阶段编排
    │     │     │     └─ 执行路径完全可预期、可测试
    │     │     │
    │     │     └─ 否 → ReActLoopExecutor.execute()
    │     │           ├─ 工具列表中加入 sub_agent 系统工具
    │     │           ├─ LLM 自主决定调不调、调哪个、调几个
    │     │           └─ 执行路径每次可能不同
    │     │
    │     └─ 两种模式最终都走 SubAgentExecutor → 子 Agent ReAct Loop
    │
    └─ 统一经 McpToolEngine 执行（审计/限流/审批皆共用）
```

### 4.3 两种模式对比

| 维度 | 模板模式 | LLM 自由模式 |
|------|---------|-------------|
| 适用场景 | 高频确定业务（标书、日报、合规检查） | 模糊/长尾/一次性需求 |
| 稳定性 | 每次执行路径一致 | 每次可能不同 |
| 可测试性 | 可构造预期输出做回归 | 无法做确定性测试 |
| Token 消耗 | 低（不需要 LLM 思考怎么拆） | 高（每次要推理拆解策略） |
| 覆盖范围 | 预置场景有限 | 无限 |
| 模板来源 | 系统预置 + 管理员编排 + 自迭代沉淀 | 无模板 |
| 子 Agent 编排 | flow 定义的串行/并行 | LLM 自主决定 |

### 4.4 模板来源

```
模板的三个来源：

1. 系统预置
     ├─ 标书评审、合规检查、周报生成、供应商准入评估...
     └─ 随产品发布，立即可用

2. 管理员编排（前端可视化）
     ├─ 拖拽添加子 Agent
     ├─ 配置 role/profile/tools
     ├─ 编排串行/并行阶段
     └─ 保存即生效，不重启服务

3. 自迭代沉淀（与 Skill 自迭代方案联动）
     ├─ SkillAutoDiscoveryTrigger 检测到重复模式
     ├─ LLM 生成专家团队模板草案
     ├─ 推送给管理员审批
     └─ 审批通过后入库，作为新模板
```

---

## 五、模板执行器内部编排逻辑

> 串行/并行/depends_on 三种模式是 TemplateExecutor 内部的实现细节，不暴露为可选的编排模式。
> 条件依赖（`depends_on`）在 task 级别定义，不设独立的 DAG 执行器。

### 5.1 TemplateExecutor 根据 flow 定义自动选择

模板 YAML 中的 `flow` 已经定义了执行逻辑：

```yaml
flow:
  - stage: 1
    parallel: false        # 串行
    tasks: [document_parser]
  - stage: 2
    parallel: true         # 并行
    tasks: [compliance_expert, risk_analyst]
  - stage: 3
    parallel: false        # 串行
    tasks: [report_generator]
```

TemplateExecutor 读取 flow 后，对每个 stage 判断：

- **`parallel: false`** → 串行执行 tasks，前一个输出是后一个的上下文
- **`parallel: true`** → 并行执行 tasks，CompletableFuture.allOf 等待全部完成
- **`depends_on`**（定义在 task 级别）→ 等待依赖的 task 完成后执行

### 5.2 TemplateExecutor 实现

```java
@Service
public class TemplateExecutor {

    private final SubAgentExecutor subAgentExecutor;

    public OrchestrationResult execute(ExpertTeamTemplate template,
                                        String query, Long agentId) {
        Map<String, Object> results = new HashMap<>();
        results.put("master", query);

        for (StageDef stage : template.getFlow()) {
            if (stage.isParallel()) {
                // 并行执行
                List<CompletableFuture<Map.Entry<String, Object>>> futures =
                    stage.getTasks().stream()
                        .map(task -> CompletableFuture.supplyAsync(() ->
                            executeTask(task, results)))
                        .toList();
                CompletableFuture.allOf(futures.toArray(new CompletableFuture[0])).join();
                futures.forEach(f -> {
                    Map.Entry<String, Object> e = f.join();
                    results.put(e.getKey(), e.getValue());
                });
            } else {
                // 串行执行
                for (SubTask task : stage.getTasks()) {
                    Map.Entry<String, Object> result = executeTask(task, results);
                    results.put(result.getKey(), result.getValue());
                }
            }
        }

        return aggregateResults(template, results);
    }

    private Map.Entry<String, Object> executeTask(SubTask task,
                                                   Map<String, Object> deps) {
        // 等待依赖（对应原 DAG 模式）
        if (task.getDependsOn() != null) {
            for (String dep : task.getDependsOn()) {
                waitForDependency(dep, deps);
            }
        }

        Object input = resolveInput(task.getInputFrom(), deps);
        Object result = subAgentExecutor.execute(
            task.getRole(), task.getTaskDescription() + "\n\n输入：" + input,
            task.getTools(), task.getAgentProfile());
        return Map.entry(task.getRole(), result);
    }
}
```

### 5.3 三种内部模式对应关系

| 模板配置 | 内部行为 | 说明 |
|---------|---------|------|
| `parallel: false` | 串行 for 循环 | 前一个输出是后一个的输入 |
| `parallel: true` | `CompletableFuture.allOf` | 全部执行完才进入下一 stage |
| `depends_on: [A, B]` | 执行前检查 deps map | 同一 stage 内的任务间依赖 |

串行/并行/depends_on 不是独立的编排模式，只是 TemplateExecutor 根据 YAML 配置自动选择的执行策略。用户不需要选择执行模式——写在模板里就行。

---

## 六、万物皆工具：统一 ReAct Loop

### 6.1 设计原则

```
LLM 的输出只有两种：最终回答 or 工具调用
所有能力都包装成工具：
  ├─ tool: kb_search           ← 知识库检索（原 RAG 能力）
  ├─ tool: sub_agent           ← 委派子 Agent
  ├─ tool: memory_read         ← 读取记忆
  ├─ tool: memory_write        ← 写入记忆
  ├─ tool: call_mcp_tool       ← 调用 MCP 工具（现有工具的通用入口）
  └─ tool: run_workflow        ← 触发工作流
```

### 6.2 统一后的工具列表全貌

```
Agent 视角的工具列表（统一 ReAct Loop 下）:
    │
    ├─ [Skill 展开的工具]           ← 来自 SkillManager
    │   ├─ skill__document__pdf_parser
    │   └─ skill__document__docx_generator
    │
    ├─ [系统工具 - system.core Skill]← 通过 jhost MCP Server 提供
    │   ├─ memory.memory_read      ← 记忆读取
    │   ├─ memory.memory_write     ← 记忆写入
    │   ├─ memory.session_search   ← 历史会话搜索
    │   ├─ knowledge.kb_search     ← 知识库检索
    │   ├─ knowledge.knowledge_list_spaces ← 知识库列表
    │   ├─ orchestration.sub_agent ← 子 Agent 委派
    │   ├─ orchestration.call_mcp_tool ← 调用 MCP 工具
    │   └─ orchestration.run_workflow   ← 工作流执行
    │
    └─ [独立 MCP 工具]            ← 未绑定 Skill 的工具
        └─ kb_search（已纳入 system.core）
```

工具命名规则: `{pluginId}.{toolName}`，例如 `memory.memory_read`。LLM 看到的名称通过 `stripInstancePrefix()` 自动去除前缀（如 `memory_read`），调用时由 McpToolEngine 的 `findPrefixedName()` 自动匹配全名。

### 6.3 sub_agent 工具定义

```json
{
  "name": "sub_agent",
  "description": "将子任务委派给专门的子 Agent 处理。适合需要独立上下文的子任务。",
  "parameters": {
    "type": "object",
    "required": ["task", "agent_profile"],
    "properties": {
      "task": { "type": "string", "description": "要委派的具体任务描述" },
      "agent_profile": { "type": "string", "description": "子 Agent 角色定义" },
      "tools": { "type": "array", "items": { "type": "string" }, "description": "子 Agent 可用工具白名单" },
      "requires_review": { "type": "boolean", "description": "子 Agent 结果是否需要主 Agent 审核" }
    }
  }
}
```

### 6.4 memory_read/write 工具定义

```json
{
  "name": "memory_write",
  "description": "记住一个重要信息，供未来对话使用。",
  "parameters": {
    "type": "object",
    "required": ["content", "memory_type"],
    "properties": {
      "content": { "type": "string", "description": "要记住的内容" },
      "memory_type": { "type": "string", "enum": ["preference", "fact", "business_rule"] },
      "importance": { "type": "integer", "minimum": 1, "maximum": 10, "description": "重要性 (1-10)" }
    }
  }
}
```

```json
{
  "name": "memory_read",
  "description": "搜索之前记住的信息。",
  "parameters": {
    "type": "object",
    "required": ["query"],
    "properties": {
      "query": { "type": "string", "description": "搜索关键词" },
      "memory_type": { "type": "string", "description": "过滤记忆类型（可选）" },
      "limit": { "type": "integer", "description": "返回条数上限" }
    }
  }
}
```

### 6.5 记忆注入策略：两层

```
L0 — 被动注入（自动，无需 Agent 选择）
    ├─ 当前会话的最近 N 轮对话历史
    ├─ 重要性 ≥ 8 的长期记忆
    └─ 由 ReActLoopExecutor 在开始循环时自动加载

L1 — 主动检索（Agent 自主选择，通过 tool calling）
    ├─ memory_read → 按需搜索历史记忆
    ├─ memory_write → 主动保存重要信息
    └─ 由 LLM 在 ReAct Loop 中自主决定何时调用
```

### 6.6 统一架构：jplugin 化

所有系统工具通过 jplugin 架构提供，取代早期的硬编码路由方式：

```
LLM → McpToolEngine.callTool("memory.memory_read")
  → 解析 server_id（jhost）
  → McpSyncClient → HTTP POST jhost:8089/mcp/v1/call-tool
  → Spring AI MCP Server → DynamicToolRegistry
  → MemoryPlugin.memory_read(@Tool method)
  → HTTP POST api:8080/api/internal/tools/memory/read
  → InternalToolController → LongTermMemoryManager
  → 结果逐层返回
```

**架构优势**：
- 新增内置工具只需「创建 jplugin 模块 + 注册 DB」，无需改 McpToolEngine
- 工具路由统一走 MCP 协议（与第三方工具完全一致）
- 审计、限流、审批等横切关注点自动生效

**InternalToolController** 为 jplugins 提供内部 REST 回调端点，复用现有 Spring 服务 Bean：

| 端点 | 委托服务 |
|------|---------|
| `POST /api/internal/tools/memory/read` | LongTermMemoryManager |
| `POST /api/internal/tools/memory/write` | LongTermMemoryManager |
| `POST /api/internal/tools/session/search` | SessionSearchManager |
| `POST /api/internal/tools/knowledge/search` | AiServiceClient |
| `POST /api/internal/tools/agent/sub-agent` | SubAgentExecutor |
| `POST /api/internal/tools/mcp/call` | McpToolEngine（递归路由） |
| `POST /api/internal/tools/workflow/run` | TemplateExecutor |

认证方式：所有请求携带 `X-Internal-Token` header，与 jhost 插件配置中的 `internal_token` 一致。

---

## 七、专家团队模板系统

### 7.1 模板 YAML 格式

```yaml
name: bid_review_team
display_name: 标书评审专家组
description: "对标书进行完整性、合规性、风险三维评审"
trigger_intents: ["标书评审", "标书检查", "投标文件审核"]

team:
  - role: document_parser
    display: 文档解析专家
    agent_profile: "你是一个标书文档解析专家，擅长提取标书中的章节结构和关键信息"
    tools: ["pdf_parser", "ocr_extract"]
    input_from: master

  - role: compliance_expert
    display: 合规审查专家
    agent_profile: "你是一个招投标合规专家，熟悉《招标投标法》及行业规范"
    tools: ["kb_search", "docx_generator"]
    input_from: document_parser

  - role: risk_analyst
    display: 风险分析师
    agent_profile: "你擅长识别标书中的潜在风险点，包括价格异常、条款陷阱等"
    tools: ["kb_search", "data_analyzer"]
    input_from: document_parser

  - role: report_generator
    display: 报告生成专家
    agent_profile: "你擅长将多个专家的分析结果整理为结构化评审报告"
    tools: ["docx_generator"]
    input_from: [compliance_expert, risk_analyst]

flow:
  - stage: 1
    parallel: false
    tasks: [document_parser]
  - stage: 2
    parallel: true
    tasks: [compliance_expert, risk_analyst]
  - stage: 3
    parallel: false
    tasks: [report_generator]

aggregation:
  strategy: llm_summarize
  output_format: "标书评审报告"
```

### 7.2 模板字段说明

| 字段 | 说明 | 必填 |
|------|------|------|
| `name` | 模板标识名，全局唯一 | 是 |
| `display_name` | 中文展示名 | 是 |
| `trigger_intents` | 触发关键词数组 | 是 |
| `team[].role` | 子 Agent 角色标识 | 是 |
| `team[].agent_profile` | 子 Agent 系统提示词 | 是 |
| `team[].tools` | 子 Agent 可用工具白名单 | 否 |
| `team[].input_from` | 输入来源 role | 否 |
| `flow` | 阶段编排定义 | 是 |
| `aggregation.strategy` | 汇总策略 | 否 |

### 7.3 模板与 Skill 的关系

```
Skill（能力包）                          Expert Team Template（编排模板）
────────────────────────────────────────────────────────────────
单个 Agent 的能力单元                     多个子 Agent 的协作编排
定义 "有什么工具"                         定义 "谁做什么、怎么做"
LLM 自主选择工具                          按预置 flow 调度子 Agent
粒度细（工具级）                          粒度粗（子 Agent 级）
自迭代产出 Skill                          自迭代产出模板
```

---

## 八、执行流程详解

### 8.1 混合入口

```java
@PostMapping("/call")
public Result<AgentCallResult> callAgent(@RequestParam Long agentId,
                                          @RequestParam String query) {
    ExpertTeamTemplate template = teamMatcher.match(query);
    if (template != null) {
        return orchestrationService.executeByTemplate(template, query, agentId);
    } else {
        return orchestrationService.executeByReActLoop(query, agentId);
    }
}
```

### 8.2 模板模式执行流程

```
主 Agent 匹配到模板 "bid_review_team"
    │
    ├─ Stage 1（串行）:
    │     └─ SubAgentExecutor.execute({ role: "document_parser", ... })
    │
    ├─ Stage 2（并行）:
    │     ├─ SubAgentExecutor.execute({ role: "compliance_expert", ... })
    │     └─ SubAgentExecutor.execute({ role: "risk_analyst", ... })
    │
    ├─ Stage 3（串行）:
    │     └─ SubAgentExecutor.execute({ role: "report_generator", ... })
    │
    └─ 主 Agent 收到全部结果 → 最终回答
```

### 8.3 ReActLoopExecutor 实现

```java
@Service
public class ReActLoopExecutor {

    private static final int MAX_ITERATIONS = 10;

    public AgentCallResult execute(String query, Long agentId, Long userId) {
        List<FunctionTool> tools = buildToolList(agentId);
        List<Memory> l0Memories = memoryService.loadHighImportanceMemories(agentId);
        String systemPrompt = buildSystemPrompt(agentId, l0Memories);

        List<ChatMessage> history = new ArrayList<>();
        history.add(SystemMessage.of(systemPrompt));
        history.add(UserMessage.of(query));

        for (int i = 0; i < MAX_ITERATIONS; i++) {
            ChatResponse response = aiClient.chat(history, tools);
            if (response.isText()) {
                return AgentCallResult.success(response.getText());
            }
            for (ToolCall tc : response.getToolCalls()) {
                Object result = toolEngine.callTool(tc);
                history.add(ToolResultMessage.of(tc.getId(), result));
            }
            if (estimateTokens(history) > MAX_CONTEXT_TOKENS) {
                history = compressHistory(history);
            }
        }
        return AgentCallResult.error("ReAct 循环超过最大迭代次数");
    }

    private List<FunctionTool> buildToolList(Long agentId) {
        List<FunctionTool> tools = new ArrayList<>();
        tools.addAll(skillManager.listAgentToolsWithSkill(agentId));
        tools.add(subAgentTool());
        tools.add(memoryReadTool());
        tools.add(memoryWriteTool());
        return tools;
    }
}
```

### 8.4 SubAgentExecutor 实现

```java
@Service
public class SubAgentExecutor {

    public Object execute(String role, String task,
                          List<String> tools, String agentProfile) {
        List<FunctionTool> availableTools = filterTools(tools);
        String systemPrompt = String.format(
            "你是 %s。\n%s\n\n你的任务是：%s", role, agentProfile, task);

        List<ChatMessage> history = new ArrayList<>();
        history.add(SystemMessage.of(systemPrompt));

        for (int i = 0; i < 5; i++) {
            ChatResponse response = aiClient.chat(history, availableTools);
            if (response.isText()) return response.getText();
            for (ToolCall tc : response.getToolCalls()) {
                Object result = toolEngine.callTool(tc);
                history.add(ToolResultMessage.of(tc.getId(), result));
            }
        }
        return "子 Agent 执行超时，返回部分结果";
    }

    private List<FunctionTool> filterTools(List<String> allowed) {
        if (allowed == null || allowed.isEmpty()) return allTools;
        return allTools.stream()
            .filter(t -> allowed.contains(t.getName())).toList();
    }
}
```

---

## 九、数据库表设计

### 9.1 专家团队模板表

```sql
-- MySQL
CREATE TABLE IF NOT EXISTS `agent_expert_team` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT,
    `name`            VARCHAR(100) NOT NULL,
    `display_name`    VARCHAR(200) NOT NULL,
    `description`     TEXT,
    `trigger_intents` JSON         NOT NULL,
    `match_strategy`  VARCHAR(20)  DEFAULT 'keyword',
    `definition`      JSON         NOT NULL,
    `provenance`      VARCHAR(20)  DEFAULT 'system',
    `agent_id`        BIGINT,
    `state`           VARCHAR(20)  DEFAULT 'draft',
    `version`         INT          DEFAULT 1,
    `use_count`       INT          DEFAULT 0,
    `success_count`   INT          DEFAULT 0,
    `avg_duration_ms` INT,
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_name` (`name`),
    KEY `idx_state` (`state`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='专家团队模板表';
```

```sql
-- SQLite
CREATE TABLE IF NOT EXISTS agent_expert_team (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    name             TEXT    NOT NULL UNIQUE,
    display_name     TEXT    NOT NULL,
    description      TEXT,
    trigger_intents  TEXT    NOT NULL,
    match_strategy   TEXT    DEFAULT 'keyword',
    definition       TEXT    NOT NULL,
    provenance       TEXT    DEFAULT 'system',
    agent_id         INTEGER,
    state            TEXT    DEFAULT 'draft',
    version          INTEGER DEFAULT 1,
    use_count        INTEGER DEFAULT 0,
    success_count    INTEGER DEFAULT 0,
    avg_duration_ms  INTEGER,
    created_at       TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at       TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);
```

### 9.2 模板执行日志表

```sql
-- MySQL
CREATE TABLE IF NOT EXISTS `agent_expert_team_exec_log` (
    `id`                BIGINT       NOT NULL AUTO_INCREMENT,
    `template_id`       BIGINT       NOT NULL,
    `session_id`        VARCHAR(64)  NOT NULL,
    `agent_id`          BIGINT       NOT NULL,
    `input_snapshot`    TEXT         NOT NULL,
    `flow_execution`    JSON         NOT NULL,
    `final_output`      TEXT,
    `total_duration_ms` INT,
    `total_tokens`      INT,
    `success`           TINYINT(1)   DEFAULT 1,
    `error_message`     TEXT,
    `created_at`        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_template_id` (`template_id`),
    KEY `idx_session_id` (`session_id`),
    CONSTRAINT `fk_agent_team_exec_log` FOREIGN KEY (`template_id`)
        REFERENCES `agent_expert_team`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

### 9.3 迁移文件规划

| 迁移文件 | 说明 |
|---------|------|
| `V033__create_agent_expert_team_tables.sql` | agent_expert_team + agent_expert_team_exec_log（MySQL） |
| `V033__create_agent_expert_team_tables.sql` | 同上（SQLite） |

---

## 十、配置文件

```yaml
# application.yml — 编排引擎组件参数
liteknow:
  orchestration:
    enabled: true
    max-react-iterations: 10
    max-concurrent-children: 5
    child-timeout-ms: 120000
    max-depth: 3
```

**设计说明**：
- `template.match-strategy` 和 `min-match-score` 已移除——团队模板匹配策略存储在 `agent_expert_team` 表的 `match_config` 字段（JSON），支持按模板独立配置 `keyword` / `embedding` / `llm` 策略及阈值。
- `memory.l0-*` 已移除——与 `Agent记忆系统设计.md` 重复，记忆注入行为统一在该文档中定义。编排引擎通过 `MemoryInjector` 消费这些配置。

---

## 十一、文件修改清单

### 新增文件

| 文件路径 | 说明 |
|---------|------|
| `api/.../orchestration/ReActLoopExecutor.java` | ReAct 循环主引擎 |
| `api/.../orchestration/SubAgentExecutor.java` | 工具化 sub_agent 执行器 |
| `api/.../orchestration/TemplateExecutor.java` | 专家团队模板执行器（内部含串行/并行逻辑） |
| `api/.../orchestration/TeamIntentMatcher.java` | 意图分类 → 匹配预置模板 |
| `api/.../controller/ExpertTeamController.java` | 专家团队模板管理 Controller |
| `api/.../service/IExpertTeamService.java` | Service 接口 |
| `api/.../service/impl/ExpertTeamServiceImpl.java` | Service 实现 |
| `api/.../entity/ExpertTeamTemplate.java` | 模板 Entity |
| `api/.../entity/ExpertTeamExecLog.java` | 执行日志 Entity |
| `api/.../mapper/ExpertTeamTemplateMapper.java` | 模板 Mapper |
| `api/.../mapper/ExpertTeamExecLogMapper.java` | 执行日志 Mapper |
| MySQL V033 迁移 | 建表 |
| SQLite V033 迁移 | 建表 |
| `mcp-jplugins/jplugins/plugin-memory/...` | 记忆插件（3 个 @Tool 方法：memory_read/write, session_search）|
| `mcp-jplugins/jplugins/plugin-orchestration/...` | 编排插件（3 个 @Tool 方法：sub_agent, call_mcp_tool, run_workflow）|
| `api/.../controller/InternalToolController.java` | 内部 REST 回调控制器（7 个端点）|

### 修改文件

| 文件路径 | 变更 |
|---------|------|
| `api/.../controller/AgentController.java` | 精简为薄层，ReAct 逻辑移到 ReActLoopExecutor |
| `api/.../mcp/McpToolEngine.java` | 移除 ~260 行 LOCAL handler 代码（dispatchLocalTool + 7 个 handle* 方法），工具路由统一走 MCP Server |
| `api/.../entity/McpMyTool.java` | 移除 handler 字段（V042 已废弃）|
| `mcp-jplugins/jplugins/plugin-knowledge/...` | 实现 kb_search / knowledge_list_spaces 存根方法，添加 HTTP 回调 |
| `mcp-jplugins/jplugins/pom.xml` | modules 添加 plugin-memory, plugin-orchestration |
| MySQL V043 迁移 | 注册 jhost server + 3 个内置插件 + 实例 + 8 个工具 + system.core skill 绑定 |
| SQLite V043 迁移 | 同上（SQLite 版）|

---

## 附录：关键数据流对照

| 场景 | 数据流 |
|------|--------|
| 自由 ReAct | `用户输入 → AgentController → ReActLoopExecutor → LLM 推理 → 调工具 → LLM 推理 → 最终回答` |
| 模板场景 | `用户输入 → TeamIntentMatcher → TemplateExecutor → 多 stage 子 Agent → 聚合 → 回答` |
| 子 Agent 委派 | `主 Agent 调 sub_agent → SubAgentExecutor → 独立 ReAct Loop → 结果返回` |
| 记忆操作 | `LLM 调 memory_read/write → McpToolEngine 路由 → MemoryService → 结果返回` |
| 模板并行执行 | `模板 parallel=true → TemplateExecutor 内部 CompletableFuture.allOf → 汇总` |
| 审批拦截 | `need_approval__ 前缀 → McpApprovalEngine → WebSocket → 审批通过 → 执行` |
