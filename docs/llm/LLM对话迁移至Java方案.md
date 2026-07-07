# LLM 对话迁移至 Java（Spring AI）方案

## 1. 现状与问题

### 1.1 当前架构

```
┌─────────────────────────────────────────────────────────────────┐
│  AgentController (Java)                                         │
│   ReActLoop:                                                    │
│     messages + tools → AiServiceClient → HTTP POST → Python     │
└────────────────────────────┬────────────────────────────────────┘
                             │ POST /api/rag/chat/json
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│  chat_enterprise (Python)                                        │
│   ① 意图识别 / query改写 / 混合检索 → retrieval_context           │
│   ② 构建 system prompt（custom_prompt + retrieval_context）       │
│   ③ _build_tool_prompt() 注入文本工具描述                          │
│   ④ engine.generate_with_tools(messages, tools)                  │
│     ├─ 写入 body["tools"] = tools  (Ollama 原生 tool calling)     │
│     └─ system prompt 尾部追加 [TOOL_CALL] 文本协议                 │
│   ⑤ 解析 Ollama 响应 → tool_calls / content                       │
│   ⑥ 返回 {response, tool_calls} → Java                            │
└─────────────────────────────────────────────────────────────────┘
```

### 1.2 存在的问题

| 问题 | 具体表现 |
|------|---------|
| **双语言工具协议** | Java 构造 OpenAI 格式 tools → 序列化 → Python 接收 → 再传给 Ollama。工具名经历 stripInstancePrefix → 传输 → findPrefixedName 的反复转换 |
| **文本协议兜底** | `_build_tool_prompt` + `_parse_text_tool_calls` 正则解析，需要维护两套机制（原生 tool_calls + [TOOL_CALL] 文本标记） |
| **调试困难** | 跨 Java/Python 日志，问题定位需要同时看两端 |
| **性能损耗** | HTTP 序列化/反序列化开销，每次 LLM 调用多一次网络往返 |
| **工具执行链路长** | LLM 返回 tool_calls → Python 解析 → HTTP 回 Java → McpToolEngine.callTool → HTTP 调 jhost → 结果回 Python → 再回 Java |
| **职责混淆** | Python 端既做 RAG 检索又做 LLM 调用编排，`chat_enterprise` 方法过长 |

---

## 2. 目标架构

### 2.1 分层职责

```
┌──────────────────────────────────────────────────────────────────┐
│  Java 层（Spring AI）                                            │
│                                                                  │
│  AgentController → ReActLoopExecutor                             │
│    ├─ PromptRenderService 构建 system prompt                      │
│    ├─ MemoryInjector 注入记忆上下文                               │
│    ├─ Spring AI ChatModel 调用 LLM（原生 tool calling）            │
│    ├─ McpToolEngine 执行工具                                      │
│    │    └─ 工具结果直接加入 messages，无需跨语言                     │
│    └─ 下一轮迭代或输出最终回答                                    │
│                                                                  │
│  检索中间层: PythonRagClient (HTTP 调用 Python)                    │
│    └─ 在 LLM 调用前，先请求 Python 获取 retrieval_context          │
└────────────────────────────┬─────────────────────────────────────┘
                             │ HTTP (仅检索)
                             ▼
┌──────────────────────────────────────────────────────────────────┐
│  Python 层（专注 RAG 基础设施）                                   │
│                                                                  │
│  /api/rag/retrieve — 纯检索接口（无 LLM）                         │
│    意图识别 → query改写 → 混合检索 → 结果聚合 → 返回 context      │
│                                                                  │
│  /api/rag/parse — 文档解析                                       │
│    MinerU / Docling / Native chunker                             │
│                                                                  │
│  /api/finetune — 模型微调                                        │
│    LoRA 微调、数据集管理                                         │
└──────────────────────────────────────────────────────────────────┘

Java 调用流（以一次对话为例）：

① AgentController.callAgent()
    ├─ ② renderAgentPrompt(agent) → system prompt
    ├─ ③ memoryInjector.buildMemoryContext() → 记忆上下文
    ├─ ④ system prompt = prompt + 记忆上下文
    │
    ├─ ⑤ IF 有知识库 → PythonRagClient.retrieve(query, kbIds)
    │      └─ Python 返回 retrieval_context（纯文本，无 LLM 调用）
    │
    ├─ ⑥ Java 构建 messages（system + user + tool 历史）
    ├─ ⑦ Spring AI ChatModel.call(messages, tools)
    │      └─ LLM 返回 ChatResponse（原生 tool_calls）
    │
    ├─ ⑧ IF hasToolCalls → McpToolEngine.callTool() 执行
    │      └─ 结果加入 messages → 回到 ⑦ 下一轮
    └─ ⑨ 返回最终 response
```

### 2.2 Python 保留 / 迁移清单

| 模块 | 保留在 Python | 迁移到 Java |
|------|--------------|------------|
| RAG 检索（意图识别 → query改写 → 混合检索 → 聚合） | ✅ 保留 | |
| 文档解析（MinerU / Docling / native chunker） | ✅ 保留 | |
| 向量库管理（Chroma / Milvus CRUD） | ✅ 保留 | |
| Embedding 模型 | ✅ 保留 | |
| 模型微调（LoRA、数据集管理） | ✅ 保留 | |
| 效果评测（evaluate_output） | | ✅ Java 规则评分（当前无需 LLM） |
| LLM 对话（generate_with_tools） | | ✅ Spring AI ChatModel |
| 工具调用解析（原生 + [TOOL_CALL] 文本） | | ✅ 删除，Spring AI 原生支持 |
| 工具描述注入（_build_tool_prompt） | | ✅ 删除，Spring AI 原生 tools 参数 |
| 模型路由（EngineManager / ModelGateway） | | ✅ Spring AI ChatModel.Builder |
| 流式输出（SSE） | | ✅ Spring AI StreamingChatModel |
| 并发控制 / 引擎生命周期 | | ✅ Spring AI 管理连接池 |

---

## 3. 关键场景流程图

以下四个场景是与 LLM 交互的核心流程。每个场景给出**迁移前 → 迁移后**的对比，并标注关键调用关系的变化。

---

### 3.1 场景一：多步任务（ReAct 循环）

**场景说明**：用户请求触发多个工具调用（如知识库搜索 → 文件读取 → 综合分析），需要多轮 LLM + 工具执行的 ReAct 循环。

```mermaid
sequenceDiagram
    participant Java/Controller
    participant Java/ReActLoop
    participant Python
    participant LLM as Ollama/vLLM
    participant MCP as MCP Tools (jhost)

    Note over Java/Controller,MCP: ── 迁移前 ──
    Java/Controller->>Java/ReActLoop: callAgent()
    Java/ReActLoop->>+Python: POST /api/rag/chat/json<br/>messages + tools
    Python->>Python: 构建 system prompt<br/>(含 retrieval context)
    Python->>+LLM: generate_with_tools(messages)
    LLM-->>-Python: tool_calls
    Python->>Python: 解析 tool_calls<br/>(_parse_text_tool_calls)
    Python-->>-Java/ReActLoop: {response, tool_calls_json}
    Java/ReActLoop->>+MCP: execute tool
    MCP-->>-Java/ReActLoop: result
    Java/ReActLoop->>+Python: 第二轮<br/>(result 加入 messages)
    Python->>+LLM: generate_with_tools(第二轮)
    LLM-->>-Python: final answer
    Python-->>-Java/ReActLoop: final response
    Java/ReActLoop-->>Java/Controller: 返回

    Note over Java/Controller,MCP: ── 迁移后 ──
    Java/Controller->>Java/ReActLoop: callAgent()
    Java/ReActLoop->>Java/ReActLoop: 构建 system prompt<br/>含 retrieval context
    Java/ReActLoop->>+LLM: Spring AI ChatModel.call()<br/>messages + ToolCallback
    LLM-->>-Java/ReActLoop: ChatResponse(tool_call)
    Java/ReActLoop->>+MCP: McpToolEngine.callTool()
    MCP-->>-Java/ReActLoop: result
    Note over Java/ReActLoop: Spring AI 自动注入工具结果到 messages
    Java/ReActLoop->>+LLM: ChatModel.call() 第二轮
    LLM-->>-Java/ReActLoop: final answer
    Java/ReActLoop-->>Java/Controller: 返回
```

**关键变化**：
- Python 不再参与 LLM 调用环节，检索与生成分离
- LLM tool_calls 由 Spring AI 原生解析，无需 Python 侧正则兜底
- 工具执行结果由 Spring AI 自动注入 messages，无需手动拼接

---

### 3.2 场景二：模型微调

**场景说明**：用户创建 LoRA 微调任务，Python 端执行训练，训练结束后使用微调模型进行效果评估。

```mermaid
sequenceDiagram
    participant Java/Finetune as Java (Controller)
    participant Java/LLM as Spring AI (Java)
    participant Python/Py as Python (Training)
    participant LLM as Ollama/vLLM

    Note over Java/Finetune,LLM: ── 迁移前 ──
    Java/Finetune->>+Python/Py: POST /api/finetune/start
    Python/Py->>Python/Py: LoRA 训练
    Python/Py->>Python/Py: 加载微调权重到 LLM 引擎
    Python/Py->>+LLM: generate_with_tools()<br/>评估微调效果
    LLM-->>-Python/Py: 生成结果
    Python/Py->>Python/Py: 计算评估指标
    Python/Py-->>-Java/Finetune: {task_id, status, metrics}

    Note over Java/Finetune,LLM: ── 迁移后 ──
    Java/Finetune->>+Python/Py: POST /api/finetune/start<br/>(Python 保留训练能力)
    Python/Py->>Python/Py: LoRA 训练
    Python/Py->>Python/Py: 保存 checkpoint（路径返回 Java）
    Python/Py-->>-Java/Finetune: {task_id, status, model_path}
    Java/Finetune->>Java/Finetune: 构建评测 prompt<br/>(指定微调后模型)
    Java/Finetune->>+Java/LLM: ChatModel.call()<br/>指向微调后的模型
    Java/LLM->>+LLM: API 调用（Ollama/vLLM）
    LLM-->>-Java/LLM: 生成结果
    Java/LLM-->>-Java/Finetune: 评测结果
    Java/Finetune-->>Java/Finetune: 计算评估指标
```

**关键变化**：
- Python 专注训练，不再管理评测用的 LLM 引擎
- 评测环节由 Java 直接调 Spring AI ChatModel，指定微调后模型
- 训练完成后的评估流程更清晰：Python 交 checkpoint → Java 管理评测

---

### 3.3 场景三：知识库检索与回答

**场景说明**：用户提问后，先从知识库检索相关上下文，再让 LLM 基于上下文生成回答。

```mermaid
sequenceDiagram
    participant Java/C as Java Controller
    participant Python/P as Python (RAG)
    participant LLM as Ollama/vLLM

    Note over Java/C,LLM: ── 迁移前（检索 + 生成都在 Python）──
    Java/C->>+Python/P: POST /api/rag/chat/json<br/>query + kb_ids
    Python/P->>Python/P: 意图识别
    Python/P->>Python/P: query 改写
    Python/P->>Python/P: 混合检索（向量 + keyword）
    Python/P->>Python/P: 结果聚合 + 去重
    Python/P->>Python/P: 检索上下文注入 system prompt
    Python/P->>+LLM: generate_with_tools(system+context)
    LLM-->>-Python/P: answer (with possible tool_calls)
    Python/P-->>-Java/C: {response, sources, tool_calls}

    Note over Java/C,LLM: ── 迁移后（检索 Python / 生成 Java）──
    Java/C->>+Python/P: POST /api/rag/retrieve<br/>query + kb_ids
    Python/P->>Python/P: 意图识别
    Python/P->>Python/P: query 改写
    Python/P->>Python/P: 混合检索（向量 + keyword）
    Python/P->>Python/P: 结果聚合 + 去重
    Python/P-->>-Java/C: {contexts, sources, intent}<br/>纯文本，无 LLM 调用
    Java/C->>Java/C: 构建 system prompt<br/>(含 retrieval context)
    Java/C->>+LLM: Spring AI ChatModel.call()<br/>(system + context)
    LLM-->>-Java/C: answer
    Java/C-->>Java/C: 返回最终结果
```

**关键变化**：
- Python 的 `/api/rag/retrieve` 只做检索，不做 LLM 调用
- Java 端检索完成后才调用 LLM，system prompt 拼接在 Java 侧完成
- 检索结果可以作为 ReAct 循环的上下文一并注入（而不是每次迭代都重新检索）

---

### 3.4 场景四：模型评测

**场景说明**：对 LLM 生成的回答进行质量评估（准确性、逻辑性、格式、专业性、简洁性）。

```mermaid
sequenceDiagram
    participant Java/C as Java Controller
    participant Python/P as Python
    participant LLM as Ollama/vLLM

    Note over Java/C,LLM: ── 迁移前（Python 内规则评分）──
    Java/C->>+Python/P: POST /api/rag/evaluate<br/>input + output
    Python/P->>Python/P: 规则评分<br/>(仅检查长度 / 格式字符)
    Python/P-->>-Java/C: {scores, suggestions}

    Note over Java/C,LLM: ── 迁移后（Java 侧可扩展为 LLM 评分）──
    Java/C-->>Java/C: 当前: 规则评分可直接在 Java 实现<br/>未来: 可升级为 LLM 评分
    Java/C->>+LLM: Spring AI ChatModel.call()<br/>(评测 prompt, 可选)
    LLM-->>-Java/C: 评测结果
    Java/C->>Java/C: 解析分数
```

**关键变化**：
- 当前 `evaluate_output()` 是**纯规则评分**（仅检查输出长度、格式字符），不涉及 LLM 调用
- 迁移后规则评分可直接在 Java 侧实现，无需经过 Python
- 未来如果需要 LLM 评测，直接通过 Spring AI ChatModel 调用，不依赖 Python

---

### 3.5 调用关系检查

| 场景 | 迁移前依赖链 | 迁移后依赖链 | 合理性 |
|------|-------------|-------------|--------|
| 多步任务 | Java → Python → LLM → Python → Java → Python → LLM | Java → LLM → Java → MCP → Java → LLM | ✅ Python 不再是中介，减少 50% 网络往返 |
| 模型微调 | Java → Python(训练+评估) | Java → Python(训练) → Java(评估) | ✅ 训练和评估职责分离，Python 只做训练 |
| 知识库 | Java → Python(检索+生成) | Java → Python(检索) → Java(生成) | ✅ 检索与生成解耦，各自独立演进 |
| 模型评测 | Java → Python(规则评分) | Java(规则评分) | ✅ 当前是纯规则，无需 Python 介入 |

**潜在问题**：
1. **微调评估**：`OllamaEngine.generate(prompt)` 仍需要在 Python 侧保留，或由 Java 直接调用微调后模型的 endpoint
2. **检索同时性**：知识库检索可与记忆加载并行进行，减少总等待时间
3. **评测扩展**：如果未来升级为 LLM 评测，Java 侧需构建评测 prompt，不可在 prompt 模板中遗漏

---

## 4. Spring AI 集成设计

### 4.1 模型配置 → ChatModel 工厂

```java
// AiChatModelFactory.java
// 根据 model_config_id 或配置创建 Spring AI ChatModel 实例

@Component
@RequiredArgsConstructor
public class AiChatModelFactory {

    private final AiModelConfigService modelConfigService;
    private final RestTemplate restTemplate;

    /**
     * 根据 model_config_id 创建对应的 ChatModel。
     * 优先从 DB 配置读取，fallback 到 settings.yaml。
     */
    public ChatModel createChatModel(String modelConfigId) {
        AiModelConfig config = modelConfigService.getById(modelConfigId);
        if (config == null) {
            return createFallbackChatModel();  // settings.yaml 兜底
        }
        return switch (config.getProvider().toLowerCase()) {
            case "ollama" -> buildOllamaChatModel(config);
            case "openai", "vllm", "api" -> buildOpenAiChatModel(config);
            default -> throw new IllegalArgumentException("不支持的 provider: " + config.getProvider());
        };
    }

    private ChatModel buildOllamaChatModel(AiModelConfig config) {
        return OllamaChatModel.builder()
                .baseUrl(config.getBaseUrl())  // http://localhost:11434
                .model(config.getModelName())  // qwen2:7b-instruct-q4_K_M
                .temperature(config.getTemperature())
                .topP(config.getTopP())
                .build();
    }

    private ChatModel buildOpenAiChatModel(AiModelConfig config) {
        return OpenAiChatModel.builder()
                .baseUrl(config.getBaseUrl())  // http://localhost:8000/v1 (vLLM)
                .apiKey(config.getApiKey() != null ? config.getApiKey() : "EMPTY")
                .model(config.getModelName())
                .temperature(config.getTemperature())
                .topP(config.getTopP())
                .build();
    }
}
```

### 4.2 ReAct 循环改造

```java
// ReActLoopExecutor.java (改造后)
// 不再依赖 AiServiceClient.chatJsonWithHistory 调 Python，
// 直接使用 Spring AI ChatModel + McpToolEngine

@Component
@RequiredArgsConstructor
public class ReActLoopExecutor {

    private final AiChatModelFactory chatModelFactory;
    private final McpToolEngine mcpToolEngine;
    private final McpToolRegistry toolRegistry;  // 管理 @Tool Bean
    private final PromptRenderService promptRenderService;
    private final MemoryInjector memoryInjector;
    private final PythonRagClient pythonRagClient;  // 调 Python 检索

    public ReActContext execute(ExecuteRequest req) {
        // ① 构建系统提示词
        String systemPrompt = buildSystemPrompt(req);

        // ② 检索知识库（调 Python）
        String retrievalContext = pythonRagClient.retrieve(req.query(), req.kbIds());

        // ③ 构建消息列表
        List<Message> messages = buildMessages(systemPrompt, retrievalContext, req);

        // ④ 获取 ChatModel 并注册工具
        ChatModel chatModel = chatModelFactory.createChatModel(req.modelConfigId());
        List<ToolCallback> toolCallbacks = toolRegistry.getToolCallbacks(req.agentId());

        // ⑤ ReAct 循环
        for (int i = 0; i < MAX_ITERATIONS; i++) {
            ChatResponse response = chatModel.call(
                new Prompt(messages, 
                    ToolCallingChatOptions.builder()
                        .toolCallbacks(toolCallbacks)
                        .build()));

            // Spring AI 自动处理 tool_calling，ToolCallback 自动执行
            // response.getResult().getOutput() 包含最终文本或中间工具结果
            AssistantMessage assistantMsg = response.getResult().getOutput();

            if (!assistantMsg.hasToolCalls()) {
                return buildResult(assistantMsg.getContent());
            }

            // 工具已被 Spring AI 自动执行，结果在 response 中
            messages.add(assistantMsg);
            // 添加工具结果 messages（Spring AI 的 AbstractToolCallingChatOptions 会自动处理）
        }
    }
}
```

### 4.3 MCP 工具注册为 Spring AI ToolCallback

```java
// McpToolRegistry.java
// 将 MCP 工具动态注册为 Spring AI ToolCallback

@Component
public class McpToolRegistry {

    private final McpToolEngine mcpToolEngine;

    /**
     * 获取 Agent 可用的工具列表，包装为 Spring AI ToolCallback。
     * 每个 ToolCallback 执行时调用 McpToolEngine.callTool()。
     */
    public List<ToolCallback> getToolCallbacks(Long agentId) {
        List<McpToolVO> tools = mcpToolEngine.listAvailableTools(agentId);
        return tools.stream()
            .map(this::toToolCallback)
            .collect(Collectors.toList());
    }

    private ToolCallback toToolCallback(McpToolVO tool) {
        return new ToolCallback() {
            @Override
            public String getName() {
                return stripPrefix(tool.name());  // file.file_list → file_list
            }

            @Override
            public String getDescription() {
                return tool.description();
            }

            @Override
            public JsonSchema getInputSchema() {
                return JsonSchema.fromJson(tool.inputSchema());
            }

            @Override
            public String call(String arguments) {
                Map<String, Object> args = JSON.parseObject(arguments);
                McpCallResult result = mcpToolEngine.callTool(
                    new McpCallRequest(tool.serverId(), stripPrefix(tool.name()),
                        args, "agent", String.valueOf(agentId), null));
                return result.success() ? result.data() : "错误: " + result.errorMessage();
            }
        };
    }
}
```

### 4.4 Python 检索接口（替代现有 chat/ json）

```python
# Python 新增：纯检索接口（无 LLM 调用）
@router.post("/retrieve", summary="知识库检索（纯检索，无 LLM）")
async def retrieve(request: RetrieveRequest):
    """供 Java ReAct 循环调用，仅返回检索上下文"""
    # 意图识别 → query改写 → 混合检索 → 结果聚合
    intent_result = intent_classifier.classify(request.query)
    rewritten = query_rewriter.rewrite(request.query, intent_result)
    results = hybrid_search(rewritten, request.kb_ids)
    aggregated = aggregate_results(results)
    contexts = [r.content for r in aggregated]

    return {
        "contexts": contexts,
        "sources": sources,
        "intent": intent_result.intent.value,
        "debug_info": {...},
    }
```

### 4.5 配置映射

```yaml
# application.yml (Java)
ailite:
  llm:
    providers:
      ollama:
        default-model: qwen2:7b-instruct-q4_K_M
        base-url: http://localhost:11434

      openai-compat:
        default-model: Qwen/Qwen2.5-7B-Instruct
        base-url: http://localhost:8000/v1  # vLLM

  python-rag:
    url: http://localhost:8000
    timeout: 30000
```

---

## 5. 实施步骤（不兼容，直接替换）

### Step 1: Spring AI 基础设施

| 操作 | 文件 |
|------|------|
| 新增 `AiChatModelFactory` — 根据 model_config_id 创建 ChatModel | `api/.../llm/AiChatModelFactory.java` |
| 新增 `McpToolRegistry` — MCP 工具包装为 ToolCallback | `api/.../mcp/McpToolRegistry.java` |
| 新增 `PythonRagClient` — HTTP 调 Python 纯检索接口 | `api/.../rag/PythonRagClient.java` |
| 新增 pom 依赖 `spring-ai-ollama`, `spring-ai-openai` | `api/pom.xml` |

### Step 2: Python 端 — 拆 LLM 对话，留纯检索 + 轻量推理

```
Python 保留的推理能力:
  OllamaEngine.generate(prompt)     — 纯文本生成（微调评测用）
  APIEngine.generate(prompt)        — 纯文本生成（微调评测用）
  model_manager.chat()              — Transformers 推理（微调用）

Python 删除的推理能力:
  generate_with_tools()             → Java ChatModel 替代
  _build_tool_prompt / 文本注入      → Spring AI 原生 tools 替代
  _parse_text_tool_calls / 正则解析  → Spring AI 原生 tool_calls 替代
  EngineManager / ModelGateway       → AiChatModelFactory 替代
```

| 操作 | 文件 |
|------|------|
| 新增 `/api/rag/retrieve` 纯检索接口（意图→改写→检索→聚合→返回 context） | `ai/app/rag/router.py` |
| **删除** `chat_enterprise()` 中的 LLM 调用逻辑（`engine.generate_with_tools`） | `ai/app/rag/service.py` |
| **OllamaEngine** — 删除 `generate_with_tools()`、`generate_stream()`，仅保留 `generate(prompt)` | `ai/app/inference_engine.py` |
| **APIEngine** — 删除 `generate_with_tools()`，仅保留 `generate(prompt)` | `ai/app/inference_engine.py` |
| **VLLMEngine** — 全部删除（Java 直接对接 vLLM 的 OpenAI 兼容 API） | `ai/app/inference_engine.py` |
| **TransformersEngine** — 保留 `generate()`，删除 `generate_with_tools()` | `ai/app/inference_engine.py` |
| **删除** `_build_tool_prompt()` / `_parse_text_tool_calls()` / `_strip_tool_calls_from_text()` | `ai/app/inference_engine.py` |
| **删除** `EngineManager`（模型路由移到 Java AiChatModelFactory） | `ai/app/models/engine_manager.py` |
| **删除** `ModelGateway`（未实现，不再需要） | `ai/app/models/gateway.py` |
| **删除** `rag_factory.py`（不再需要 LLM 引擎工厂） | `ai/app/rag/factory.py` |
| **删除** `quantized_loader.py`（不再需要 Python 加载 LLM） | `ai/app/quantized_loader.py` |
| **删除** `model_config_fetcher.py`（配置由 Java 直接读 DB） | `ai/app/models/model_config_fetcher.py` |

### Step 3: Java ReAct 循环 — 重写

| 操作 | 文件 |
|------|------|
| **重写** `ReActLoopExecutor` — 使用 Spring AI ChatModel + McpToolRegistry，删除 AiServiceClient 调用 | `api/.../orchestration/ReActLoopExecutor.java` |
| **重写** `AgentController.callAgent()` — 调用新 ReActLoop，删除旧 `parseToolCalls`/`toToolDefs` | `api/.../controller/AgentController.java` |
| **重写** 流式端点 — 使用 Spring AI StreamingChatModel | `api/.../controller/AgentController.java` |

### Step 4: Java 端 — 清理废弃代码

| 操作 | 文件 |
|------|------|
| **删除** `AiServiceClient.chatJsonWithHistory()` 方法（不再需要） | `ai-client/.../AiServiceClient.java` |
| **删除** `AiServiceClient.convertToolsToMaps()` | `ai-client/.../AiServiceClient.java` |
| **删除** `AiServiceClient.evaluateEffect()`（规则评分可本地实现） | `ai-client/.../AiServiceClient.java` |
| **迁移** `evaluateEffect` 为 Java 本地规则评分 | `api/.../controller/KnowledgeBaseController.java` |
| **删除** `UtilityService.getDocumentParseService()`（不再需要） | `ai-client/.../AiRagService.java` |
| **删除** `AiRagService` 接口（不再需要） | `ai-client/.../AiRagService.java` |
| **删除** `ToolDefinition`  record（不再需要） | `ai-client/.../dto/ToolDefinition.java` |
| **删除** `ReActLoopExecutor.convertToToolDefs()` | `api/.../orchestration/ReActLoopExecutor.java` |
| **删除** `ReActLoopExecutor.parseToolCalls()` | `api/.../orchestration/ReActLoopExecutor.java` |
| **删除** `ChatMessage` DTO（不再跨语言传输） | `ai-client/.../dto/ChatMessage.java` |
| **删除** `RagResponse` DTO（不再需要） | `ai-client/.../dto/RagResponse.java` |

### Step 5: 清理 Python 端废弃文件

| 操作 | 文件 |
|------|------|
| **删除** `rag_factory.py` / `factory.py`（不再需要 LLM 引擎工厂） | `ai/app/rag/factory.py` |
| **删除** `engine_manager.py`（模型路由移到 Java） | `ai/app/models/engine_manager.py` |
| **删除** `model_config_fetcher.py`（配置由 Java 直接读 DB） | `ai/app/models/model_config_fetcher.py` |
| **删除** `quantized_loader.py`（不再需要 Python 加载 LLM） | `ai/app/quantized_loader.py` |
| **删除** `rag/service.py` 中的 `chat_enterprise` 方法 | `ai/app/rag/service.py` |
| **删除** `rag/service.py` 中的 `evaluate_output` 方法（规则评分，不涉及 LLM） | `ai/app/rag/service.py` |
| **删除** `router.py` 中的 `/api/rag/evaluate` 端点 | `ai/app/rag/router.py` |

---

## 6. Spring AI Tool Calling 与现有 McpToolEngine 的集成

### 6.1 调用链路（重构后）

```
LLM 返回 tool_call → Spring AI 自动匹配 ToolCallback
    → McpToolRegistry.ToolCallback.call(arguments)
        → McpToolEngine.callTool(McpCallRequest)
            → resolveServerIdByToolName() 路由到 jhost
            → McpSyncClient.callTool(实际工具名)
            → 返回结果
        → Spring AI 将工具结果自动加入 messages
    → 继续下一轮 LLM 调用（带工具结果上下文）
```

关键优势：Spring AI 的 `ToolCallingChatOptions` 自动处理：
- 工具调用 → 执行 → 结果注入 messages 的完整循环
- 无需手动解析 `toolCallsJson()`
- 无需手动构建 `tool` role 的 message
- 工具执行异常 → Spring AI 自动通知 LLM 重试

### 6.2 工具名称一致性问题（现有）

当前问题：
- Java `listAvailableToolsAsOpenAiFormat()` 中调用 `stripInstancePrefix()` 去除前缀
- DB 中存储 `2064216090173562881.file_list`
- LLM 看到 `file_list`，调用时也要传 `file_list`
- `resolveToolDef("file_list")` 通过 `findPrefixedName()` 做 LIKE 匹配

迁移后方案：
- `McpToolRegistry.getToolCallbacks()` 中 getName() 返回 `stripPrefix(tool.name())`
- ToolCallback.call() 内部根据工具 ID 或 serverId 直接路由，无需再做名称模糊匹配
- 消除 `findPrefixedName()` 的 LIKE 查询依赖

---

## 7. 与现有 Python ModelGateway 方案的关系

现有 `docs/llm/ModelGateway 架构改造方案.md` 规划了 Python 侧的 ModelGateway，核心是 Python 内 LLM 引擎的路由和降级。

**迁移后，这个职责转移到 Java 端：**

| Python ModelGateway 职责 | Java 对应 |
|-------------------------|-----------|
| `get_default_engine()` | `AiChatModelFactory.createChatModel(null)` → 使用配置默认模型 |
| `get_engine(config)` | `AiChatModelFactory.createChatModel(configId)` → 按 ID 获取 |
| `generate()` (带降级链) | Spring AI Retry + Fallback 机制 |
| 引擎生命周期管理 | Spring AI ChatModel 是无状态 HTTP 客户端，无需生命周期管理 |
| 指标采集 | Spring AI + Micrometer 观测 |

Python 侧的 `EngineManager` / `ModelGateway` 可以**废弃**，不需要继续演进。

---

## 8. 风险与注意事项

### 8.1 Spring AI 版本兼容性

当前 Spring Boot 3.5，需要使用 Spring AI 1.0+。确认依赖坐标：
```xml
<dependency>
    <groupId>org.springframework.ai</groupId>
    <artifactId>spring-ai-ollama-spring-boot-starter</artifactId>
    <version>1.0.0</version>
</dependency>
```

### 8.2 Ollama tool calling 支持

经测试，`qwen2:7b-instruct-q4_K_M` 在 Ollama 中 `capabilities: ["tools"]`，可直接返回原生 `tool_calls`。
Spring AI OllamaChatModel 底层使用 Ollama /api/chat API，支持 tools 参数传递。

### 8.3 流式 + 工具调用的挑战

Spring AI 的流式 Tool Calling 在工具调用期间会暂停 SSE 输出，工具执行完后恢复。
需要确认 SSE 客户端（前端 EventSource）能否正确处理这种间歇性暂停。

解决方案：
- 工具调用期间不暂停，先输出工具调用标记（tool_use 事件）
- 工具执行后，下一轮流式输出结果

### 8.4 Python 检索接口的性能

Java 调 Python 检索接口增加一次 HTTP 调用。可接受的延迟：
- 检索本身通常 200-500ms
- 相比 LLM 生成时间（3-10s），占比很小
- 可与 LLM 调用并行（检索 + 记忆加载 → 再构建完整 prompt）

### 8.5 现有 Python 模型的兼容

迁移后，已配置在 Python 端的模型要通过 Java 端调用。需要：
- Java 能读取 Python 端 `settings.yaml` 中的模型配置
- 或者模型配置统一存在 DB `ai_model_config` 表，Java 直接读取

---

## 9. 结论

迁移后，Python 彻底转变为 **RAG 基础设施层**，不再参与任何 LLM 交互。四个核心场景的变化总结：

| 场景 | 本质变化 | 收益 |
|------|---------|------|
| **多步任务（ReAct）** | Python 不再做 LLM 中介 | 每轮 ReAct 减少 **2 次 HTTP 绕行** — 旧链路 `Java → Python → LLM → Python → Java → MCP → Java → Python → LLM → ...` 变为 `Java → LLM → Java → MCP → Java → LLM → ...` |
| **模型微调** | Python 只训练，不推理评估 | 评估环节由 Java 通过 Spring AI ChatModel 直接调用微调后的模型 endpoint，Python 无需保留 `EngineManager` / `OllamaEngine` |
| **知识库** | 检索与生成完全解耦 | Python `/api/rag/retrieve` 只做检索返回纯文本上下文，不碰 LLM；Java 侧拿到上下文后自行调用 LLM 生成回答 |
| **模型评测** | 当前 `evaluate_output` 是纯规则评分（检查输出长度/格式字符），不涉及 LLM | 无需 Python 介入，Java 侧本地计算即可 |

**调用关系验证**：迁移后所有 LLM 调用都经过 `Java → Spring AI ChatModel → {Ollama, vLLM, OpenAI}`，不存在循环依赖或跨语言中介。Python 只保留检索、解析、嵌入、向量管理、模型训练五项能力，均为无 LLM 的纯数据操作。

**唯一遗留问题**：微调后的评估需要 Java 知道微调模型的名称和路径。Python 训练完成后将 checkpoint 路径返回 Java，Java 通过 Spring AI ChatModel 指向该模型即可解决，不构成架构风险。

---

## 10. 验证清单

| 场景 | 预期结果 |
|------|---------|
| 非流式：无工具对话 | LLM 直接回答 |
| 非流式：单一工具调用（kb_search） | LLM 调用 kb_search → 结果注入 → 二次生成 |
| 非流式：多工具调用（sub_agent + kb_search） | 按序调用多个工具 |
| 非流式：多轮 ReAct | 工具结果返回后再调 LLM，最多 MAX_ITERATIONS 轮 |
| 非流式：带 KB 检索 | 先调 Python 检索 → context 注入 prompt → LLM 回答 |
| 流式：无工具对话 | SSE 流式输出 |
| 流式：有工具调用 | SSE 流式 + 工具调用自动处理 |
| 模型切换：Ollama → OpenAI API (vLLM) | 仅改配置，调用方无感 |
| 错误处理：LLM 调用失败 | 重试 → 降级 → 报错 |
| 错误处理：工具执行失败 | 结果返回 LLM 让其决定下一步 |
