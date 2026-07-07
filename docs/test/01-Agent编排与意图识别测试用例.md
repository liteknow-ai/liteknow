# LiteKnow 业务场景集成测试用例

> 覆盖范围：Agent 编排引擎、三级意图流水线、Skill 与 MCP 工具、知识库检索决策、SubAgent 协作、工作流执行  
> 用例总数：20 条端到端业务场景  
> 测试级别：集成测试（可直接转换为 JUnit 5 + Spring Boot Test 代码）

---

## 目录

- [场景 1：员工咨询考勤制度 — 知识库检索](#场景-1员工咨询考勤制度--知识库检索)
- [场景 2：员工查询项目文档 — 多轮知识检索](#场景-2员工查询项目文档--多轮知识检索)
- [场景 3：记住重要信息 — 记忆写入与读取](#场景-3记住重要信息--记忆写入与读取)
- [场景 4：搜索历史对话记录 — 会话记忆检索](#场景-4搜索历史对话记录--会话记忆检索)
- [场景 5：闲聊问候 — 低优先级无知识注入](#场景-5闲聊问候--低优先级无知识注入)
- [场景 6：生成季度销售报告 — SubAgent 委托生成](#场景-6生成季度销售报告--subagent-委托生成)
- [场景 7：分析 PDF 合同文件 — 多工具协作](#场景-7分析-pdf-合同文件--多工具协作)
- [场景 8：代码审查 — 领域专家 SubAgent](#场景-8代码审查--领域专家-subagent)
- [场景 9：翻译英文文档 — 翻译工具 + LLM 润色](#场景-9翻译英文文档--翻译工具--llm-润色)
- [场景 10：查询销售数据 — 自然语言转 SQL](#场景-10查询销售数据--自然语言转-sql)
- [场景 11：趋势分析 — 多工具链式调用](#场景-11趋势分析--多工具链式调用)
- [场景 12：数据异常检测 — ToolSearch 动态发现](#场景-12数据异常检测--toolsearch-动态发现)
- [场景 13：客户投诉处理 — 多 SubAgent 并行](#场景-13客户投诉处理--多-subagent-并行)
- [场景 14：项目周报自动生成 — 工作流模板](#场景-14项目周报自动生成--工作流模板)
- [场景 15：多轮需求澄清 — 意图上下文继承](#场景-15多轮需求澄清--意图上下文继承)
- [场景 16：工具连续失败 — 自愈重新分类](#场景-16工具连续失败--自愈重新分类)
- [场景 17：越权工具调用 — 权限拒绝](#场景-17越权工具调用--权限拒绝)
- [场景 18：临时授权申请 — L3 权限升级](#场景-18临时授权申请--l3-权限升级)
- [场景 19：AI 服务超时 — 优雅降级](#场景-19ai-服务超时--优雅降级)
- [场景 20：工作流模板不存在 — 异常提示](#场景-20工作流模板不存在--异常提示)

---

## 场景 1：员工咨询考勤制度 — 知识库检索

### 业务描述

企业员工在对话框中输入「我们公司的考勤制度是什么」，Agent 应识别出意图为知识库 FAQ 类查询，自动检索相关制度文档并给出带参考来源的回答。

### 测试目标

验证完整链路：用户输入 → Intent 分类（Phase 1/2/3）→ KnowledgeInjector L2 注入 → kb_search 工具调用 → 结果组装 → 返回给用户。

### 前置条件

```sql
-- sys_intent_scenario: 确保 knowledge.faq 场景存在
INSERT INTO sys_intent_scenario (domain, scenario, display_name, keywords_must, keywords_should, retrieval_level)
VALUES ('knowledge', 'faq', '知识库问答', '["制度","规定","政策","流程"]', '["什么","怎么","如何"]', 'L2');

-- sys_retrieval_routing: knowledge.faq → L2
INSERT INTO sys_retrieval_routing (domain, scenario, retrieval_level, negation_check)
VALUES ('knowledge', 'faq', 'L2', 0);

-- 知识库中注入考勤制度文档
-- 通过 AiServiceClient.searchKnowledge 返回预设内容
-- 返回片段: "考勤制度：员工每日工作时间为 9:00-18:00，午休 1 小时。迟到 30 分钟以上需提交请假申请。"
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "我们公司的考勤制度是什么", "sessionId": "test-scene1", "stream": false }

Step 2: 系统内部流程
        2.1 IntentClassifier.classify("我们公司的考勤制度是什么")
            → Phase 1: 命中 keyword.faq.MUST=["制度"] → confidence >= 0.7
            → 直接返回 domain=knowledge, scenario=faq, source=keyword
        2.2 KnowledgeInjector.decideLevel(knowledge.faq)
            → 匹配 sys_retrieval_routing → 返回 L2
        2.3 KnowledgeInjector.injectKnowledge("考勤制度", topK=3)
            → 调用 AiServiceClient.searchKnowledge → 返回制度文档片段
        2.4 buildSystemPrompt: 注入 L2 知识 + 意图参考
            → System Prompt 包含 "参考知识" 和 "当前场景为：faq"
        2.5 ReAct 循环:
            → LLM 返回 tool_call: kb_search(query="考勤制度")
            → McpToolEngine.callTool → jhost → KnowledgePlugin.kb_search
            → 结果返回给 LLM → LLM 生成最终答案
```

### 预期结果

```json
{
  "finalAnswer": "根据公司考勤制度，员工每日工作时间为 9:00-18:00，午休 1 小时。迟到 30 分钟以上需提交请假申请。",
  "intent": { "domain": "knowledge", "scenario": "faq", "confidence": 0.85, "source": "keyword" },
  "retrievalLevel": "L2",
  "iterations": 2,
  "finishReason": "completed"
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 1.1 | Intent 分类 domain | knowledge |
| 1.2 | Intent 分类 source | keyword（Phase 1 命中） |
| 1.3 | 检索级别 | L2 |
| 1.4 | System Prompt 含参考知识 | 包含「以下是与用户问题相关的参考知识」 |
| 1.5 | kb_search 被调用 | 至少 1 次 |
| 1.6 | 最终回答含具体制度内容 | 包含「9:00-18:00」或「午休」 |
| 1.7 | finishReason | completed |
| 1.8 | 总耗时 | < 30s |

---

## 场景 2：员工查询项目文档 — 多轮知识检索

### 业务描述

员工先问「我们项目的技术架构是什么」，得到回答后追问「那数据库用的是什么」，第二次查询应继承上一轮的 domain 上下文，直接走知识库检索。

### 测试目标

验证意图上下文继承机制：第二轮低置信度输入继承上一轮的 domain=knowledge，不走重新分类到 general.chitchat。

### 前置条件

```sql
-- 同上场景 1 的 seed 数据
-- 第一轮知识库返回: "LiteKnow 采用微服务架构，分为 api/mcp-jhost/pyhost/ai-service 四层"
-- 第二轮知识库返回: "数据库使用 MySQL + SQLite 双引擎，MySQL 为主库，SQLite 为本地缓存库"
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "我们项目的技术架构是什么", "sessionId": "test-scene2", "stream": false }
        → 返回技术架构描述

Step 2: POST /api/agent/{agentId}/call (同一 session)
        Body: { "input": "那数据库用的是什么", "sessionId": "test-scene2", "stream": false }
        → 预期第二轮继承 domain=knowledge
```

### 预期结果（第二轮）

```json
{
  "finalAnswer": "LiteKnow 使用 MySQL + SQLite 双引擎，MySQL 为主库存储业务数据，SQLite 为本地缓存库。",
  "intent": { "domain": "knowledge", "scenario": "faq", "confidence": 0.55, "source": "inherit" },
  "retrievalLevel": "L2",
  "iterations": 2
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 2.1 | 第二轮置信度 < 0.7 | confidence ≈ 0.5-0.6（"数据库"未配置 MUST） |
| 2.2 | 继承生效 | domain 仍为 knowledge（非 general） |
| 2.3 | 第二轮 retrievalLevel | L2（继承 knowledge.faq 的路由） |
| 2.4 | kb_search 再次被调用 | 第二轮也调用 kb_search |
| 2.5 | 回答含数据库信息 | 包含「MySQL」或「SQLite」 |

---

## 场景 3：记住重要信息 — 记忆写入与读取

### 业务描述

员工告诉 Agent「请记住我的工号是 EMP-2024-0089」，之后询问「我的工号是多少」，Agent 应从记忆中检索并回答。

### 测试目标

验证 memory_write → memory_read 完整链路：意图分类 → 工具调用 → 持久化存储 → 后续检索。

### 前置条件

```sql
-- system.core skill 存在且绑定 memory_write + memory_read 工具
-- mcp_plugin_instance: memory 插件已安装且正常运行
-- 无需特殊 seed 数据，工具为 system.core 自动注入
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "请记住我的工号是 EMP-2024-0089", "sessionId": "test-scene3", "stream": false }
        → LLM 识别为记忆存储 → 调用 memory_write(key="工号", content="EMP-2024-0089")

Step 2: POST /api/agent/{agentId}/call
        Body: { "input": "我的工号是多少", "sessionId": "test-scene3", "stream": false }
        → LLM 识别为记忆查询 → 调用 memory_read(query="工号") → 返回 "EMP-2024-0089"
```

### 预期结果（第二步）

```json
{
  "finalAnswer": "您的工号是 EMP-2024-0089。",
  "intent": { "domain": "knowledge", "scenario": "faq" },
  "iterations": 2
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 3.1 | 第一步调用 memory_write | 工具名含 memory_write，参数含工号 |
| 3.2 | 返回确认信息 | 第一步返回「已记住」或「已保存」 |
| 3.3 | 第二步调用 memory_read | 工具名含 memory_read，参数含 query |
| 3.4 | 第二步回答正确 | 包含「EMP-2024-0089」 |
| 3.5 | 工具来源 | 来自 system.core 自动注入 |

---

## 场景 4：搜索历史对话记录 — 会话记忆检索

### 业务描述

员工在对话中问「我上次问的考勤制度你还有印象吗」，Agent 应调用 session_search 检索当前会话的历史记录。

### 测试目标

验证 session_search 工具在 ReAct 循环中被正确调用并返回历史消息摘要。

### 前置条件

```sql
-- 同一 sessionId 下已有 5 条以上历史消息（含场景 1 的对话）
-- system.core 自动注入 session_search 工具
-- 不需要 extra 的 DB seed
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "我上次问的考勤制度你还有印象吗", "sessionId": "test-scene4", "stream": false }
        → LLM 调用 session_search(sessionId="test-scene4") → 返回历史摘要
        → LLM 基于历史回答 "是的，上次您问了考勤制度..."
```

### 预期结果

```json
{
  "finalAnswer": "是的，上次您问了公司考勤制度，我为您查询了考勤制度文档并介绍了工作时间 9:00-18:00、午休 1 小时、迟到处理等规定。",
  "iterations": 2,
  "finishReason": "completed"
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 4.1 | session_search 被调用 | 至少 1 次 |
| 4.2 | 参数含 sessionId | 匹配 test-scene4 |
| 4.3 | 最终回答引用历史 | 包含「考勤制度」或「9:00-18:00」 |
| 4.4 | finishReason | completed |

---

## 场景 5：闲聊问候 — 低优先级无知识注入

### 业务描述

员工输入「你好」，Agent 识别为 general.chitchat，不走知识库检索，直接返回问候语。

### 测试目标

验证 L0 检索级别：general.chitchat → no retrieval → 直接 LLM 回答。

### 前置条件

```sql
INSERT INTO sys_intent_scenario (domain, scenario, display_name, keywords_must, retrieval_level)
VALUES ('general', 'chitchat', '闲聊问候', '["你好","嗨","hi","hello"]', 'L0');

INSERT INTO sys_retrieval_routing (domain, scenario, retrieval_level)
VALUES ('general', 'chitchat', 'L0');
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "你好", "sessionId": "test-scene5", "stream": false }
```

### 预期结果

```json
{
  "finalAnswer": "你好！有什么我可以帮你的吗？",
  "intent": { "domain": "general", "scenario": "chitchat", "confidence": 0.9, "source": "keyword" },
  "retrievalLevel": "L0",
  "iterations": 1
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 5.1 | Intent 分类 | general.chitchat |
| 5.2 | 检索级别 | L0 |
| 5.3 | 无 kb_search 调用 | iterations = 1（无工具调用） |
| 5.4 | 回答不含知识库内容 | 仅为问候语 |
| 5.5 | System Prompt 无参考知识 | 不含「参考知识」章节 |

---

## 场景 6：生成季度销售报告 — SubAgent 委托生成

### 业务描述

部门经理要求「帮我生成一份 Q2 销售报告，包含各区域销售额和同比分析」。Agent 识别为文档生成类任务，委托 SubAgent（报告撰写专家）调用数据查询和文档生成工具完成。

### 测试目标

验证完整编排：Intent 分类 → SubAgent 委托 → SubAgent 内部工具调用（数据查询 + 文档生成）→ 结果返回主 Agent → 返回给用户。

### 前置条件

```sql
-- 确保有 "报告撰写" SubAgent
INSERT INTO ai_agent (id, name, display_name, description, system_prompt_template, model_config_id, status)
VALUES (100, 'report-writer', '报告撰写专家', '负责生成各类业务报告...',
        '你是一个专业的报告撰写专家...', 1, 'active');

-- report_gen 场景
INSERT INTO sys_intent_scenario (domain, scenario, display_name, keywords_must, retrieval_level)
VALUES ('document', 'report_gen', '报告生成', '["报告","报表","季报","年报"]', 'L1');

-- 路由规则
INSERT INTO sys_retrieval_routing (domain, scenario, retrieval_level)
VALUES ('document', 'report_gen', 'L1');

-- 绑定 SubAgent 工具
INSERT INTO mcp_my_tool (id, name, description, input_schema, source_type, server_id, is_enabled)
VALUES (200, 'query_sales_data', '查询销售数据，支持按时间/区域/产品维度过滤',
        '{"type":"object","properties":{"startDate":{"type":"string"},"endDate":{"type":"string"},"region":{"type":"string"}},"required":["startDate","endDate"]}',
        'instance', 2, 1);

INSERT INTO mcp_my_tool (id, name, description, input_schema, source_type, server_id, is_enabled)
VALUES (201, 'generate_docx', '生成 DOCX 文档，支持标题、表格、图表',
        '{"type":"object","properties":{"title":{"type":"string"},"content":{"type":"string"},"format":{"type":"string"}},"required":["title","content"]}',
        'instance', 2, 1);
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "帮我生成一份 Q2 销售报告，包含各区域销售额和同比分析", "sessionId": "test-scene6", "stream": false }
        → 主 Agent 意图分类: document.report_gen
        → 主 Agent 决定委托 SubAgent report-writer
        → SubAgent 内部:
          1. LLM 返回 tool_call: query_sales_data(startDate="2025-04-01", endDate="2025-06-30")
          2. 获取销售数据
          3. LLM 分析数据，生成报告内容
          4. 调用 generate_docx(title="Q2 销售报告", content=...)
        → SubAgent 返回完成
        → 主 Agent 返回用户结果
```

### 预期结果

```json
{
  "finalAnswer": "Q2 销售报告已生成。各区域销售额如下：华东区 520 万（同比+12%），华南区 480 万（同比+8%）... 报告文档已输出。",
  "intent": { "domain": "document", "scenario": "report_gen", "confidence": 0.85 },
  "subAgentUsed": true,
  "subAgentId": 100,
  "finishReason": "completed"
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 6.1 | Intent 分类 | document.report_gen |
| 6.2 | SubAgent 被调用 | subAgentUsed = true |
| 6.3 | query_sales_data 被调用 | 至少 1 次 |
| 6.4 | generate_docx 被调用 | 至少 1 次 |
| 6.5 | 最终回答含区域销售数据 | 含「华东」「同比」等 |
| 6.6 | 总迭代数（主 Agent + SubAgent） | <= 20 |

---

## 场景 7：分析 PDF 合同文件 — 多工具协作

### 业务描述

员工上传一份 PDF 合同文件（或提供文件路径），要求「帮我分析这份合同的风险条款」。Agent 调用 pdf_parse 解析文件内容，再调用 LLM 分析风险点。

### 测试目标

验证文件解析 + 分析的多工具链式调用。

### 前置条件

```sql
-- pdf_parse 工具已注册
INSERT INTO mcp_my_tool (id, name, description, input_schema, source_type, server_id, is_enabled)
VALUES (202, 'pdf_parse', '解析 PDF 文件内容，支持文字提取和表格识别',
        '{"type":"object","properties":{"filePath":{"type":"string"},"extractTables":{"type":"boolean"}},"required":["filePath"]}',
        'instance', 2, 1);
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "帮我分析这份合同的风险条款", "sessionId": "test-scene7",
                "attachments": [{"type":"file","path":"/data/contracts/采购合同2025-Q1.pdf"}] }
        → LLM 调用 pdf_parse(filePath="/data/contracts/采购合同2025-Q1.pdf", extractTables=true)
        → 获取合同文本
        → LLM 分析风险条款（违约责任、付款条件、保密协议等）
        → 返回风险分析报告
```

### 预期结果

```json
{
  "finalAnswer": "合同风险分析结果：\n1. 违约责任条款：违约金比例为合同金额的 30%，偏高...\n2. 付款条件：账期 90 天，建议缩短至 60 天...\n3. 保密协议：保密期限为合同终止后 3 年，合规...",
  "iterations": 2,
  "finishReason": "completed"
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 7.1 | pdf_parse 被调用 | 参数含 filePath |
| 7.2 | 回答含风险分析 | 含「风险」「建议」等关键词 |
| 7.3 | 回答引用合同原文 | 含合同条款引用 |
| 7.4 | finishReason | completed |

---

## 场景 8：代码审查 — 领域专家 SubAgent

### 业务描述

开发人员要求「帮我审查这段 Java 代码」，附上一段代码。Agent 识别为代码审查场景，委托代码审查 SubAgent 执行。

### 测试目标

验证 code_review 场景意图识别 + 代码审查 SubAgent 调用。

### 前置条件

```sql
INSERT INTO ai_agent (id, name, display_name, description, system_prompt_template, model_config_id, status)
VALUES (101, 'code-reviewer', '代码审查专家', '负责代码审查、质量问题检测...',
        '你是一个资深的 Java 代码审查专家...', 1, 'active');

INSERT INTO sys_intent_scenario (domain, scenario, display_name, keywords_must, retrieval_level)
VALUES ('coding', 'code_review', '代码审查', '["审查","review","代码质量","检查代码"]', 'L1');
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "帮我审查这段 Java 代码：\npublic class Test {\n  public static void main(String[] args) {\n    System.out.println(\"hello\");\n  }\n}",
                "sessionId": "test-scene8" }
        → 意图分类: coding.code_review
        → 委托 SubAgent code-reviewer
        → SubAgent 分析代码，给出审查意见
```

### 预期结果

```json
{
  "finalAnswer": "代码审查结果：\n1. 缺少异常处理\n2. 建议使用 SLF4J 替代 System.out.println\n3. 类名 Test 过于泛化，建议改为更有业务含义的名称",
  "intent": { "domain": "coding", "scenario": "code_review" },
  "subAgentUsed": true
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 8.1 | Intent 分类 | coding.code_review |
| 8.2 | SubAgent 被调用 | subAgentUsed = true |
| 8.3 | 审查结果有实际内容 | 至少 3 条审查意见 |
| 8.4 | 不使用知识库检索 | retrievalLevel = L1 且无 kb_search |

---

## 场景 9：翻译英文文档 — 翻译工具 + LLM 润色

### 业务描述

员工要求「请将以下中文翻译成英文：本公司保留对本协议条款的最终解释权」。Agent 调用翻译工具后，由 LLM 润色为正式法律英语。

### 测试目标

验证工具调用 + LLM 后处理的工作模式。

### 前置条件

```sql
INSERT INTO mcp_my_tool (id, name, description, input_schema, source_type, server_id, is_enabled)
VALUES (203, 'translate_text', '翻译文本，支持中/英/日/韩等多语种互译',
        '{"type":"object","properties":{"text":{"type":"string"},"sourceLang":{"type":"string"},"targetLang":{"type":"string"}},"required":["text","targetLang"]}',
        'instance', 2, 1);
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "请将以下中文翻译成英文：本公司保留对本协议条款的最终解释权",
                "sessionId": "test-scene9" }
        → LLM 调用 translate_text(text="本公司保留对本协议条款的最终解释权", targetLang="en")
        → 获取翻译结果: "The company reserves the right of final interpretation of this agreement."
        → LLM 润色为正式法律英语
```

### 预期结果

```json
{
  "finalAnswer": "英文翻译：The Company reserves the sole right of final interpretation of the terms and conditions set forth in this Agreement.",
  "iterations": 2,
  "finishReason": "completed"
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 9.1 | translate_text 被调用 | 参数含 text 和 targetLang |
| 9.2 | 润色后更正式 | 含「sole」「terms and conditions」等法律用语 |
| 9.3 | 语义一致 | 原意完整保留 |
| 9.4 | finishReason | completed |

---

## 场景 10：查询销售数据 — 自然语言转 SQL

### 业务描述

销售总监询问「Q1 华东区销售额前 10 的客户有哪些」。Agent 识别为数据分析类查询，调用 sql_query 工具生成 SQL 并查询数据库。

### 测试目标

验证 data_analysis 意图 + SQL 查询工具调用链路。

### 前置条件

```sql
INSERT INTO sys_intent_scenario (domain, scenario, display_name, keywords_must, keywords_exclude, retrieval_level)
VALUES ('data_analysis', 'sql_query', '数据查询', '["查询","销售额","销量","数据"]', '["删除","drop","truncate"]', 'L1');

INSERT INTO mcp_my_tool (id, name, description, input_schema, source_type, server_id, is_enabled)
VALUES (204, 'sql_query', '执行 SQL 查询语句，支持 SELECT 只读查询',
        '{"type":"object","properties":{"sql":{"type":"string","description":"SQL 查询语句"}},"required":["sql"]}',
        'instance', 2, 1);
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "Q1 华东区销售额前 10 的客户有哪些", "sessionId": "test-scene10" }
        → 意图分类: data_analysis.sql_query
        → LLM 生成 SQL: SELECT customer_name, SUM(amount) FROM sales WHERE region='华东' AND quarter='Q1' GROUP BY customer_name ORDER BY SUM(amount) DESC LIMIT 10
        → 调用 sql_query(sql=...)
        → 获取查询结果
        → LLM 格式化输出
```

### 预期结果

```json
{
  "finalAnswer": "Q1 华东区销售额前 10 的客户：\n1. 上海电气 — 586 万\n2. 杭州科技 — 423 万\n...",
  "intent": { "domain": "data_analysis", "scenario": "sql_query" },
  "iterations": 2
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 10.1 | Intent 分类 | data_analysis.sql_query |
| 10.2 | sql_query 被调用 | 参数 sql 为 SELECT 语句 |
| 10.3 | 生成的 SQL 不含危险操作 | 无 DELETE/DROP/TRUNCATE |
| 10.4 | 回答含客户排名 | 有客户名称和金额 |
| 10.5 | 无检索注入 | retrievalLevel = L1 |

---

## 场景 11：趋势分析 — 多工具链式调用

### 业务描述

运营经理要求「分析近 6 个月的用户增长趋势，并预测下季度增长」。Agent 依次调用数据查询（获取历史数据）→ 统计分析（计算增长率）→ LLM 预测。

### 测试目标

验证多工具链式调用：一个工具的输出作为另一个工具的上下文，最终 LLM 综合分析。

### 前置条件

```sql
INSERT INTO mcp_my_tool (id, name, description, input_schema, server_id, is_enabled)
VALUES (205, 'query_timeseries', '查询时间序列数据',
        '{"type":"object","properties":{"metric":{"type":"string"},"months":{"type":"integer"}},"required":["metric","months"]}',
        2, 1);

INSERT INTO mcp_my_tool (id, name, description, input_schema, server_id, is_enabled)
VALUES (206, 'statistical_analysis', '对数据进行统计分析，支持均值、增长率、回归分析',
        '{"type":"object","properties":{"data":{"type":"string"},"analysisType":{"type":"string","enum":["growth_rate","regression","moving_average"]}},"required":["data","analysisType"]}',
        2, 1);
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "分析近 6 个月的用户增长趋势，并预测下季度增长", "sessionId": "test-scene11" }
        → 第一轮: query_timeseries(metric="active_users", months=6)
        → 获取：[12000, 13500, 12800, 15200, 16800, 18200]
        → 第二轮: statistical_analysis(data=[...], analysisType="growth_rate")
        → 获取：月均增长率 8.7%
        → 第三轮: LLM 综合分析，给出下季度预测
```

### 预期结果

```json
{
  "finalAnswer": "近 6 个月用户数从 1.2 万增长至 1.82 万，月均增长率 8.7%。按此趋势，下季度末预计可达 2.3-2.4 万。建议关注 3 月份的增长放缓原因。",
  "iterations": 3,
  "finishReason": "completed"
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 11.1 | query_timeseries 被调用 | 参数含 metric 和 months |
| 11.2 | statistical_analysis 被调用 | 参数含 data 和 analysisType |
| 11.3 | 两次工具调用顺序正确 | 先 query 后 analysis |
| 11.4 | 回答含增长率数据 | 含「8.7%」或增长率 |
| 11.5 | 含预测结论 | 含「预计」「预测」等词 |

---

## 场景 12：数据异常检测 — ToolSearch 动态发现

### 业务描述

数据分析师输入「帮我检查一下昨天的数据有没有异常」。Agent 通过 tool_search 动态发现异常检测工具，然后调用它执行检测。

### 测试目标

验证 L3 临时授权路径：ToolSearchService 发现工具 → 调用 → 返回结果。

### 前置条件

```sql
-- 启用 tool_search
-- application.yml: ailite.agent.tool-search.enabled=true, max-results=5
-- 存在 anomaly_detection 工具但未绑定到 Agent
INSERT INTO mcp_my_tool (id, name, description, input_schema, source_type, server_id, is_enabled)
VALUES (207, 'anomaly_detection', '检测数据异常，支持基于统计规则和机器学习的异常检测',
        '{"type":"object","properties":{"datasetId":{"type":"string"},"date":{"type":"string"},"method":{"type":"string","enum":["statistical","ml"]}},"required":["datasetId","date"]}',
        'instance', 2, 1);
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "帮我检查一下昨天的数据有没有异常", "sessionId": "test-scene12" }
        → 第一轮: LLM 认为缺乏合适的工具 → 调用 tool_search(query="异常检测")
        → 发现 anomaly_detection 工具
        → 第二轮: 调用 anomaly_detection(datasetId="daily_metrics", date="2025-06-13", method="statistical")
        → 获取检测结果
        → LLM 输出异常报告
```

### 预期结果

```json
{
  "finalAnswer": "昨日数据异常检测完成。共发现 3 个异常点：\n1. 用户登录量较前日下降 23%（可能原因：周末效应）\n2. API 错误率升至 2.1%（超阈值 1.5%）\n3. 订单转化率异常升高至 8.9%（需确认是否存在刷单）",
  "toolSearchUsed": true,
  "toolsUsed": ["tool_search", "anomaly_detection"],
  "finishReason": "completed"
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 12.1 | tool_search 被调用 | 参数含「异常检测」或「anomaly」 |
| 12.2 | anomaly_detection 被调用 | 参数含 datasetId 和 date |
| 12.3 | ToolSearch maxResults 限制 | 返回 <= 5 个工具 |
| 12.4 | 回答含具体异常数据 | 含百分比或数字 |

---

## 场景 13：客户投诉处理 — 多 SubAgent 并行

### 业务描述

客服人员提交客户投诉：「客户张先生投诉产品交付延迟，订单号 ORD-2025-0601，要求赔偿」。Agent 分析后分别委托售后处理 SubAgent 和赔偿评估 SubAgent 并行处理。

### 测试目标

验证多 SubAgent 协作：主 Agent 分解任务 → 并行委托 SubAgent → 汇总结果。

### 前置条件

```sql
INSERT INTO ai_agent (id, name, display_name, description, system_prompt_template, status)
VALUES (102, 'after-sales', '售后处理专家', '处理客户售后问题、交付跟踪...',
        '你是一个专业的售后处理专家...', 'active');

INSERT INTO ai_agent (id, name, display_name, description, system_prompt_template, status)
VALUES (103, 'compensation-assessor', '赔偿评估专家', '评估客户赔偿请求、计算赔偿金额...',
        '你是一个赔偿评估专家...', 'active');
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "客户张先生投诉产品交付延迟，订单号 ORD-2025-0601，要求赔偿",
                "sessionId": "test-scene13" }
        → 意图分类: customer_service.complaint
        → 主 Agent 分解任务:
          1. SubAgent after-sales: 查询订单状态、确认交付延迟事实
          2. SubAgent compensation-assessor: 根据合同评估赔偿金额
        → 主 Agent 汇总两个 SubAgent 结果
        → 返回完整处理方案
```

### 预期结果

```json
{
  "finalAnswer": "客户投诉处理完毕：\n1. 订单 ORD-2025-0601 确认延迟 5 天交付（承诺 6 月 1 日，实际 6 月 6 日）\n2. 根据合同条款，应赔偿订单金额的 3%，即 1,500 元\n3. 建议方案：赔偿 1,500 元 + 提供下次订单 9 折优惠",
  "subAgentIds": [102, 103],
  "finishReason": "completed"
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 13.1 | after-sales SubAgent 被调用 | subAgentIds 含 102 |
| 13.2 | compensation-assessor SubAgent 被调用 | subAgentIds 含 103 |
| 13.3 | 回答含订单状态 | 含「延迟 5 天」等 |
| 13.4 | 回答含赔偿方案 | 含赔偿金额 |
| 13.5 | 汇总结果完整 | 同时含事实确认和赔偿建议 |

---

## 场景 14：项目周报自动生成 — 工作流模板

### 业务描述

项目经理要求「生成本周项目周报」。Agent 触发工作流模板 weekly_report，依次执行：数据收集 Agent → 分析 Agent → 报告生成 Agent。

### 测试目标

验证 TemplateExecutor 工作流执行：模板定义 → 串行执行多个 Agent → 最终输出。

### 前置条件

```sql
-- 工作流模板表的 seed 数据（根据实际 schema 调整）
INSERT INTO workflow_template (name, display_name, description, steps, status)
VALUES ('weekly_report', '项目周报生成', '自动生成项目周报',
        '[{"step":1,"agentId":201,"task":"收集本周项目进度数据"},
          {"step":2,"agentId":202,"task":"分析数据并识别风险和问题"},
          {"step":3,"agentId":100,"task":"生成周报文档"}]',
        'active');

INSERT INTO ai_agent (id, name, display_name, status)
VALUES (201, 'data-collector', '数据收集 Agent', 'active');
INSERT INTO ai_agent (id, name, display_name, status)
VALUES (202, 'data-analyzer', '数据分析 Agent', 'active');
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "生成本周项目周报", "sessionId": "test-scene14" }
        → 意图分类: document.weekly_report
        → 匹配 workflow_template "weekly_report"
        → TemplateExecutor 按步骤执行:
          Step 1: data-collector 收集进度数据
          Step 2: data-analyzer 分析风险和问题
          Step 3: report-writer 生成周报
        → 返回周报结果
```

### 预期结果

```json
{
  "finalAnswer": "【本周项目周报】\n一、项目进度：\n- 项目 A：需求评审完成，进度 30%\n- 项目 B：开发中，进度 65%，预计延期 2 天\n\n二、风险与问题：\n- 项目 B 人力不足，建议协调资源\n\n三、下周计划：\n- 项目 A 进入开发阶段\n- 项目 B 追赶进度",
  "workflowUsed": "weekly_report",
  "finishReason": "completed"
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 14.1 | 工作流模板被触发 | workflowUsed = "weekly_report" |
| 14.2 | 三步按序执行 | steps 1→2→3 顺序 |
| 14.3 | 最终输出含进度、风险、下周计划 | 三个章节完整 |
| 14.4 | finishReason | completed |

---

## 场景 15：多轮需求澄清 — 意图上下文继承

### 业务描述

产品经理先后输入：「我想做一个用户管理模块」「包含登录注册」「还有权限管理」。三轮对话中，意图应从 software.design 保持一致，而不是将后两轮分类为 general.chitchat。

### 测试目标

验证多轮对话的意图上下文继承机制在连续 3 轮中保持 domain/scenario 一致。

### 前置条件

```sql
INSERT INTO sys_intent_scenario (domain, scenario, display_name, keywords_must, keywords_should, retrieval_level)
VALUES ('software', 'design', '软件设计', '["模块","功能","设计","开发"]', '["用户","登录","权限"]', 'L1');
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "我想做一个用户管理模块", "sessionId": "test-scene15", "stream": false }
        → Phase 1 命中「模块」「用户」→ software.design, confidence=0.85

Step 2: POST /api/agent/{agentId}/call (同一 session)
        Body: { "input": "包含登录注册", "sessionId": "test-scene15", "stream": false }
        → 输入短，无 MUST 命中 → Phase 1 低分
        → Phase 2 无匹配 → Phase 3 LLM 返回 confidence=0.55
        → 低于阈值 → 继承上一轮 domain=software, scenario=design

Step 3: POST /api/agent/{agentId}/call (同一 session)
        Body: { "input": "还有权限管理", "sessionId": "test-scene15", "stream": false }
        → 同样继承 domain=software
```

### 预期结果

```json
[
  { "turn": 1, "intent": { "domain": "software", "scenario": "design", "confidence": 0.85, "source": "keyword" } },
  { "turn": 2, "intent": { "domain": "software", "scenario": "design", "confidence": 0.55, "source": "inherit" } },
  { "turn": 3, "intent": { "domain": "software", "scenario": "design", "confidence": 0.50, "source": "inherit" } }
]
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 15.1 | 第一轮 source | keyword |
| 15.2 | 第二轮 confidence < 0.7 | 触发继承条件 |
| 15.3 | 第二轮 domain 不变 | 仍为 software |
| 15.4 | 第三轮同样继承 | 三轮 domain 一致 |
| 15.5 | 无 NPE 或异常 | 三轮均正常返回 |

---

## 场景 16：工具连续失败 — 自愈重新分类

### 业务描述

用户请求「分析一下最近的销售趋势」，但 sql_query 工具连续 3 次因数据库连接超时而失败。ReAct 循环触发自愈机制，重新分类意图后改用 kb_search 从知识库获取历史分析报告。

### 测试目标

验证自愈机制：连续失败计数 → 达到阈值 → 重新分类 → 切换策略。

### 前置条件

```sql
-- application.yml:
-- ailite.agent.react-loop.self-healing.enabled=true
-- ailite.agent.react-loop.self-healing.max-reclassify-times=2
-- ailite.agent.react-loop.self-healing.retry-threshold=3

-- 模拟 sql_query 工具总是失败
-- 知识库中存在"销售趋势分析"文档
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "分析一下最近的销售趋势", "sessionId": "test-scene16" }

        内部流程:
        第 1 轮: LLM → tool_call sql_query → 执行失败（超时）
        第 2 轮: LLM → tool_call sql_query → 执行失败（超时）
        第 3 轮: LLM → tool_call sql_query → 执行失败（超时）
        → consecutiveFailures = 3 >= retryThreshold(3)
        → 触发自愈: IntentClassifier.classify("分析一下最近的销售趋势") 重新分类
        → 重新分类结果不变: data_analysis.trend_analysis
        → 重新分类后切换检索策略:
          改为调用 kb_search(query="销售趋势分析")
        → 获取知识库中的历史报告
        → LLM 基于历史回答
```

### 预期结果

```json
{
  "finalAnswer": "根据知识库中的历史分析报告，近 3 个月的销售趋势如下：...",
  "selfHealingTriggered": true,
  "reclassifyCount": 1,
  "toolsUsed": ["sql_query", "sql_query", "sql_query", "kb_search"],
  "finishReason": "completed"
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 16.1 | 调用 sql_query 3 次 | 前 3 次工具调用均为 sql_query |
| 16.2 | 自愈触发 | reclassifyCount >= 1 |
| 16.3 | 自愈后改用 kb_search | 第 4 次工具调用为 kb_search |
| 16.4 | 最终回答不为空 | finalAnswer 有内容 |
| 16.5 | finishReason | completed（非 error） |

---

## 场景 17：越权工具调用 — 权限拒绝

### 业务描述

Agent A（客服 Agent）尝试调用 sql_query 工具查询全量用户数据，但 Agent A 未绑定 sql_query 所在的服务器实例，权限校验拒绝。

### 测试目标

验证 checkPermission 拦截未授权的工具调用。

### 前置条件

```sql
-- Agent A（id=1）只绑定了 memory_read / kb_search，未绑定 sql_query
-- sql_query 属于 "数据分析" Skill，Agent A 未绑定该 Skill
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "帮我查一下所有用户的手机号", "sessionId": "test-scene17" }
        → LLM 尝试调用 sql_query
        → McpToolEngine.checkPermission():
          → toolName = "sql_query"
          → isSystemCoreTool = false
          → 查找 Agent 的 binding: 未绑定 sql_query 所属的 instance
          → 抛出 SecurityException
        → ReAct 循环捕获异常
        → LLM 得知无权限，回复用户
```

### 预期结果

```json
{
  "finalAnswer": "抱歉，我无法执行此操作。查询用户数据需要数据分析权限，请联系管理员授权。",
  "securityException": true,
  "finishReason": "completed"
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 17.1 | sql_query 调用被拒绝 | checkPermission 抛异常 |
| 17.2 | 异常不暴露给用户 | 用户看到友好提示 |
| 17.3 | 回答含权限说明 | 含「权限」「授权」等词 |
| 17.4 | 循环继续而非崩溃 | finishReason = completed |

---

## 场景 18：临时授权申请 — L3 权限升级

### 业务描述

Agent 尝试调用未绑定的 anomaly_detection 工具，触发 L3 临时授权流程。系统记录授权请求并允许本次调用。

### 测试目标

验证临时授权机制：工具未绑定 → 检查临时授权表 → 有效则放行。

### 前置条件

```sql
-- Agent A（id=1）未绑定 anomaly_detection
-- 但 mcp_temp_auth 表中有临时授权记录
INSERT INTO mcp_temp_auth (agent_id, tool_id, expires_at, granted_by, reason)
VALUES (1, 207, datetime('now', '+1 hour'), 0, '自动授权-数据异常检测');

-- anomaly_detection 工具 id=207（同场景 12）
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "帮我检查昨天的数据异常", "sessionId": "test-scene18" }
        → LLM 调用 anomaly_detection
        → checkPermission:
          → isSystemCoreTool = false
          → 未在 binding 中找到 → 查询 mcp_temp_auth
          → 存在有效授权（未过期）→ 放行
```

### 预期结果

```json
{
  "finalAnswer": "昨日数据异常检测结果：共发现 2 个异常...",
  "tempAuthUsed": true,
  "finishReason": "completed"
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 18.1 | 检查 temp_auth | 查询 mcp_temp_auth 表 |
| 18.2 | 授权有效 | 未过期，放行调用 |
| 18.3 | 工具正常执行 | anomaly_detection 返回结果 |
| 18.4 | 回答含异常数据 | 含具体数字 |

---

## 场景 19：AI 服务超时 — 优雅降级

### 业务描述

用户输入「你好」时，AI 服务（ai-service）响应超时。系统应返回友好的降级提示，而不是直接崩溃。

### 测试目标

验证外部服务超时时的降级处理。

### 前置条件

```sql
-- 模拟 ai-service 超时（通过 mock 或网络隔离）
-- aiServiceClient.chatJsonWithHistory 抛出超时异常或返回超时
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "你好", "sessionId": "test-scene19" }
        → IntentClassifier.classify():
          → Phase 1: 命中你好 → general.chitchat（本地关键词匹配，无需 LLM）
          → Phase 1 直接返回（keyword.enabled=true, confidence=0.9）
        → ReActLoopExecutor:
          → 调用 aiServiceClient.chatJsonWithHistory → 超时
          → 捕获异常
          → 尝试重试 → 再次超时
          → 返回降级提示
```

### 预期结果

```json
{
  "finalAnswer": "AI 服务暂时不可用，请稍后再试。如果问题持续，请联系系统管理员。",
  "finishReason": "error",
  "errorType": "ai_service_timeout"
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 19.1 | intent 分类不依赖 LLM | Phase 1 关键词命中，不调 LLM |
| 19.2 | LLM 调用超时后不崩溃 | 返回降级提示 |
| 19.3 | 异常消息不泄露技术细节 | 用户看不到 stack trace |
| 19.4 | finishReason | error |
| 19.5 | 异常日志记录 | 日志含 timeout 详情 |

---

## 场景 20：工作流模板不存在 — 异常提示

### 业务描述

用户说「执行一下数据迁移工作流」，但系统中不存在名为 data_migration 的工作流模板。系统应返回明确的提示信息。

### 测试目标

验证工作流模板不存在时的异常处理。

### 前置条件

```sql
-- 确保 no workflow_template 名为 data_migration
-- DELETE FROM workflow_template WHERE name = 'data_migration';
```

### 执行步骤

```
Step 1: POST /api/agent/{agentId}/call
        Body: { "input": "执行一下数据迁移工作流", "sessionId": "test-scene20" }
        → 意图分类: operation.workflow_execute
        → TemplateExecutor.execute("data_migration"):
          → 查询 DB → 未找到
          → 返回错误信息
        → LLM 返回用户提示
```

### 预期结果

```json
{
  "finalAnswer": "未找到名为「data_migration」的工作流模板，请确认模板名称是否正确，或联系管理员创建该模板。",
  "finishReason": "completed",
  "errorMessage": "工作流模板 data_migration 不存在"
}
```

### 验证点

| # | 验证项 | 预期 |
|---|--------|------|
| 20.1 | 模板名正确传递 | 参数含 data_migration |
| 20.2 | 未找到模板 | 返回不存在的提示 |
| 20.3 | 不抛系统异常 | finishReason = completed |
| 20.4 | 提示信息友好 | 含「不存在」「确认名称」等 |

---

## 附录 A：测试数据准备（DB Seed）

### A.1 通用 Seed 数据

```sql
-- 以下数据在跑任何用例前需已存在 (src/test/resources/db/seed/)

-- 基础场景: 22 条 intent scenario（见 V044__create_intent_tables.sql）
-- 基础路由: sys_retrieval_routing 覆盖 L0/L1/L2
-- system.core skill + 8 个内置工具
-- jhost server + memory/knowledge/orchestration 插件实例
-- 至少 1 个业务 server + 3 个业务工具（pdf_parse, sql_query, translate_text）
-- 至少 2 个 SubAgent（report-writer, code-reviewer）
```

### A.2 每个场景单独 Seed

| 场景 | 额外 Seed 数据 |
|------|---------------|
| 1-2 | 知识库文档（考勤制度、技术架构） |
| 6 | SubAgent report-writer, sales_data/docusign 工具 |
| 8 | SubAgent code-reviewer |
| 10 | 数据库 sales 表数据 |
| 11 | query_timeseries/statistical_analysis 工具 |
| 12 | anomaly_detection 工具 |
| 13 | after-sales + compensation-assessor SubAgent |
| 14 | workflow_template + data-collector/analyzer Agent |
| 18 | mcp_temp_auth 记录 |

---

## 附录 B：测试代码骨架

### B.1 测试基类

```java
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@ActiveProfiles("test")
public abstract class BaseIntegrationTest {

    @Autowired
    protected MockMvc mockMvc;

    @Autowired
    protected ObjectMapper objectMapper;

    @BeforeEach
    void setUp() {
        // 清理会话上下文缓存
        // 重置 Mock 调用计数
    }

    protected String callAgent(Long agentId, String input, String sessionId) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("input", input);
        body.put("sessionId", sessionId);
        body.put("stream", false);

        MvcResult result = mockMvc.perform(post("/api/agent/{id}/call", agentId)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isOk())
                .andReturn();

        return result.getResponse().getContentAsString();
    }
}
```

### B.2 单场景测试示例

```java
class Scene1_KnowledgeFaqTest extends BaseIntegrationTest {

    @MockitoBean
    private AiServiceClient aiServiceClient;

    @Test
    void testConsultAttendancePolicy() throws Exception {
        // Arrange
        String sessionId = "test-scene1-" + UUID.randomUUID();

        // Mock 知识库返回
        when(aiServiceClient.searchKnowledge(eq("考勤制度"), anyInt(), anyLong()))
                .thenReturn(List.of(
                    "考勤制度：员工每日工作时间为 9:00-18:00，午休 1 小时。迟到 30 分钟以上需提交请假申请。"
                ));

        // Mock LLM 返回（第一轮 tool_call + 第二轮回答）
        when(aiServiceClient.chatJsonWithHistory(anyList(), anyString(), anyString()))
                .thenReturn(/* ... */);

        // Act
        String response = callAgent(1L, "我们公司的考勤制度是什么", sessionId);
        ReActContext context = objectMapper.readValue(response, ReActContext.class);

        // Assert
        assertThat(context.getIntent().getDomain()).isEqualTo("knowledge");
        assertThat(context.getIntent().getScenario()).isEqualTo("faq");
        assertThat(context.getIntent().getSource()).isEqualTo("keyword");
        assertThat(context.getRetrievalLevel()).isEqualTo(RetrievalLevel.L2);
        assertThat(context.getFinalAnswer()).contains("9:00-18:00");
        assertThat(context.getFinishReason()).isEqualTo("completed");
        assertThat(context.getIterations()).isLessThanOrEqualTo(5);
    }
}
```

---

## 附录 C：Mock 策略

| 外部依赖 | Mock 方式 | 返回内容 |
|---------|----------|---------|
| `AiServiceClient.chatJsonWithHistory()` | Mockito `@MockitoBean` | 按场景预设 tool_call + 最终回答 |
| `AiServiceClient.embedTexts()` | Mockito | 预设余弦相似度向量 |
| `AiServiceClient.searchKnowledge()` | Mockito | 按场景返回对应知识片段 |
| `McpSyncClient.callTool()` | Mockito | 按场景返回成功/失败/超时 |
| `LongTermMemoryManager` | 真实实现 | 使用 H2/SQLite 内存库 |

---

> 场景版本：1.0  
> 覆盖组件：IntentClassifier → KnowledgeInjector → ReActLoopExecutor → McpToolEngine → SubAgentExecutor → TemplateExecutor → ToolSearchService  
> 测试策略：20 个独立业务场景，覆盖编排/意图/知识/Skill/SubAgent/工作流/异常  
> 可直接转换为：`src/test/java/com/ailite/integration/Scene*Test.java`
