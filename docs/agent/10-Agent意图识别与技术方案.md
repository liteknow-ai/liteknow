# LiteKnow Agent 意图识别与技术方案

> 范围：用户输入 → 意图分类 → 参数提取 → 编排决策的完整链路  
> 目标：支撑企业级客户常见业务场景的精准意图识别  
> 前置依赖：`09-Agent编排方案.md`（本方案的输出端）

---

## 目录

1. [问题与目标](#一问题与目标)
2. [企业意图分类体系](#二企业意图分类体系)
3. [整体架构](#三整体架构)
4. [三级识别流水线](#四三级识别流水线)
5. [意图 → 编排映射](#五意图--编排映射)
6. [企业场景覆盖清单](#六企业场景覆盖清单)
7. [边界情况处理](#七边界情况处理)
8. [实现设计](#八实现设计)
9. [评估与迭代](#九评估与迭代)
10. [竞品分析与借鉴](#十竞品分析与借鉴)
11. [配置项](#十一配置项)

---

## 一、问题与目标

### 1.1 当前缺失

现有架构中，`TeamIntentMatcher` 只做简单的 keyword 匹配，没有完整的意图识别层：

- 无法区分"查个天气"和"分析一下这些数据"
- 无法提取用户意图中的关键参数（时间范围、业务类型、输出格式）
- 没有企业场景分类体系，模板匹配全靠关键词硬碰
- 无法量化"这个请求多复杂"，编排决策缺少依据

### 1.2 目标

| 维度 | 目标 | 衡量 |
|------|------|------|
| 识别精度 | 高频场景（Top 20）意图识别准确率 ≥ 90% | 人工标注测试集 |
| 覆盖度 | 企业场景分类体系覆盖 ≥ 80% 真实用户请求 | 线上日志回放 |
| 延迟 | P99 意图识别耗时 ≤ 200ms（含 embedding） | APM 监控 |
| 可扩展 | 新增业务场景无需重启服务，5 分钟内生效 | 配置热加载 |

### 1.3 设计原则

- **不把复杂度判断硬编码在意图层**：意图识别只管"是什么场景"，不管"有多复杂"
- **匹配不是分类**：匹配到模板就走模板，没匹配到就走 ReAct
- **渐进式识别**：从最快最便宜的方法开始（keyword → embedding → LLM），命中即返回

---

## 二、企业意图分类体系

### 2.1 三级分类法

```
一级：领域（Domain）        →  用户请求属于哪个业务域
  └─ 二级：场景（Scenario）  →  在这个域下的具体场景
       └─ 三级：动作（Action） →  在这个场景下要做什么
```

**示例**：

```
用户输入："把这份标书评审一下，重点看合规性和价格风险"
    ├─ Domain:    document（文档处理）
    ├─ Scenario:  bid_review（标书评审）
    └─ Action:    analyze（分析评审）
```

### 2.2 企业意图分类表

#### Domain 层（一级，6 大类）

| Domain 编码 | Domain 名称 | 说明 |
|------------|------------|------|
| `document` | 文档处理 | 文档生成、评审、转换、解析 |
| `data_analysis` | 数据分析 | 数据查询、统计、可视化 |
| `knowledge` | 知识问答 | 知识库检索、FAQ、政策查询 |
| `communication` | 沟通协作 | 通知、审批、邮件、IM |
| `system` | 系统管理 | 配置、监控、权限、日志 |
| `general` | 通用对话 | 闲聊、简单问答 |

#### Scenario 层（二级，20 个预置场景）

| Domain | Scenario | 名称 | 触发特征词 |
|--------|----------|------|-----------|
| document | `bid_review` | 标书/合同评审 | 标书、合同、投标、评审、合规 |
| document | `report_gen` | 报告生成 | 周报、月报、报告、汇总、生成 |
| document | `doc_parse` | 文档解析/提取 | 解析、提取、读取、分析文件 |
| document | `doc_convert` | 格式转换 | 转PDF、转Word、格式转换、导出 |
| document | `doc_translate` | 翻译 | 翻译、译成、英文版 |
| data_analysis | `sql_query` | 数据查询 | 查询、统计、多少、列表 |
| data_analysis | `trend_analysis` | 趋势分析 | 趋势、变化、对比、同比增长 |
| data_analysis | `anomaly_detect` | 异常检测 | 异常、警报、问题、排查 |
| data_analysis | `dashboard_gen` | 图表/仪表盘生成 | 图表、可视化、仪表盘、大屏 |
| knowledge | `kb_search` | 知识检索 | 查一下、搜索、有没有、规定 |
| knowledge | `faq_query` | 常见问题 | 怎么、如何、能不能、怎么做 |
| knowledge | `policy_query` | 政策/制度查询 | 制度、政策、流程、规范 |
| communication | `notify` | 消息通知 | 通知、提醒、告知、发送 |
| communication | `approval` | 审批 | 审批、同意、通过、待办 |
| communication | `email` | 邮件 | 邮件、发送给、抄送 |
| system | `monitor` | 系统监控 | 状态、负载、异常、健康 |
| system | `config` | 配置管理 | 配置、设置、修改、调整 |
| system | `permission` | 权限管理 | 权限、角色、授权、访问 |
| general | `greeting` | 问候 | 你好、嗨、早上好 |
| general | `chitchat` | 闲聊 | 其他非业务对话 |

#### Action 层（三级）

| Action | 说明 | 示例 |
|--------|------|------|
| `create` | 创建/生成 | 创建报告、生成文档 |
| `analyze` | 分析/评审 | 分析数据、评审标书 |
| `query` | 查询/检索 | 查数据、搜索知识 |
| `convert` | 转换/导出 | 转格式、导出文件 |
| `send` | 发送/通知 | 发邮件、发通知 |
| `approve` | 审批 | 批准申请 |
| `configure` | 配置 | 改设置、加权限 |
| `monitor` | 监控 | 看状态、查健康 |

### 2.3 客户扩展

客户可通过配置中心添加行业场景，无需重启：

```json
{
  "domain": "manufacturing",
  "scenario": "quality_check",
  "display_name": "质量检测",
  "trigger_keywords": {
    "must": ["质检", "质量检测"],
    "should": ["缺陷", "合格率", "不良率"],
    "exclude": []
  },
  "example_queries": [
    "统计一下本月质检合格率",
    "分析一下不良率趋势"
  ],
  "match_strategy": "hybrid"
}
```

---

## 三、整体架构

### 3.1 识别流水线在整体架构中的位置

```
用户输入
    │
    ▼
┌──────────────────────────────────────────────────────────────┐
│                  意图识别流水线                                 │
│                                                              │
│  阶段 1: Keyword Classifier（~1ms, 无外部依赖）               │
│  阶段 2: Embedding Classifier（~50ms, 需向量模型）            │
│  阶段 3: LLM Classifier（~500ms, 兜底）                      │
│                                                              │
│  输出: IntentResult{domain, scenario, action, confidence}     │
└──────────────────────┬───────────────────────────────────────┘
                       ▼
┌──────────────────────────────────────────────────────────────┐
│                  编排决策层                                    │
│                                                              │
│  TeamIntentMatcher.match(intent)                             │
│    ├─ 匹配到模板 → 走 TemplateExecutor                       │
│    └─ 未匹配模板 → 走 ReActLoopExecutor（intent 作为上下文）   │
└──────────────────────────────────────────────────────────────┘
```

### 3.2 三层流水线

```
                   用户输入
                       │
                       ▼
              ┌─────────────────┐
              │  Phase 1        │
              │  Keyword        │──── 命中 → 返回（置信度 0.8-1.0）
              │  Classifier     │
              └────────┬────────┘
                       │ 未命中
                       ▼
              ┌─────────────────┐
              │  Phase 2        │
              │  Embedding      │──── 得分 ≥ threshold → 返回（0.6-0.9）
              │  Classifier     │
              └────────┬────────┘
                       │ 得分 < threshold
                       ▼
              ┌─────────────────┐
              │  Phase 3        │
              │  LLM            │──── 返回（0.5-0.95，永不 null）
              │  Classifier     │
              └────────┬────────┘
                       ▼
              IntentResult
```

**设计原则**：Phase 1 命中 → 不走 Phase 2、3。Phase 2 命中 → 不走 Phase 3。LLM 兜底保证。

---

## 四、三级识别流水线

### 4.1 Phase 1：Keyword Classifier

```
Keyword Classifier
  ├─ 算法: 多模式串匹配（Aho-Corasick）
  ├─ 延迟: ~1ms（1000 个关键词以内）
  └─ 命中条件: 命中任意分类的关键词 → 直接返回
```

**三组关键词策略**：

```
MUST（权重 +3）    SHOULD（权重 +1）    EXCLUDE（否决）
───────────────    ────────────────    ────────────────
"标书评审"          "标书"              "制作标书"
"投标文件评审"      "投标"              "编写标书"
"合同审查"          "合规"
                   "风险"

计分: Σ(MUST) + Σ(SHOULD) ≥ threshold 且无 EXCLUDE
```

**否定词处理**：

```java
private static final Set<String> NEGATION_WORDS = Set.of(
    "不", "别", "没", "不要", "不是", "不用", "无需",
    "not", "don't", "no", "without", "除了");

private boolean hasNegation(String input, String keyword) {
    int idx = input.indexOf(keyword);
    if (idx < 0) return false;
    String prefix = input.substring(Math.max(0, idx - 10), idx);
    return NEGATION_WORDS.stream().anyMatch(prefix::contains);
}
```

### 4.2 Phase 2：Embedding Classifier

```
Embedding Classifier
  ├─ 算法: text-embedding → 场景中心向量余弦相似度
  ├─ 延迟: ~50ms
  └─ 命中条件: 最高相似度 ≥ threshold（默认 0.7）
```

**场景中心向量构建**：

```
1. 人工为每个 scenario 写 5-10 条代表性 query
2. 每条 query 调 embedding 模型 → 向量
3. 同一 scenario 下所有向量取均值 → "场景中心向量"
4. 存入内存 VectorIndex
```

### 4.3 Phase 3：LLM Classifier

```
LLM Classifier
  ├─ 输入: 用户文本 + 场景分类体系 + session 上下文
  ├─ 算法: LLM 结构化输出
  ├─ 延迟: ~200-500ms
  └─ 输出: JSON {domain, scenario, action, params, confidence}
```

**Prompt 要点**：

```
## 场景分类体系（从 DB 动态加载）
{% for domain in domains %}
### {{ domain.name }}（{{ domain.code }}）
{% for scenario in domain.scenarios %}
  - {{ scenario.code }}: {{ scenario.name }}
{% endfor %}
{% endfor %}

## 规则
- domain 必须在分类体系中
- confidence < 0.5 时，domain 默认为 "general"
- 不确定时降低 confidence，不要强行分类
```

**好处**：分类体系从 DB 动态加载，新增场景无需改代码。

### 4.4 三级融合效果

| 场景 | Keyword | Embedding | LLM | 延迟 |
|------|---------|-----------|-----|------|
| "标书评审"（含触发词） | ✅ 命中 | 不执行 | 不执行 | ~1ms |
| "看看这份合同有什么问题" | ❌ | ✅ 0.82 | 不执行 | ~50ms |
| "帮我分析一下"（模糊） | ❌ | ❌ 0.55 | ✅ 兜底 | ~500ms |


---

## 五、意图 → 编排映射

### 5.1 映射规则

```java
public class TeamIntentMatcher {

    public ExpertTeamTemplate match(IntentResult intent) {
        if (intent.getConfidence() < 0.5) return null;

        List<ExpertTeamTemplate> templates = templateMapper.selectPublished();

        // 优先精确匹配 scenario
        for (ExpertTeamTemplate t : templates) {
            if (triggerIntents(t).contains(intent.getScenario())) {
                return t;
            }
        }

        // 其次匹配 domain + action
        for (ExpertTeamTemplate t : templates) {
            if (triggerIntents(t).contains(
                intent.getDomain() + "__" + intent.getAction())) {
                return t;
            }
        }

        // 最后 embedding 匹配（模板的 trigger_intents 做 embedding）
        return matchByEmbedding(intent, templates);
    }
}
```

### 5.2 场景 → 模板映射表（预置）

| 意图 Scenario | 匹配模板 |
|--------------|---------|
| `bid_review` | `bid_review_team` 标书评审专家组 |
| `report_gen` | `report_gen_team` 报告生成团队 |
| `anomaly_detect` | `anomaly_analysis_team` 异常分析团队 |
| `trend_analysis` | `data_analysis_team` 数据分析团队 |
| `doc_parse` | 无模板 → ReAct（通常 1-2 步） |
| `kb_search` | 无模板 → ReAct（直接调工具） |

---

## 六、企业场景覆盖清单

### 预置场景（Top 20）

| # | Domain | Scenario | 典型请求 | 匹配方式 |
|---|--------|----------|---------|---------|
| 1 | document | bid_review | "评审这份标书的合规性" | keyword + embedding |
| 2 | document | report_gen | "生成上周的运维周报" | keyword |
| 3 | document | doc_parse | "提取这份 PDF 中的关键信息" | keyword + embedding |
| 4 | document | doc_convert | "把这个 docx 转成 PDF" | keyword |
| 5 | document | doc_translate | "翻译成英文" | keyword |
| 6 | document | contract_review | "审一下这份合同" | embedding |
| 7 | document | meeting_minutes | "记录一下今天的会议" | embedding |
| 8 | data_analysis | sql_query | "查一下上个月的订单数据" | keyword |
| 9 | data_analysis | trend_analysis | "分析一下今年的销售趋势" | embedding |
| 10 | data_analysis | anomaly_detect | "看看这几天的数据有什么异常" | embedding |
| 11 | data_analysis | dashboard_gen | "生成一个运营数据大屏" | embedding |
| 12 | data_analysis | report_query | "查一下上季度的报表数据" | keyword |
| 13 | knowledge | kb_search | "查一下报销流程" | keyword |
| 14 | knowledge | policy_query | "最新的数据安全政策" | keyword |
| 15 | knowledge | faq_query | "怎么申请假期" | keyword |
| 16 | communication | email | "发邮件给王总" | keyword |
| 17 | communication | notify | "通知项目组明天开会" | keyword |
| 18 | system | monitor | "看看服务器状态" | keyword |
| 19 | system | config | "加一个审批角色的权限" | embedding |
| 20 | general | chitchat | "你好" | embedding + LLM |

### 行业扩展场景

| 行业 | 场景 | 说明 |
|------|------|------|
| 制造业 | quality_check | 质量检测分析 |
| 制造业 | production_schedule | 生产排程查询 |
| 金融 | risk_assessment | 风险审核 |
| 金融 | compliance_report | 监管报送 |
| 医疗 | patient_record | 病历检索 |
| 医疗 | drug_query | 药品信息查询 |
| 政务 | policy_matching | 政策匹配 |

---

## 七、边界情况处理

### 7.1 模糊意图

```
用户输入："帮我看看"
    ├─ Keyword: 无命中
    ├─ Embedding: 所有场景 < 0.5
    ├─ LLM: general.chitchat, confidence=0.3
    └─ 置信度 < 0.5 → 不走模板 → ReAct 中 LLM 追问澄清
```

### 7.2 多意图

```
用户输入："评审这份标书，然后把结果发邮件给王总"

方案一（默认）: LLM Classifier 只输出主场景 bid_review.analyze
     → ReAct Loop 中 LLM 自己决定第二步发邮件

方案二（可选）: 输出意图列表
     → [{scenario: bid_review, primary: true},
        {scenario: email, primary: false}]
     → 编排层先做主场景，完成后自由 ReAct 处理次要场景
```

### 7.3 上下文依赖

```
场景：用户先问"帮我分析一下上季度的数据"
      然后说"对比一下前年同期的"

    → 第二轮 IntentContext 继承上一轮的 domain 和 parameters
    → 识别为 trend_analysis，parameters.subject 继承"上季度数据"
```

```java
@Component
public class IntentContext {

    private final Cache<String, LinkedList<IntentResult>> sessionIntents =
        Caffeine.newBuilder()
            .expireAfterAccess(30, TimeUnit.MINUTES)
            .maximumSize(1000)
            .build();

    public IntentResult enrichWithContext(String sessionId, IntentResult current) {
        LinkedList<IntentResult> history = sessionIntents.get(sessionId, k -> new LinkedList<>());

        if (current.getConfidence() < 0.6 && !history.isEmpty()) {
            IntentResult last = history.getLast();
            if (current.getDomain() == null) current.setDomain(last.getDomain());
            if (current.getParameters() == null) current.setParameters(last.getParameters());
        }

        history.addLast(current);
        if (history.size() > 5) history.removeFirst();
        return current;
    }
}
```

---

## 八、实现设计

### 8.1 类结构

```
com.ailite.intent
├── IntentClassifier.java           # 对外门面，编排三级流水线
├── KeywordClassifier.java          # Phase 1 关键词匹配
├── EmbeddingClassifier.java        # Phase 2 向量匹配
├── LlmClassifier.java              # Phase 3 LLM 兜底
├── IntentContext.java              # 上下文管理（session 级别）
│
├── model/
│   ├── IntentResult.java           # 识别结果
│   ├── ScenarioDef.java            # 场景定义
│   └── ScenarioKeywordDef.java     # 场景关键词定义
│
├── repository/
│   └── ScenarioRepository.java     # 从 DB/配置加载场景定义
│
└── config/
    └── IntentProperties.java       # 配置映射
```

### 8.2 IntentClassifier 门面

```java
@Service
public class IntentClassifier {

    public IntentResult classify(String input, String sessionId) {
        long start = System.currentTimeMillis();

        // Phase 1: Keyword
        IntentResult result = keywordClassifier.classify(input);
        if (result != null) {
            result.setElapsedMs(System.currentTimeMillis() - start);
            result.setSource("keyword");
            return intentContext.enrichWithContext(sessionId, result);
        }

        // Phase 2: Embedding
        if (props.isEmbeddingEnabled()) {
            result = embeddingClassifier.classify(input);
            if (result != null && result.getConfidence() >= props.getEmbeddingThreshold()) {
                result.setElapsedMs(System.currentTimeMillis() - start);
                result.setSource("embedding");
                return intentContext.enrichWithContext(sessionId, result);
            }
        }

        // Phase 3: LLM
        result = llmClassifier.classify(input, sessionId);
        result.setElapsedMs(System.currentTimeMillis() - start);
        result.setSource("llm");
        return intentContext.enrichWithContext(sessionId, result);
    }
}
```

### 8.3 IntentResult 模型

```java
@Data
@Builder
public class IntentResult {
    private String domain;
    private String scenario;
    private String action;
    private Map<String, String> parameters;
    private double confidence;
    private String source;       // keyword / embedding / llm
    private long elapsedMs;
    private String rawText;
    private String reasoning;

    public boolean isHighConfidence() { return confidence >= 0.8; }
    public boolean isLowConfidence() { return confidence < 0.5; }
}
```

### 8.4 与编排层的集成

```java
// TeamIntentMatcher 接收 IntentResult 而非原始文本
public ExpertTeamTemplate match(String userInput, String sessionId) {
    IntentResult intent = intentClassifier.classify(userInput, sessionId);
    return match(intent);
}

// ReActLoopExecutor 注入意图上下文
private String buildSystemPrompt(Long agentId, IntentResult intent) {
    StringBuilder sb = new StringBuilder();
    // ... 原有 prompt ...
    if (intent.getConfidence() >= 0.5) {
        sb.append("\n## 用户意图参考\n");
        sb.append("系统识别用户当前场景为：").append(intent.getScenario());
        sb.append("（置信度：").append(String.format("%.0f%%", intent.getConfidence() * 100)).append("）\n");
        if (intent.getParameters() != null && !intent.getParameters().isEmpty()) {
            sb.append("识别参数：").append(JSON.toJSONString(intent.getParameters())).append("\n");
        }
        sb.append("请根据实际对话判断是否采纳以上参考，不要被错误分类误导。\n");
    }
    return sb.toString();
}
```

### 8.5 场景定义存储

```sql
-- MySQL
CREATE TABLE IF NOT EXISTS `sys_intent_scenario` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT,
    `domain`          VARCHAR(50)  NOT NULL COMMENT '所属领域',
    `scenario`        VARCHAR(100) NOT NULL COMMENT '场景编码',
    `display_name`    VARCHAR(200) NOT NULL COMMENT '场景名称',
    `description`     TEXT,
    `keyword_def`     JSON         COMMENT '{"must":[],"should":[],"exclude":[],"threshold":2}',
    `example_queries` JSON         COMMENT '用于构建 embedding 中心向量',
    `center_vector`   TEXT         COMMENT '场景中心向量（base64）',
    `match_strategy`  VARCHAR(20)  DEFAULT 'hybrid',
    `min_confidence`  DECIMAL(3,2) DEFAULT 0.5,
    `provenance`      VARCHAR(20)  DEFAULT 'system',
    `state`           VARCHAR(20)  DEFAULT 'published',
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_scenario` (`scenario`),
    KEY `idx_domain` (`domain`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='意图场景定义表';
```

**预置场景 YAML**（启动时导入 DB）：

```yaml
# config/intent-scenarios.yaml
domains:
  - code: document
    name: 文档处理
    scenarios:
      - scenario: bid_review
        display_name: 标书评审
        description: 对标书/合同进行完整性、合规性、风险评审
        keyword_def:
          must: ["标书评审", "投标文件评审"]
          should: ["标书", "投标", "合规", "风险", "条款"]
          exclude: ["制作标书"]
          threshold: 2
        example_queries:
          - "评审这份标书的合规性"
          - "检查合同中的风险条款"
        match_strategy: hybrid
```

### 8.6 热加载

```java
@Component
public class ScenarioChangeListener {

    @EventListener
    public void onScenarioChange(ScenarioChangeEvent event) {
        keywordClassifier.refresh();        // 重建关键词 Trie
        embeddingClassifier.rebuildIndex();  // 重建向量索引
    }
}
```

---

## 九、评估与迭代

### 9.1 评估指标

| 指标 | 定义 | 目标 |
|------|------|------|
| 准确率 | 正确识别的请求 / 总请求 | ≥ 90%（Top 20 场景） |
| Phase 1 命中率 | Keyword 直接命中的比例 | ≥ 60% |
| 降级率 | 走 LLM 兜底的比例 | ≤ 15% |
| P99 延迟 | 最慢 1% 耗时 | ≤ 200ms |

### 9.2 迭代流程

```
收集线上日志 → 人工标注 1000 条 → 回放评估
    ├─ 达标 → 持续监控
    └─ 不达标 → 分析 Bad Case
        ├─ 关键词遗漏 → 加关键词
        └─ Embedding 不够 → 补充示例 query，重新计算中心向量
```

---

## 十、竞品分析与借鉴

### 10.1 Hermes Agent 与 Claude Code 的意图识别哲学

| 维度 | Hermes Agent | Claude Code | LiteKnow（当前方案） |
|------|-------------|-------------|-------------------|
| **核心哲学** | 先分类，再执行 | 不分类，用工具探索中涌现 | 先分类，再执行 |
| **意图识别** | BERT 分类 → 上下文丰富 → 知识图谱参数提取 | 无显式分类，通过 Grep/Read/Glob 逐步构建上下文 | Keyword → Embedding → LLM |
| **工具选择** | 预加载全部工具 schema → LLM 选 | 0 个预加载 → ToolSearch 按需发现 | 按意图预加载 Top 工具 |
| **任务拆解** | 显式 Decomposition Engine（92% 准确率） | 隐式：三阶段循环 Gather → Act → Verify | 模板编排 / LLM 自主 |
| **延迟策略** | 先花 200-500ms 分类，再执行 | 不花时间分类，直接开始干 | 先花 ~50ms 分类，再执行 |
| **工具数量** | 70+ 工具，28 toolset | ~20 内置 + MCP 插件 | 取决于绑定的 Skill 数量 |

### 10.2 最大借鉴点

#### 借鉴 1：ToolSearch — 延迟工具发现（Claude Code）

当前 LiteKnow 方案把所有工具展开给 LLM。当工具有 50+ 时，光 tool schema 就吃掉 10-20K tokens，且 LLM 选择准确率下降。

**Claude Code 的做法**：工具定义不预加载，LLM 通过 `ToolSearch` 工具按需搜索。搜索匹配工具名、描述、参数名，返回 3-5 个最相关的工具。

**LiteKnow 借鉴方案**：

```
当前：SkillManager 展开全部 80 个工具 → LLM 从 80 个中选
     ↑ token 浪费，选择准确率下降

借鉴：意图识别预加载最相关的 15 个工具
     + tool_search 作为系统工具，LLM 可随时搜索更多
     + 搜索命中 → 动态加载到对话中
```

与意图识别互补——意图识别决定"大概是什么场景"预加载 Top 工具，ToolSearch 兜底让 LLM 自行发现更多。

#### 借鉴 2：Progressive Disclosure — 不需要完美的上游分类（Claude Code）

Claude Code 证明了：不需要在第一轮就 100% 确定用户意图。即使用户输入模糊，执行几步后 LLM 会自然发现并修正。

**LiteKnow 借鉴方案**：

```
当前设计：意图识别（100%决定了）→ 编排执行

借鉴设计：意图识别（给一个初始方向）→ ReAct Loop 开始执行
    → 如果执行中发现方向不对（工具调用连续失败 / LLM 表达困惑）
    → 触发 re-classification → 修正意图方向
    → 继续执行
```

这样不需要追求 Phase 1 90%+ 的准确率——70% 就够，剩下的在循环中自愈。

#### 借鉴 3：Schema / Registry / Handler 三层分离（Hermes）

Hermes 的工具定义分三层：

```
Schema Layer（JSON Schema）     → 只给 LLM 看，纯净无污染
Registry Layer（注册中心）       → Schema + Handler + check_fn 的映射
Handler Layer（实际执行逻辑）     → 接收 LLM 参数 + 运行时注入参数
```

**LiteKnow 借鉴方案**：在 McpToolEngine 中实现运行时参数注入

```java
// 当前：LLM 传什么就是什么
public Object callTool(ToolCallRequest request) {
    return handler.execute(request.getArguments());
}

// 借鉴：Handler 接收 LLM 参数 + 框架注入参数
public Object callTool(ToolCallRequest request) {
    Map<String, Object> runtimeParams = Map.of(
        "db", dataSource,                    // LLM 不需要知道
        "currentUserId", SecurityContext.getUserId(),
        "sessionId", request.getSessionId()
    );
    return handler.execute(request.getArguments(), runtimeParams);
}
```

LLM 的 schema 保持简洁（不需要传 userId、sessionId 等），框架自动注入。

#### 借鉴 4：Agent Loop 工具拦截（Hermes）

Hermes 把工具分为两类：
- **普通工具** → Registry dispatch
- **Agent Loop 工具**（`delegate_task`, `memory`, `session_search`）→ 在 Agent 循环层拦截，注入 Agent 自身引用

**LiteKnow 借鉴方案**：明确区分系统工具和普通工具

```
系统工具（Agent Loop 层拦截）:
  ├─ sub_agent       → 启动新 ReAct Loop，注入父 Agent 上下文
  ├─ memory_read     → 直接调 MemoryService，不走 MCP
  ├─ memory_write    → 直接调 MemoryService，不走 MCP
  └─ tool_search     → 搜索未加载的工具（新增借鉴）

普通工具（MCP 标准执行）:
  ├─ 所有 Skill 展开的工具
  └─ 所有独立 MCP 工具
```

#### 借鉴 5：check_fn 动态可用性检查（Hermes）

Hermes 每个工具注册时带 `check_fn`，返回 false 时不将该工具的 schema 发 LLM。

**LiteKnow 借鉴方案**：

```
当前：工具只要绑定了就一直在 LLM 视野中
     即使数据库连接断开，LLM 还是能看到 SQL 工具

借鉴：McpToolEngine 输出工具列表前检查可用性
     数据库断开 → SQL 工具 schema 不注入
     → LLM 不会选到不可用的工具
```

#### 借鉴 6：三阶段执行引导（Claude Code）

Claude Code 的循环有语义阶段：Gather Context → Take Action → Verify Results。

**LiteKnow 借鉴方案**：在 ReActLoopExecutor 的 system prompt 中加入阶段引导

```
"复杂任务建议按以下阶段推进：
 阶段 1 — 信息收集：用 kb_search / grep 收集必要信息
 阶段 2 — 分析处理：使用分析工具处理收集到的信息
 阶段 3 — 输出生成：生成最终结果或报告"
```

这不是强制阶段，而是给 LLM 一个心智模型，减少盲目试错。

### 10.3 差距分析

| 维度 | LiteKnow 当前 | Hermes | Claude Code | 借鉴优先级 |
|------|-------------|--------|-------------|-----------|
| 上游分类 | ✅ 三级流水线 | ✅ 三级 | ❌ 无 | 保留，轻量化 |
| Tool Search | ❌ 无 | ❌ 无 | ✅ 核心能力 | **P0** |
| Progressive Disclosure | ❌ 一次定终身 | ❌ 一次定终身 | ✅ 核心哲学 | **P1** |
| Schema/Handler 分离 | ❌ 参数混合 | ✅ 三层 | ✅ 隐含 | P2 |
| check_fn 可用性检查 | ❌ 无 | ✅ 有 | ✅ 隐含 | P2 |
| 运行时参数注入 | ❌ LLM 传全部 | ✅ 自动注入 | ✅ 自动注入 | P1 |
| Agent Loop 工具分类 | ⚠️ 部分有 | ✅ 明确 | ✅ 明确 | P1 |
| 执行阶段引导 | ❌ 无 | ❌ 无 | ✅ 三阶段 | P2 |
| 意图自愈（ReAct 修正） | ❌ 无 | ❌ 无 | ✅ 天然 | **P0** |

### 10.4 建议行动项

| 优先级 | 行动 | 借鉴来源 | 预估工作量 |
|--------|------|---------|-----------|
| P0 | 引入 ToolSearch 模式：意图识别预加载 Top 工具 + 系统工具 `tool_search` 兜底 | Claude Code | 5 天 |
| P0 | 增加意图自愈：ReAct 循环中检测工具连续失败时触发 re-classification | Claude Code | 3 天 |
| P1 | Schema/Handler 参数分离：框架自动注入 runtime 参数，LLM schema 保持简洁 | Hermes | 3 天 |
| P1 | 明确系统工具分类：sub_agent/memory/tool_search 在 Agent Loop 层拦截 | Hermes | 2 天 |
| P2 | check_fn：工具输出前检查可用性，不可用的工具不注入 | Hermes | 2 天 |
| P2 | 三阶段执行引导：在 system prompt 中加入 Gather → Act → Verify 阶段建议 | Claude Code | 1 天 |

---

## 十一、配置项

### 11.1 分层原则

| 配置 | 存储位置 | 说明 |
|------|---------|------|
| 场景定义（6 Domain × 20 Scenario） | `intent_scenarios.yaml` | 业务数据，运行时加载 |
| 分类器行为参数 | `application.yml`（下方） | 组件阈值、模型选择 |

### 11.2 分类器参数（application.yml）

```yaml
# application.yml — IntentClassifier 组件参数
liteknow:
  intent:
    enabled: true

    # Phase 1: Keyword 分类器（KeywordClassifier）
    keyword:
      enabled: true
      refresh-interval: 300s
      max-keywords-per-scenario: 50

    # Phase 2: Embedding 分类器（EmbeddingClassifier）
    embedding:
      enabled: true
      model: text-embedding-v3
      dimension: 1024
      threshold: 0.7
      index-refresh-interval: 600s
      cache-size: 10000

    # Phase 3: LLM 分类器（LlmClassifier，Fallback）
    llm:
      enabled: true
      model: default
      timeout: 1000ms
      max-retries: 1
      history-windows: 3

    # 上下文
    context:
      enabled: true
      max-history: 5
      session-ttl: 30m
      inherit-on-low-confidence: true

    # 自愈（借鉴 Claude Code）
    self-healing:
      enabled: true
      retry-threshold: 3              # 连续工具调用失败次数触发 re-classification
      reclassify-prompt: "之前的意图分类可能不准，请重新分析用户的实际需求"
      max-reclassify-times: 2         # 单次请求最大重分类次数

    # ToolSearch（借鉴 Claude Code）
    tool-search:
      enabled: false                  # 默认关闭，工具超过 30 个时建议开启
      max-results: 5                  # 每次搜索返回最大工具数
      search-fields: ["name", "description", "param_names"]

    # 监控
    monitoring:
      log-mismatches: true
      slow-threshold: 500ms
      report-phase-ratio: true
```

---

## 附录：与编排方案的集成点

```
09-Agent编排方案.md                         10-本方案
────────────────────────────────────────────────────────────
TeamIntentMatcher.match(String)     →  TeamIntentMatcher.match(IntentResult)
ReActLoopExecutor.buildSystemPrompt →  注入 intent 上下文 + 自愈机制
TemplateExecutor 触发               →  由 intent.scenario 匹配 trigger_intents
                                 新增  IntentClassifier（三级流水线门面）
                                 新增  sys_intent_scenario 表（场景定义）
                                 新增  ScenarioRepository（热加载）
                                 新增  IntentContext（多轮继承）
                                 新增  自愈检测（借鉴 Claude Code）
                                 新增  ToolSearch（借鉴 Claude Code）
```
