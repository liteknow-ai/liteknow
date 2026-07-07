# Agent 知识库检索决策机制

> 问题：Agent 在什么情况下会检索知识库？是每次对话都检索，还是让 LLM 自主决定？  
> 范围：kb_search 工具调用时机、预注入 vs 按需检索、与意图识别的联动  
> 关联：`10-Agent意图识别与技术方案.md`、`09-Agent编排方案.md`

---

## 一、问题的本质

### 1.1 当前架构的问题

现有系统中有两条并行的路径：

```
路径 A: /api/rag/chat/agent/stream    → 每次都检索知识库 + LLM 生成（RAG 模式）
路径 B: /api/agent/call                → 纯 LLM 对话，不检索知识库
```

问题在于：

- 路径 A **浪费 token**：用户说"你好"也检索一次知识库
- 路径 B **错过上下文**：用户问"报销流程是什么"，LLM 没有知识库信息只能泛答
- **业务规则查询**（政策、制度、规范）必须准确，不能靠 LLM 参数化知识

### 1.2 核心矛盾

```
每次对话都检索知识库
  ├─ 优点: 不会遗漏需要的上下文
  ├─ 缺点: 90% 的请求不需要检索，浪费 token 和延迟
  └─ 适合: 知识问答类 Agent

让 LLM 自主决定调 kb_search
  ├─ 优点: 需要才检索，token 高效
  ├─ 缺点: LLM 可能忘记调、或在不必要时调
  └─ 适合: 通用型 Agent
```

两种策略各有适用场景，LiteKnow 的企业客户两种都需要。

---

## 二、三种方案对比

### 方案 A：统一预注入（当前 RAG 模式）

```
每次用户请求 → 先检索知识库 → 将 context 拼入 system prompt → LLM 生成
```

```
System Prompt:
  "以下是与你问题相关的知识库内容，请参考（如不相关请忽略）：
   [knowledge context]"

User: "你好"
  → 还是检索了，context 为空
  → LLM 忽略空 context，正常回复

User: "报销流程是什么？"
  → 检索到报销流程文档
  → LLM 参考 context 回答
```

| 维度 | 评价 |
|------|------|
| 准确性 | ✅ 不会漏检索 |
| Token 消耗 | ❌ 每次多消耗 500-2000 tokens |
| 延迟 | ❌ 每次多加一次 RAG 查询延迟 |
| LLM 混淆 | ⚠️ context 和用户问题不相关时，LLM 可能被干扰 |

### 方案 B：纯工具模式（kb_search 作为工具）

```
ReAct Loop 中 kb_search 作为一个工具，LLM 自主决定调用时机
```

```json
{
  "name": "kb_search",
  "description": "搜索企业知识库，获取业务政策、制度规范、流程说明、操作手册等内容。\n" +
    "当用户询问：规定、政策、流程、制度、标准、方法、指南、说明时，应该调用此工具。\n" +
    "不适合：闲聊、个人观点、实时数据。",
  "parameters": {
    "type": "object",
    "required": ["query"],
    "properties": {
      "query": { "type": "string", "description": "搜索关键词" },
      "top_k": { "type": "integer", "description": "返回结果数（默认 3）" }
    }
  }
}
```

```
User: "报销流程是什么？"
  → LLM 看到 kb_search 工具
  → 描述提示 "当用户询问流程时，应该调用此工具"
  → 调 kb_search({query: "报销流程"})
  → 拿到 context → 回答

User: "你好"
  → LLM 看到 kb_search 工具
  → "你好" 与工具描述不匹配
  → 不调用，直接回答

User: "分析一下这些数据"
  → LLM 看到 kb_search 工具
  → "分析数据" 与工具描述 saying "政策、流程" 部分匹配
  → LLM 可能调也可能不调 → 不确定性
```

| 维度 | 评价 |
|------|------|
| 准确性 | ❌ 依赖 LLM 的判断力，边界场景不稳定 |
| Token 消耗 | ✅ 只在需要时消耗 |
| 延迟 | ✅ 只在需要时增加 |
| LLM 混淆 | ✅ 不存在不相关 context |
| 业务规则场景 | ❌ 如果 LLM 忘记调，回答可能错误 |

### 方案 C：意图驱动决策（推荐）

```
意图识别 → 判断是否需要检索 → 决定策略
```

```
意图识别 IntentResult{scenario: "policy_query", confidence: 0.92}
    │
    ├─ 根据 intent.scenario 决定检索策略
    │
    ├─ domain == "knowledge" → 自动预注入（必须检索，不留给 LLM 决定）
    │     └─ 在 ReAct Loop 开始前先调 kb_search，把结果注入 system prompt
    │
    ├─ domain == "document" or "data_analysis" → kb_search 作为工具（LLM 自主决定）
    │     └─ kb_search 在工具列表中，LLM 可以选择调或不调
    │
    └─ domain == "general" → 不注入也不暴露工具（纯对话）
          └─ kb_search 不在工具列表中，LLM 不会调
```

---

## 三、推荐方案：意图驱动的三级检索策略

### 3.1 三级策略定义

| 级别 | 策略 | 触发条件 | 行为 |
|------|------|---------|------|
| **L2 — 强制注入** | 必须检索，不留 LLM 决定 | `intent.domain == "knowledge"` 且 `confidence ≥ 0.7` | ReAct Loop 开始前自动调 kb_search，结果拼入 system prompt |
| **L1 — 工具可用** | kb_search 作为一个工具，LLM 自己决定 | `intent.domain ∈ ["document", "data_analysis", "communication"]` 或置信度 < 0.7 | kb_search 在工具列表中，由 LLM 自主决定调用 |
| **L0 — 不检索** | 不注入、不暴露工具 | `intent.domain == "general"` 或 `intent.scenario == "chitchat"` | kb_search 完全不可见 |

### 3.2 执行流程

```
用户输入
    │
    ▼
意图识别（三级流水线）
    │
    ├─ 输出 IntentResult{domain, scenario, confidence}
    │
    ▼
检索策略决策
    │
    ├─ L2（强制注入）:
    │     ├─ 自动调 kb_search(query = 用户输入)
    │     ├─ 结果 → 注入 system prompt 的 "知识库参考" 段
    │     ├─ kb_search 不在工具列表中（不需要重复调）
    │     └─ 进入 ReAct Loop
    │
    ├─ L1（工具可用）:
    │     ├─ 不预检索
    │     ├─ kb_search 在工具列表中
    │     ├─ system prompt 增加提示：
    │     │   "如果需要查询业务政策、流程规范，请使用 kb_search 工具"
    │     └─ 进入 ReAct Loop
    │
    └─ L0（不检索）:
          ├─ 不预检索
          ├─ kb_search 不在工具列表中
          └─ 进入 ReAct Loop
```

### 3.3 具体场景示例

```
场景 1：用户问"报销流程是什么"
  Intent: domain=knowledge, scenario=policy_query, confidence=0.95
  Strategy: L2 强制注入
    执行: 自动 kb_search("报销流程") → 拿到流程文档
    System Prompt:
      "用户意图：政策查询
       知识库参考：报销流程：填写报销单 → 部门审批 → 财务审核 → 出纳付款
       请基于以上信息回答。"
    Tools: [正常工具列表，不含 kb_search]

场景 2：用户问"分析一下这些数据"
  Intent: domain=data_analysis, scenario=trend_analysis, confidence=0.82
  Strategy: L1 工具可用
    执行: 不预检索
    System Prompt:
      "用户意图：趋势分析
       如果需要参考历史数据或业务规则，可以使用 kb_search 工具。"
    Tools: [kb_search, data_analyzer, 其他工具]

场景 3：用户问"你好"
  Intent: domain=general, scenario=chitchat, confidence=0.95
  Strategy: L0 不检索
    执行: 不预检索
    System Prompt: 不含知识库相关提示
    Tools: [正常工具列表，不含 kb_search]

场景 4：用户问"帮我看看这个"
  Intent: domain=general, scenario=chitchat, confidence=0.35
  Strategy: L1 工具可用（兜底——置信度低时宁滥勿缺）
    执行: 不预检索
    Tools: [kb_search, 其他工具]
    → LLM 在 ReAct 中追问"你想看什么"，根据用户澄清决定是否调 kb_search
```

### 3.4 L2 强制注入的实现

```java
@Service
public class KnowledgeInjector {

    private final McpToolEngine toolEngine;
    private final IntentProperties props;

    /**
     * L2 强制注入：在 ReAct Loop 开始前自动检索知识库
     *
     * @return 注入的 knowledge context（为空则不注入）
     */
    public String preInject(IntentResult intent, String userInput) {
        if (!isL2Required(intent)) {
            return null;
        }

        try {
            // 自动调 kb_search（与 LLM 调同一个工具，走同一路径）
            Object result = toolEngine.callTool(ToolCallRequest.builder()
                .toolName("kb_search")
                .arguments(Map.of("query", userInput, "top_k", 5))
                .callerType("system")  // 标记为系统调用，不走审批
                .build());

            String context = formatContext(result);
            if (context != null && !context.isBlank()) {
                log.info("L2 知识注入: scenario={}, context_length={}",
                    intent.getScenario(), context.length());
                return context;
            }
        } catch (Exception e) {
            log.warn("L2 知识注入失败，继续执行: {}", e.getMessage());
        }

        return null;
    }

    private boolean isL2Required(IntentResult intent) {
        if (intent.isLowConfidence()) return false;

        String domain = intent.getDomain();
        String scenario = intent.getScenario();

        // L2 触发条件：知识类场景且置信度足够
        if ("knowledge".equals(domain) && intent.getConfidence() >= 0.7) {
            return true;
        }

        // 特定场景强制检索（即使 domain 不是 knowledge）
        List<String> forceRetrievalScenarios = List.of(
            "policy_query", "faq_query", "kb_search",
            "regulation_query", "compliance_check");
        if (forceRetrievalScenarios.contains(scenario)) {
            return true;
        }

        return false;
    }

    private String formatContext(Object rawResult) {
        // 将 kb_search 原始结果格式化为可读文本
        if (rawResult == null) return null;
        // ... 格式化逻辑
        return formattedContext;
    }
}
```

### 3.5 L1 工具可用模式的 System Prompt 引导

```java
// 构建 system prompt 时根据意图级别加入检索提示
private String buildRetrievalHint(IntentResult intent) {
    if ("knowledge".equals(intent.getDomain())) {
        return "";  // L2 已注入，不需要额外提示
    }

    if ("general".equals(intent.getDomain())) {
        return "";  // L0 不提示
    }

    // L1：引导 LLM 在需要时检索
    return """
        ## 知识库工具提示
        如果用户询问以下类型的问题，请使用 kb_search 工具搜索企业知识库：
        - 业务政策、制度、规范
        - 流程说明、操作方法
        - 技术文档、产品说明
        - 历史案例、经验总结
        如果用户的问题不需要外部知识即可回答，则无需调用 kb_search。
        """;
}
```

### 3.6 检索结果去重

L2 预注入 + ReAct 中 LLM 可能又调 kb_search，需要去重：

```java
// 在 McpToolEngine 中检测重复检索
public Object callTool(ToolCallRequest request) {
    if ("kb_search".equals(request.getToolName())) {
        // 检查当前 session 是否已经有预注入的 knowledge context
        if (SessionContext.hasInjectedKnowledge()) {
            // 如果新 query 与预注入的 query 相似度高，返回缓存结果
            String cachedQuery = SessionContext.getInjectedQuery();
            String newQuery = (String) request.getArguments().get("query");
            if (isSimilarQuery(cachedQuery, newQuery)) {
                return SessionContext.getInjectedResult();
            }
        }
    }
    // 正常执行
}
```

---

## 四、特殊情况处理

### 4.1 边界场景覆盖

| 场景 | 意图识别结果 | 检索策略 | 说明 |
|------|------------|---------|------|
| "报销流程是什么" | knowledge.policy_query, 0.95 | L2 强制注入 | 最典型的知识查询 |
| "帮我查一下质检标准" | knowledge.kb_search, 0.88 | L2 强制注入 | 明确要求"查" |
| "这个项目有什么风险" | document.bid_review, 0.82 | L1 工具可用 | 可能需检索历史案例 |
| "分析销售数据" | data_analysis.trend_analysis, 0.85 | L1 工具可用 | 可能需参考业务规则 |
| "你好" | general.chitchat, 0.95 | L0 不检索 | 纯问候 |
| "我不确定该怎么做" | general.chitchat, 0.40 | L1 工具可用 | 低置信度兜底，让 LLM 追问后决定 |
| "把报告转成 PDF" | document.doc_convert, 0.90 | L1 工具可用 | 格式转换不需要知识库 |
| "发邮件给张总" | communication.email, 0.92 | L0 不检索 | 通讯操作不需要知识库 |
| "给我写一份标书" | document.bid_review, 0.75 | L1 工具可用 | 写标书可能需要参考模板 |
| "服务器挂了" | system.monitor, 0.85 | L0 不检索 | 系统监控不需要知识库 |

### 4.2 边界情况

**否定句**：用户说"不用查资料，你就直接回答"

```
Intent: knowledge.policy_query, 0.90 → L2 强制注入
    但用户明确说"不用查资料"
    → 在 keyword 层增加 "不用查" "不需要搜索" 等否定词检测
    → 命中否定词 → 降级为 L1（kb_search 作为工具但不强制注入）
```

**模棱两可**：用户说"你看看这个"

```
Intent: general.chitchat, 0.40 → L1 工具可用
    → ReAct Loop 中 LLM 追问"看什么？"
    → 用户说"看看这个合同有没有问题" → 下一轮意图识别 contract_review
    → 下一轮 L1 工具可用（可能调 kb_search 查历史合同案例）
```

**模板模式下的知识检索**：模板的子 Agent 也可能需要知识库

```
模板 bid_review_team 的 compliance_expert 子 Agent
    → 子 Agent 的工具列表包含 kb_search
    → 子 Agent 在其 ReAct Loop 中自主决定调不调 kb_search
    → 主 Agent 的 L2 注入不影响子 Agent（子 Agent 独立 context）
```

---

## 五、配置项

### 5.1 设计原则

检索策略（domain/scenario → L2/L1/L0 映射）由 DB 驱动，不硬编码在 YAML 中。

**分层**：

| 配置 | 存储位置 | 说明 |
|------|---------|------|
| 路由规则 | `retrieval_routing` 表 | domain/scenario → L2/L1/L0 |
| 组件参数 | `application.yml` | 阈值、条数限制等 |

### 5.2 路由规则（DB 层）

```sql
-- V041__create_retrieval_routing.sql（MySQL）
CREATE TABLE IF NOT EXISTS `retrieval_routing` (
    `id`          BIGINT       NOT NULL AUTO_INCREMENT,
    `domain`      VARCHAR(50)  NOT NULL COMMENT '意图 domain',
    `scenario`    VARCHAR(50)  NOT NULL COMMENT '意图 scenario',
    `strategy`    VARCHAR(20)  NOT NULL COMMENT 'L2(强制注入)/L1(工具可用)/L0(不检索)',
    `priority`    INT          DEFAULT 0 COMMENT '优先级（高值优先）',
    `enabled`     TINYINT(1)   DEFAULT 1,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_domain_scenario` (`domain`, `scenario`)
);

-- 种子数据
INSERT INTO retrieval_routing (domain, scenario, strategy, priority) VALUES
('knowledge',     'policy_query',      'L2', 10),
('knowledge',     'faq_query',         'L2', 10),
('knowledge',     'kb_search',         'L2', 10),
('knowledge',     'regulation_query',  'L2', 10),
('knowledge',     'compliance_check',  'L2', 10),
('document',      'document_query',    'L1', 5),
('data_analysis', 'data_query',        'L1', 5),
('communication', 'email_write',       'L1', 5),
('system',        'system_config',     'L1', 5),
('general',       'chitchat',          'L0', 0),
('general',       'greeting',          'L0', 0)
ON DUPLICATE KEY UPDATE strategy = VALUES(strategy);
```

路由规则可通过管理 API 动态调整，无需重启服务。

### 5.3 组件参数（application.yml）

```yaml
# application.yml — KnowledgeInjector 组件参数
liteknow:
  orchestration:
    retrieval:
      strategy: intent-driven          # 可选: always-inject / tool-only / intent-driven
      min-confidence: 0.7              # 触发检索的最低意图置信度
      top-k: 5                         # 检索返回条数
      hint-in-system-prompt: true      # L1 时是否在 system prompt 加检索提示
      dedup:
        enabled: true
        similarity-threshold: 0.8      # 预注入结果与 LLM 主动检索的去重阈值
```

---

## 六、总结

Agent 是否检索知识库由**意图识别结果**决定，分三级：

- **L2 强制注入**（knowledge domain）→ 自动检索，结果拼入 system prompt，不给 LLM 选择权。适用于必须准确的业务规则查询。
- **L1 工具可用**（document/data_analysis 等）→ kb_search 作为一个工具，LLM 自主决定。适用于可能需要但不确定的场景。
- **L0 不检索**（general domain）→ kb_search 不在工具列表中。适用于纯对话。

意图识别不需要完美——分到 L1 是安全的兜底（LLM 自己判断调不调工具），分错 L2 也只是浪费一次检索。唯一需要避免的是把需要知识的请求分到 L0。
