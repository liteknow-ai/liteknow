# LiteKnow 企业级 Query 改写技术方案（生产级落地版）

## 一、方案定位与解决痛点

### 1.1 核心定位

Query 改写是企业智能体 RAG 检索链路的**前置核心优化模块**，位于用户提问之后、向量检索之前。不使用用户原始口语化、模糊化、残缺化问题直接检索，通过标准化改写与多角度扩展，大幅提升检索召回率与精准度。

### 1.2 解决的企业落地高频痛点

|痛点类型|问题描述|影响|
|---|---|---|
|口语化表述|用户提问口语化、缩写多，与知识库书面制度不匹配|命中率低，检索词错位|
|语义稀释|问题过长、维度混杂，向量嵌入语义平均化|关键信息丢失|
|指代模糊|多轮对话"那个流程""上次的规定"，单句检索失效|上下文断裂|
|单一视角|单一Query无法覆盖多文档、多维度企业制度|召回不完整|
|复合问题|复杂问题直接检索，出现漏召回、片段不完整|答案片面|
|同义词缺失|不同部门用词不同，如"报销/报账/费用申请"|遗漏相关文档|
|条件缺失|查询缺少时间、范围等限定，如"出差标准"|召回范围过宽|
|关联维度窄|用户认知局限，不知道关联业务领域|遗漏补充信息|

### 1.3 架构适配说明

本模块**完全适配现有智能体架构**：
- 改写仅优化检索语句，**不改变智能体绑定知识库分区权限规则**
- 无跨库路由，所有改写检索范围严格限定在当前智能体授权分区内
- 属于「检索输入优化」，不属于「业务路由调度」

## 二、整体技术架构

### 2.1 检索链路

```
用户原始提问 → 清洗预处理 → Query智能改写/拆分/扩展 → 多维度Query集合 
    → 分区内批量检索 → 结果加权融合去重 → Rerank重排 → 送入模型生成
```

### 2.2 模块定位

Query改写为**轻量前置规则+小模型推理**，不影响原有CoT拆解、ReAct迭代逻辑，属于检索增强层优化。

### 2.3 触发条件

满足以下任一条件时触发Query改写：

|触发条件|阈值|优先级|
|---|---|---|
|结果数量稀少|< 3条|P0 必触发|
|相似度偏低|最高分 < 0.4|P0 必触发|
|空结果|无召回内容|P0 必触发|
|口语词检测|命中口语词词典|P1 优先触发|
|短Query|≤15字|P2 强扩展|

## 三、企业级五大核心改写策略

### 策略一：标准化清洗与语义规整（基础必选）

**核心作用**：统一用户口语化提问为企业书面检索语句，消除语义错位。

**改写逻辑**：
- 去除无效语气词、冗余词汇、口语助词
- 企业缩写、简称自动补全（如"入职"→"新员工入职流程及资料要求"）
- 补全缺失主体、场景、时间约束
- 统一为制度式、条款式、流程式书面表述

**示例**：
```
原始：报销怎么报？
改写：企业员工费用报销流程、所需资料、审批节点及报销标准是什么？
```

**实现方式**：规则引擎 + 词典匹配

---

### 策略二：上下文指代消解（多轮对话专用）

**核心作用**：解决多轮对话指代模糊、省略提问导致检索为空的问题。

**改写逻辑**：
- 读取近期对话上下文（最近3轮）
- 补全代词、省略内容（这个、那个、刚才、上次）
- 生成**独立可检索、无歧义**完整问句

**示例**：
```
上一轮：问入职流程
当前提问：那资料呢？
改写：新员工入职需要提交哪些资料、材料清单及合规要求？
```

**实现方式**：LLM推理 + 上下文窗口

---

### 策略三：复杂问题维度拆分（适配CoT复杂任务）

**核心作用**：针对复合问题，拆解为多个单一维度精准Query，避免长句向量语义稀释。

**改写逻辑**：
- 识别问题包含多维度：流程+资料+时效+权限+禁忌
- 按业务维度拆分为多条独立子Query
- 每条子Query只聚焦单一业务意图，检索更精准

**示例**：
```
原问题：加班怎么算、怎么申请、有什么限制？
拆分改写：
  - 企业加班薪资核算标准
  - 员工加班申请流程与审批步骤
  - 企业加班时长、申请合规限制条件
```

**实现方式**：LLM推理 + 业务维度识别

---

### 策略四：Multi-Query多角度语义扩展（召回率提升核心）

**核心作用**：同一个问题生成**多条同义、不同表述、不同检索视角**的Query，多角度覆盖知识库不同文档写法，大幅提升召回完整度。

**企业级规范**：
- 短问题多扩展、长问题少扩展
- 统一生成 **3–5条** 扩展Query，避免检索爆炸
- 权重递减：原始Query权重1.0，扩展Query权重0.6~0.8

**示例**：
```
原始：迟到怎么处罚？
扩展：
  - 员工迟到考勤处罚标准
  - 企业考勤迟到早退管理制度
  - 月度迟到次数对应的考核规则
  - 迟到扣款标准及处罚流程
```

**实现方式**：
- 规则引擎：同义词词典扩展
- LLM推理：语义变体生成

---

### 策略五：关键条件强化与约束补全（精准度提升）

**核心作用**：用户提问缺失关键约束（时间、岗位、级别、场景），自动补全企业通用约束，避免泛检索、错检索。

**改写逻辑**：
- 补全「企业内部、正式员工、现行有效、最新制度」等隐性约束
- 过滤外网、过时、无关内容
- 强化时间维度（如添加当前年份）

**示例**：
```
原始：出差标准
补全：
  - 出差费用标准2024年最新
  - 出差住宿交通限额标准
  - 出差报销适用条件和范围
```

**实现方式**：LLM推理 + 约束模板

## 四、企业级执行策略（生产级规则）

### 4.1 Query长度分级策略

|Query长度|策略|扩展数量|
|---|---|---|
|短Query（≤15字）|强扩展、多维度|生成5条变体，补全场景与约束|
|中Query（15–40字）|适度扩展|生成3条变体，规整语义|
|长Query（≥40字/复合）|不扩展、优先拆分|按维度拆分，精简提纯|

### 4.2 场景触发策略

|场景|强制策略|
|---|---|
|多轮对话|强制开启指代消解|
|空结果|强制开启5条全扩展|
|口语词命中|强制口语转书面|
|复合问题|强制维度拆分|
|单轮清晰提问|仅规整+少量扩展，不冗余拆分|

### 4.3 权重配置

|Query来源|权重|
|---|---|
|原始Query|1.0|
|同义词扩展|0.8|
|口语正规化|0.8|
|条件补全|0.7|
|关联拓展|0.6|

## 五、核心模块实现

### 5.1 QueryRewriter 类结构

```python
# 文件位置：ai-service/app/agent/query_rewriter.py

from typing import List, Dict, Optional
from dataclasses import dataclass
import json
import re

from app.utils import logger
from app.config import settings


@dataclass
class RewriteResult:
    """改写结果"""
    original_query: str
    rewritten_queries: List[str]
    rewrite_types: List[str]           # 改写类型标签
    trigger_reason: str                # 触发原因
    context_used: Optional[Dict]       # 使用的上下文


class QueryRewriter:
    """企业级Query改写器"""

    # 业务同义词词典
    BUSINESS_SYNONYMS = {
        "报销": ["费用申请", "报账", "开支申报", "费用报销"],
        "请假": ["休假申请", "假期申请", "请假审批", "休假"],
        "出差": ["差旅", "外出办公", "异地工作", "公出"],
        "年假": ["带薪休假", "法定假期", "年休", "假期"],
        "离职": ["辞职", "离开公司", "解除劳动关系", "离职申请"],
        "入职": ["新员工", "加入公司", "报到", "入职手续"],
        "合同": ["协议", "劳动合同", "聘用协议", "用工合同"],
        "薪资": ["工资", "薪酬", "报酬", "工资条"],
        "加班": ["加班申请", "加班审批", "加班核算"],
        "迟到": ["考勤迟到", "迟到处罚", "迟到扣款"],
    }

    # 口语→专业术语映射
    ORAL_TO_FORMAL = {
        "怎么": "流程 操作步骤",
        "如何": "流程 申请方法",
        "多少": "标准 限额 金额",
        "能不能": "是否允许 条件",
        "什么时候": "时间节点 时限",
        "哪里": "地点 位置 渠道",
        "谁": "负责人 审批人 联系人",
        "多久": "时限 周期 处理时间",
        "要不要": "是否必须 是否要求",
        "那个": "指定 具体",
        "上次": "近期 上一轮",
        "刚才": "之前 前述",
    }

    # 业务关联拓展
    BUSINESS_RELATIONS = {
        "年假": ["带薪休假", "法定假期", "假期余额", "年假申请"],
        "报销": ["费用标准", "审批流程", "发票要求", "报销时限"],
        "请假": ["请假类型", "审批流程", "假期余额", "请假材料"],
        "入职": ["入职流程", "入职材料", "试用期", "劳动合同"],
        "离职": ["离职流程", "交接要求", "离职手续", "离职证明"],
        "出差": ["差旅标准", "住宿标准", "交通标准", "出差审批"],
    }

    # 需要补全约束的关键词
    CONSTRAINT_KEYWORDS = ["标准", "流程", "规定", "制度", "政策", "要求"]

    def __init__(self, llm_engine=None):
        """
        Args:
            llm_engine: LLM推理引擎（用于复杂改写）
        """
        self.llm_engine = llm_engine

    def evaluate_retrieval(
        self,
        results: List,
        threshold_count: int = 3,
        threshold_score: float = 0.4
    ) -> tuple[bool, str]:
        """评估检索结果是否需要改写

        Returns:
            (need_rewrite, reason): 是否需要改写 + 触发原因
        """
        if not results:
            return True, "空结果"

        if len(results) < threshold_count:
            return True, f"结果稀少({len(results)}条<{threshold_count}条)"

        max_score = max(r.get("score", 0) for r in results)
        if max_score < threshold_score:
            return True, f"相似度偏低({max_score:.2f}<{threshold_score})"

        return False, "检索结果充足"

    def detect_query_type(self, query: str) -> Dict[str, bool]:
        """检测Query特征

        Returns:
            {
                "has_oral_words": 是否含口语词,
                "is_short": 是否短Query,
                "is_complex": 是否复合问题,
                "needs_constraint": 是否需要约束补全,
            }
        """
        return {
            "has_oral_words": any(word in query for word in self.ORAL_TO_FORMAL.keys()),
            "is_short": len(query) <= 15,
            "is_complex": self._is_complex_query(query),
            "needs_constraint": any(kw in query for kw in self.CONSTRAINT_KEYWORDS) and len(query) < 20,
        }

    def _is_complex_query(self, query: str) -> bool:
        """判断是否为复合问题"""
        # 包含多个疑问词或并列结构
        complex_patterns = [
            r'怎么.*怎么',      # 多个"怎么"
            r'和.*和',          # 多个"和"
            r'、.*、',          # 多个顿号
            r'以及.*还有',      # 并列词
        ]
        return any(re.search(p, query) for p in complex_patterns)

    def rewrite(
        self,
        query: str,
        intent: Optional[str] = None,
        context: Optional[Dict] = None,
        history: Optional[List[str]] = None,
        max_expand: int = 5
    ) -> RewriteResult:
        """执行Query改写

        Args:
            query: 原始用户查询
            intent: 场景意图
            context: 业务上下文
            history: 对话历史（多轮场景）
            max_expand: 最大扩展数量

        Returns:
            RewriteResult: 改写结果
        """
        query_features = self.detect_query_type(query)
        rewritten_queries = []
        rewrite_types = []
        trigger_reason = ""

        # ========== 策略一：标准化清洗 ==========
        cleaned = self._clean_and_normalize(query)
        if cleaned != query:
            rewritten_queries.append(cleaned)
            rewrite_types.append("normalization")

        # ========== 策略二：指代消解（多轮对话）==========
        if history and len(history) > 0:
            resolved = self._resolve_reference(query, history)
            if resolved != query:
                rewritten_queries.append(resolved)
                rewrite_types.append("reference_resolution")

        # ========== 策略三：维度拆分（复合问题）==========
        if query_features["is_complex"]:
            split_queries = self._split_by_dimension(query)
            rewritten_queries.extend(split_queries)
            rewrite_types.extend(["dimension_split"] * len(split_queries))

        # ========== 策略四：同义词扩展 ==========
        expanded = self._expand_synonyms(query)
        if expanded != query:
            rewritten_queries.append(expanded)
            rewrite_types.append("synonym_expansion")

        # ========== 策略五：口语正规化 ==========
        if query_features["has_oral_words"]:
            formalized = self._formalize_query(query)
            rewritten_queries.append(formalized)
            rewrite_types.append("oral_formalization")

        # ========== 策略六：约束补全 ==========
        if query_features["needs_constraint"]:
            completed = self._complete_constraints(query, context)
            rewritten_queries.extend(completed)
            rewrite_types.extend(["constraint_completion"] * len(completed))

        # ========== 策略七：关联拓展（短Query）==========
        if query_features["is_short"]:
            related = self._expand_related(query)
            rewritten_queries.extend(related)
            rewrite_types.extend(["relation_expansion"] * len(related))

        # ========== 策略八：LLM语义扩展 ==========
        if self.llm_engine and len(rewritten_queries) < 3:
            llm_expanded = self._llm_expand(query, intent)
            rewritten_queries.extend(llm_expanded)
            rewrite_types.extend(["llm_expansion"] * len(llm_expanded))

        # 去重并限制数量
        unique_queries = self._deduplicate(rewritten_queries)[:max_expand]
        unique_types = rewrite_types[:len(unique_queries)]

        # 构建触发原因描述
        trigger_parts = []
        if query_features["has_oral_words"]:
            trigger_parts.append("含口语词")
        if query_features["is_short"]:
            trigger_parts.append("短Query")
        if query_features["is_complex"]:
            trigger_parts.append("复合问题")
        if query_features["needs_constraint"]:
            trigger_parts.append("需约束补全")
        trigger_reason = "、".join(trigger_parts) if trigger_parts else "检索结果不足"

        return RewriteResult(
            original_query=query,
            rewritten_queries=unique_queries,
            rewrite_types=unique_types,
            trigger_reason=trigger_reason,
            context_used=context,
        )

    # ========== 内部方法 ==========

    def _clean_and_normalize(self, query: str) -> str:
        """标准化清洗"""
        # 去除语气词
        filler_words = ["啊", "呢", "吧", "吗", "呀", "哦"]
        cleaned = query
        for word in filler_words:
            cleaned = cleaned.replace(word, "")

        # 去除多余空格
        cleaned = re.sub(r'\s+', ' ', cleaned).strip()

        # 补全简称（如"入职"补全为"入职流程")
        for abbrev, full in [("入职", "入职流程"), ("离职", "离职流程"), ("报销", "报销流程")]:
            if abbrev in cleaned and full not in cleaned:
                cleaned = cleaned.replace(abbrev, full)

        return cleaned

    def _resolve_reference(self, query: str, history: List[str]) -> str:
        """指代消解"""
        # 提取上一轮核心词
        last_turn = history[-1] if history else ""
        core_words = re.findall(r'[一-龥]{2,4}', last_turn)

        # 替换指代词
        resolved = query
        for oral, replacement in self.ORAL_TO_FORMAL.items():
            if oral in ["那个", "这个", "刚才", "上次"]:
                if oral in resolved and core_words:
                    resolved = resolved.replace(oral, core_words[0])

        return resolved

    def _split_by_dimension(self, query: str) -> List[str]:
        """维度拆分"""
        # 识别并列结构
        dimensions = []

        # 按顿号拆分
        if "、" in query:
            parts = query.split("、")
            for part in parts:
                dimensions.append(part.strip())

        # 按疑问词拆分
        question_words = ["怎么", "如何", "多少", "什么"]
        for word in question_words:
            if query.count(word) > 1:
                parts = re.split(f'{word}', query)
                for part in parts[1:]:
                    if part.strip():
                        dimensions.append(f"{word}{part.strip()}")

        return dimensions[:3] if dimensions else []

    def _expand_synonyms(self, query: str) -> str:
        """同义词扩展"""
        expanded_parts = []
        for word in query.split():
            synonyms = self.BUSINESS_SYNONYMS.get(word, [])
            if synonyms:
                expanded_parts.append(f"{word} {' '.join(synonyms[:2])}")
            else:
                expanded_parts.append(word)
        return ' '.join(expanded_parts)

    def _formalize_query(self, query: str) -> str:
        """口语正规化"""
        formalized = query
        for oral, formal in self.ORAL_TO_FORMAL.items():
            if oral in formalized:
                formalized = formalized.replace(oral, formal)
        return formalized

    def _complete_constraints(self, query: str, context: Optional[Dict]) -> List[str]:
        """约束补全"""
        completed = []

        # 时间约束补全
        completed.append(f"{query} 2024年最新")

        # 范围约束补全
        completed.append(f"{query} 企业内部")

        # 条件约束补全
        if context and context.get("kb_names"):
            completed.append(f"{query} {context['kb_names'][0]}")

        return completed[:2]

    def _expand_related(self, query: str) -> List[str]:
        """关联拓展"""
        related = []
        for word in query.split():
            relations = self.BUSINESS_RELATIONS.get(word, [])
            for rel in relations[:2]:
                related.append(f"{query} {rel}")
        return related[:3]

    def _llm_expand(self, query: str, intent: Optional[str]) -> List[str]:
        """LLM语义扩展"""
        if not self.llm_engine:
            return []

        prompt = QUERY_EXPAND_PROMPT.format(
            query=query,
            intent=intent or "通用查询",
            count=3
        )

        try:
            response = self.llm_engine.generate(prompt, max_new_tokens=200, temperature=0.3)
            # 解析JSON响应
            expanded = json.loads(response)
            return expanded if isinstance(expanded, list) else []
        except Exception as e:
            logger.warning(f"LLM扩展失败: {e}")
            return []

    def _deduplicate(self, queries: List[str]) -> List[str]:
        """去重"""
        seen = set()
        unique = []
        for q in queries:
            normalized = q.strip().lower()
            if normalized not in seen and normalized != '':
                seen.add(normalized)
                unique.append(q)
        return unique


# ========== Prompt模板 ==========

QUERY_EXPAND_PROMPT = """你是企业知识库检索优化专家。请为用户查询生成多条语义变体，提升检索召回率。

## 用户原始查询
{query}

## 场景意图
{intent}

## 扩展要求
请生成{count}条不同表述的查询语句：
1. 第一条：专业术语化表述
2. 第二条：制度条款式表述
3. 第三条：流程步骤式表述

## 输出格式
仅输出JSON数组，如：["查询1", "查询2", "查询3"]

## 示例
输入：迟到怎么处罚
输出：["员工迟到考勤处罚标准", "企业考勤迟到早退管理制度", "迟到扣款标准及处罚流程"]

请输出："""


QUERY_SPLIT_PROMPT = """你是企业知识库检索优化专家。请将复合问题拆分为多个单一维度的查询语句。

## 用户原始查询
{query}

## 拆分要求
识别问题包含的业务维度（流程、资料、时效、权限、禁忌等），拆分为多条独立子查询。

## 输出格式
仅输出JSON数组，如：["子查询1", "子查询2", "子查询3"]

## 示例
输入：加班怎么算、怎么申请、有什么限制
输出：["企业加班薪资核算标准", "员工加班申请流程与审批步骤", "企业加班时长合规限制条件"]

请输出："""


# ========== 便捷函数 ==========

def rewrite_query(
    query: str,
    results: Optional[List] = None,
    intent: Optional[str] = None,
    context: Optional[Dict] = None,
    history: Optional[List[str]] = None,
    llm_engine=None,
    threshold_count: int = 3,
    threshold_score: float = 0.4,
) -> Optional[RewriteResult]:
    """便捷函数：评估并执行Query改写

    Args:
        query: 原始查询
        results: 首次检索结果（用于评估）
        intent: 场景意图
        context: 业务上下文
        history: 对话历史
        llm_engine: LLM引擎
        threshold_count: 结果数量阈值
        threshold_score: 相似度阈值

    Returns:
        RewriteResult: 如果需要改写则返回结果，否则返回None
    """
    rewriter = QueryRewriter(llm_engine=llm_engine)

    # 评估是否需要改写
    if results:
        need_rewrite, reason = rewriter.evaluate_retrieval(
            results, threshold_count, threshold_score
        )
        if not need_rewrite:
            logger.info(f"检索结果充足，跳过Query改写")
            return None
        logger.info(f"触发Query改写: {reason}")

    # 执行改写
    rewrite_result = rewriter.rewrite(
        query=query,
        intent=intent,
        context=context,
        history=history,
    )

    logger.info(f"Query改写完成: {len(rewrite_result.rewritten_queries)}条, 触发原因: {rewrite_result.trigger_reason}")

    return rewrite_result


__all__ = [
    "QueryRewriter",
    "RewriteResult",
    "rewrite_query",
    "QUERY_EXPAND_PROMPT",
    "QUERY_SPLIT_PROMPT",
]
```

### 5.2 多路检索融合

```python
# 文件位置：ai-service/app/agent/query_rewriter.py（续）

from typing import List, Dict
from app.rag.vector_store import vector_store
from app.utils import logger


def multi_path_retrieve(
    kb_ids: List[str],
    original_query: str,
    rewritten_queries: List[str],
    rewrite_types: List[str],
    top_k: int = 10,
) -> List[Dict]:
    """多路检索并融合结果

    Args:
        kb_ids: 知识库ID列表
        original_query: 原始查询
        rewritten_queries: 改写后的查询列表
        rewrite_types: 改写类型标签列表
        top_k: 最终返回数量

    Returns:
        融合后的检索结果列表
    """
    all_results = []

    # ========== 1. 原始Query检索（权重最高）==========
    original_results = vector_store.hybrid_search(
        knowledge_base_ids=kb_ids,
        query=original_query,
        top_k=top_k,
    )

    for r in original_results:
        r["query_source"] = "original"
        r["weight"] = 1.0
        r["rewrite_type"] = None

    all_results.extend(original_results)
    logger.debug(f"原始Query检索: {len(original_results)}条")

    # ========== 2. 改写Query检索（权重递减）==========
    type_weights = {
        "synonym_expansion": 0.8,
        "oral_formalization": 0.8,
        "constraint_completion": 0.7,
        "relation_expansion": 0.6,
        "dimension_split": 0.75,
        "reference_resolution": 0.85,
        "normalization": 0.9,
        "llm_expansion": 0.7,
    }

    for i, rewritten in enumerate(rewritten_queries):
        rewrite_type = rewrite_types[i] if i < len(rewrite_types) else "unknown"
        weight = type_weights.get(rewrite_type, 0.7)

        results = vector_store.hybrid_search(
            knowledge_base_ids=kb_ids,
            query=rewritten,
            top_k=top_k // 2,  # 改写查询召回量减半
        )

        for r in results:
            r["query_source"] = "rewritten"
            r["rewrite_query"] = rewritten
            r["rewrite_type"] = rewrite_type
            r["weight"] = weight

        all_results.extend(results)
        logger.debug(f"改写Query[{rewrite_type}]检索: {len(results)}条, 权重={weight}")

    # ========== 3. 结果融合（加权去重）==========
    merged = merge_and_deduplicate(all_results)

    logger.info(f"多路检索融合: 总{len(all_results)}条 → 去重后{len(merged)}条")

    return merged[:top_k]


def merge_and_deduplicate(results: List[Dict]) -> List[Dict]:
    """加权融合与去重"""

    # 按内容分组去重
    grouped = {}
    for r in results:
        # 用chunk_id或内容前50字作为唯一标识
        chunk_key = r.get("chunk_id") or (r.get("content", "")[:50])

        if chunk_key not in grouped:
            grouped[chunk_key] = r
        else:
            existing = grouped[chunk_key]

            # 计算加权分数
            existing_weighted_score = existing.get("score", 0) * existing.get("weight", 1.0)
            new_weighted_score = r.get("score", 0) * r.get("weight", 0.7)

            # 保留加权分数更高的
            if new_weighted_score > existing_weighted_score:
                grouped[chunk_key] = r

            # 记录所有来源（用于溯源展示）
            if "query_sources" not in grouped[chunk_key]:
                grouped[chunk_key]["query_sources"] = [existing.get("query_source")]
            if r.get("query_source") not in grouped[chunk_key]["query_sources"]:
                grouped[chunk_key]["query_sources"].append(r.get("query_source"))

    # 按加权分数排序
    sorted_results = sorted(
        grouped.values(),
        key=lambda x: x.get("score", 0) * x.get("weight", 1.0),
        reverse=True
    )

    return sorted_results


__all__.extend(["multi_path_retrieve", "merge_and_deduplicate"])
```

### 5.3 集成到现有流程

```python
# 修改位置：ai-service/app/rag/router.py 的 chat_json 函数

# ========== 导入模块 ==========
from app.agent.query_rewriter import rewrite_query, multi_path_retrieve, RewriteResult

# ========== Step 3: ReAct迭代检索（增强版）==========
iteration_records = []

try:
    # 首次检索
    all_results, iteration_records = react_retrieve(
        vector_store=vector_store,
        kb_ids=kb_ids,
        query=request.query,
        max_iterations=max_iterations,
        top_k=request.top_k,
    )
    logger.info(f"首次检索: {len(all_results)}条结果")

    # ========== Query改写评估与执行 ==========
    # 注入LLM引擎
    inference_engine = rag_factory.get_llm_engine()

    rewrite_result = rewrite_query(
        query=request.query,
        results=all_results,
        intent=intent.value,
        context={"kb_ids": kb_ids, "kb_names": kb_names},
        history=None,  # 多轮场景可传入
        llm_engine=inference_engine,
        threshold_count=3,
        threshold_score=0.4,
    )

    if rewrite_result:
        # Query改写生效
        logger.info(f"Query改写触发: {rewrite_result.trigger_reason}")
        logger.info(f"改写语句: {rewrite_result.rewritten_queries}")

        # 多路二次检索
        rewritten_results = multi_path_retrieve(
            kb_ids=kb_ids,
            original_query=request.query,
            rewritten_queries=rewrite_result.rewritten_queries,
            rewrite_types=rewrite_result.rewrite_types,
            top_k=request.top_k,
        )

        # 合并结果
        all_results = merge_and_deduplicate(all_results + rewritten_results)

        # 记录改写过程（用于前端展示）
        iteration_records.append({
            "thought": f"原始检索结果不足({len(all_results)}条<{3}条)，触发Query改写",
            "action": f"改写为: {', '.join(rewrite_result.rewritten_queries[:3])}",
            "observation": f"二次检索获得{len(rewritten_results)}条结果",
            "results_count": len(rewritten_results),
            "rewrite_queries": rewrite_result.rewritten_queries,
            "rewrite_types": rewrite_result.rewrite_types,
            "trigger_reason": rewrite_result.trigger_reason,
        })

        logger.info(f"改写后总结果: {len(all_results)}条")

except Exception as e:
    logger.warning(f"ReAct检索失败，降级为普通检索: {e}")
    # ... 降级逻辑
```

## 六、配置管理

### 6.1 配置项定义

```python
# 文件位置：ai-service/app/unified_config.py

class QueryRewriteConfig:
    """Query改写配置"""

    # 是否启用改写
    ENABLE_QUERY_REWRITE: bool = True

    # 触发阈值
    REWRITE_THRESHOLD_COUNT: int = 3      # 结果数量阈值
    REWRITE_THRESHOLD_SCORE: float = 0.4  # 相似度阈值

    # 改写限制
    MAX_REWRITE_COUNT: int = 5            # 最大改写语句数
    MAX_QUERY_LENGTH: int = 100           # 单条查询最大长度

    # 分级策略
    SHORT_QUERY_THRESHOLD: int = 15       # 短Query阈值
    LONG_QUERY_THRESHOLD: int = 40        # 长Query阈值

    # 权重配置
    QUERY_WEIGHTS = {
        "original": 1.0,
        "synonym_expansion": 0.8,
        "oral_formalization": 0.8,
        "constraint_completion": 0.7,
        "relation_expansion": 0.6,
        "dimension_split": 0.75,
        "reference_resolution": 0.85,
        "normalization": 0.9,
        "llm_expansion": 0.7,
    }

    # 词典路径（可从YAML加载）
    SYNONYM_DICT_PATH: str = "config/synonyms.yaml"
    ORAL_DICT_PATH: str = "config/oral_terms.yaml"
    RELATION_DICT_PATH: str = "config/business_relations.yaml"
```

### 6.2 词典文件格式

```yaml
# config/synonyms.yaml
报销:
  - 费用申请
  - 报账
  - 开支申报
  - 费用报销
请假:
  - 休假申请
  - 假期申请
  - 请假审批
  - 休假
出差:
  - 差旅
  - 外出办公
  - 异地工作
  - 公出
年假:
  - 带薪休假
  - 法定假期
  - 年休
  - 假期

# config/oral_terms.yaml
怎么: 流程 操作步骤
如何: 流程 申请方法
多少: 标准 限额 金额
能不能: 是否允许 条件
什么时候: 时间节点 时限
哪里: 地点 位置 渠道
谁: 负责人 审批人 联系人

# config/business_relations.yaml
年假:
  - 带薪休假
  - 法定假期
  - 假期余额查询
报销:
  - 费用标准
  - 审批流程
  - 发票要求
请假:
  - 请假类型
  - 审批流程
  - 假期余额
```

## 七、前端展示增强

### 7.1 召回详情展示改写过程

```typescript
// frontend/client/src/pages/AgentPage/AgentChatSection.tsx

// 接口扩展
interface IRetrievalLog {
  iteration: number;
  thought?: string;
  action?: string;
  observation?: string;
  results_count?: number;
  // Query改写新增字段
  rewrite_queries?: string[];     // 改写后的查询语句
  rewrite_types?: string[];       // 改写类型标签
  trigger_reason?: string;        // 触发原因
}

// UI展示组件
{/* Query改写过程展示 */}
{log.rewrite_queries && log.rewrite_queries.length > 0 && (
  <div className="mt-3 p-3 bg-blue-50 rounded-lg border border-blue-200">
    <div className="flex items-center gap-2 mb-2">
      <Badge variant="outline" className="bg-blue-100 text-blue-700">
        Query改写
      </Badge>
      <span className="text-xs text-muted-foreground">
        触发原因: {log.trigger_reason}
      </span>
    </div>

    <div className="space-y-1.5">
      {log.rewrite_queries.map((q, qi) => (
        <div key={qi} className="flex items-center gap-2 text-xs">
          <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
            {log.rewrite_types?.[qi] || '扩展'}
          </Badge>
          <span className="text-blue-600">{q}</span>
        </div>
      ))}
    </div>

    {log.observation && (
      <div className="mt-2 pt-2 border-t border-blue-200 text-xs text-blue-500">
        {log.observation}
      </div>
    )}
  </div>
)}
```

### 7.2 结果来源标注

```typescript
// 每个召回块增加来源标注
interface IRetrievedChunk {
  ...
  query_source?: string;      // "original" | "rewritten"
  query_sources?: string[];   // 多源融合时显示所有来源
  rewrite_query?: string;     // 具体改写语句
  rewrite_type?: string;      // 改写类型
}

// UI展示
{chunk.query_sources && chunk.query_sources.length > 0 && (
  <div className="flex items-center gap-1 mt-1">
    <Badge variant="outline" className="text-[10px] h-4">
      来源: {chunk.query_sources.includes('original') ? '原始' : '改写'}
    </Badge>
    {chunk.rewrite_type && (
      <Badge variant="secondary" className="text-[10px] h-4">
        {chunk.rewrite_type}
      </Badge>
    )}
  </div>
)}
```

## 八、预期效果

### 8.1 命中率提升预期

|场景|原始命中率|改写后命中率|提升幅度|
|---|---|---|---|
|口语查询"怎么请假"|~30%|~85%|+55%|
|同义词缺失"报账流程"|~20%|~75%|+55%|
|条件缺失"出差标准"|~40%|~90%|+50%|
|复合问题"加班怎么算怎么申请"|~35%|~80%|+45%|
|指代模糊"那资料呢"|~15%|~70%|+55%|
|专业术语查询|~70%|~85%|+15%|

### 8.2 性能影响评估

|指标|数值|说明|
|---|---|---|
|改写触发率|~30%|仅低命中场景触发|
|规则改写耗时|<10ms|同义词/口语/关联|
|LLM改写耗时|~200ms|语义扩展/维度拆分|
|二次检索耗时|~50ms|多路并行检索|
|总耗时增量|~260ms|仅改写场景增加|

## 九、实施计划

### 9.1 阶段规划

|阶段|内容|周期|优先级|
|---|---|---|---|
|Phase 1|规则引擎（同义词+口语+关联）|2天|P0|
|Phase 2|QueryRewriter核心模块|1天|P0|
|Phase 3|多路检索融合|1天|P0|
|Phase 4|集成到chat_json流程|0.5天|P0|
|Phase 5|LLM语义扩展|1天|P1|
|Phase 6|前端展示增强|1天|P1|
|Phase 7|配置文件+词典管理|1天|P1|
|Phase 8|多轮指代消解|1天|P2|

### 9.2 文件变更清单

|文件|操作|说明|
|---|---|---|
|`ai-service/app/agent/query_rewriter.py`|新增|Query改写核心模块|
|`ai-service/app/agent/__init__.py`|修改|导出QueryRewriter|
|`ai-service/app/rag/router.py`|修改|集成改写流程|
|`ai-service/app/unified_config.py`|修改|添加QueryRewriteConfig|
|`ai-service/config/synonyms.yaml`|新增|同义词词典|
|`ai-service/config/oral_terms.yaml`|新增|口语词词典|
|`ai-service/config/business_relations.yaml`|新增|关联拓展词典|
|`frontend/client/src/api/agent.ts`|修改|添加改写字段类型|
|`frontend/client/src/pages/AgentPage/AgentChatSection.tsx`|修改|展示改写过程|

## 十、权限边界说明

所有 Query 改写**只改语句、不改权限、不改检索范围**：

- 改写后的所有 Query，依然**仅在当前智能体绑定的知识库分区内检索**
- 无任何自动跨类目、跨分区路由逻辑
- 改写属于「检索输入优化」，不属于「业务路由调度」

完全兼容：**智能体创建即绑定知识库、无自主路由**的核心架构。

## 十一、模块价值总结

|价值维度|说明|
|---|---|
|解决召回低|多角度扩展，避免因用户表述与文档不一致导致漏召回|
|解决语义稀释|长句拆分、维度提纯，让每一次检索聚焦单一意图|
|解决对话失效|指代消解让多轮问答检索稳定可用|
|提升精准度|约束补全避免泛检索、错检索|
|零架构冲突|前置轻量模块，不改动权限、不改动CoT/ReAct、无跨库路由|
|企业落地必备|低成本高收益，提升RAG准确率、减少幻觉、降低答非所问|