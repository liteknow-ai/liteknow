# LiteKnow 企业级 Tool & Skill 完整架构设计

> 参照：Hermes Agent (Nous Research) 的 Tool/Skill 体系
> 融合：已有 `enterprise_skill_tool_design.md` + `企业级Agent差距分析.md`
> 目标：输出可直接开发落地的完整设计方案

---

## 目录

1. [架构总览](#一架构总览)
2. [Skill 层深化设计](#二skill-层深化设计)
3. [Agent 任务编排（Delegation 模式）](#三agent-任务编排delegation-模式)
4. [多轮记忆与 Session 搜索](#四多轮记忆与-session-搜索)
5. [Skill 自我迭代（自举机制）](#五skill-自我迭代自举机制)
6. [可观测性与质量度量](#六可观测性与质量度量)
7. [三合一体质检验收闭环](#七三合一体质检验收闭环)
8. [Hermes 借鉴完整对照表](#八hermes-借鉴完整对照表)
9. [实施路线图](#九实施路线图)
10. [附录：关键数据模型 DDL](#十附录关键数据模型-ddl)

---

## 一、架构总览

### 1.1 整体分层

```
┌──────────────────────────────────────────────────────────────────────┐
|                        LiteKnow Tool & Skill 架构                     |
├──────────────────────────────────────────────────────────────────────┤
|                                                                      |
|  📱 用户交互层                                                       |
|  ├── 企微/飞书/微信三端                                              |
|  ├── Web 管理后台 (Admin/Operator)                                   |
|  └── 审批面板 (Approval Panel)                                       |
|                                                                      |
|  🔧 Tool 层 (已有 MCP 协议，保持不动)                                 |
|  ├── mcp_my_tool           # 原子能力定义（名称+描述+参数Schema）      |
|  ├── McpToolEngine.callTool # 执行+参数校验+限流+脱敏                 |
|  └── McpCallLog             # 调用日志                               |
|                                                                      |
|  📦 Skill 层 (新增/深化) ← 核心新增层                                |
|  ├── mcp_skill              # Skill 定义（分组+行为规则+审批配置）     |
|  ├── mcp_skill_tool         # Skill-工具关联（顺序+必需标记）          |
|  ├── mcp_agent_skill        # Agent-Skill 绑定                        |
|  ├── mcp_skill_version      # Skill 版本历史/回滚                     |
|  └── SkillManager           # 运行时 Skill 分组+注入                  |
|                                                                      |
|  🤖 Agent 层 (深化)                                                  |
|  ├── Agent 核心 (ReAct Loop)  # 已有，保持不变                       |
|  ├── Agent 编排引擎 (新增)    # 子Agent 扇出/流水线                    |
|  │   └── agent_task_graph    # 任务编排表                             |
|  ├── 记忆系统 (新增)          # 短期+长期+Session搜索                 |
|  │   └── agent_memory_*      # 记忆数据表                             |
|  └── 自迭代助手 (新增)        # 自动发现→创建 Skill                    |
|                                                                      |
|  🧬 自迭代层 (新增) ← 最核心差异化                                  |
|  ├── Skill Curator            # 后台守护：生命周期管理                |
|  ├── 三合一质检闭环            # 召回测试→调优→效果评测               |
|  ├── 可观测Dashboard          # 工具/Skill/Agent 健康度               |
|  └── Cron 调度器               # 定时任务+事件驱动                    |
|                                                                      |
|  🔐 安全合规层 (深化)                                                |
|  ├── RBAC 权限 (用户→角色→Skill→Tool)  # 已有，对接 Skill 层        |
|  ├── 审批流 (NONE/NOTIFY/APPROVE)      # 已有，升级为 Skill 级      |
|  └── 数据脱敏 + 审计日志               # 已有                        |
|                                                                      |
└──────────────────────────────────────────────────────────────────────┘
```

### 1.2 数据流

```
用户提问 -> Agent (ReAct)
    |
    ├─ ① 加载 Agent 绑定的 Skill 列表
    |     └─ Skill 展开为工具列表（带分组前缀+审批标记）
    |
    ├─ ② Agent 根据意图 + 记忆 选择工具
    |     └─ ToolRecommender 过滤 top-k 相关工具
    |
    ├─ ③ 调用工具
    |     ├─ 检查权限（用户→角色→Skill→Tool）
    |     ├─ 检查审批（APPROVE 级别 -> 写入待办表）
    |     └─ McpToolEngine.callTool() 执行
    |
    ├─ ④ 复杂任务 -> 触发 Agent 编排
    |     └─ 扇出子Agent -> 并行/流水线执行 -> 汇总
    |
    ├─ ⑤ 成功模式检测 -> 触发自迭代
    |     └─ 检测到重复组合 -> 生成 Skill 草案 -> 推审批
    |
    └─ ⑥ 记录全链路 trace + 可观测指标
```

---

## 二、Skill 层深化设计

### 2.1 已有设计回顾

你的 `enterprise_skill_tool_design.md` 已设计完成：

| 设计项 | 状态 |
|--------|------|
| `mcp_skill` 表 | ✅ 已设计 |
| `mcp_skill_tool` 表 | ✅ 已设计 |
| `mcp_agent_skill` 表 | ✅ 已设计 |
| Skill 命名前缀 `category__tool_name` | ✅ 已设计 |
| 审批流三级 `NONE/NOTIFY/APPROVE` | ✅ 已设计 |
| `mcp_approval` 审批待办表 | ✅ 已设计 |
| `ToolRecommender` 语义匹配 | ✅ 已设计 |
| 用户级权限 `sys_role_permission` | ✅ 已设计 |
| `mcp_tool_stats` 使用统计 | ✅ 已设计 |

### 2.2 需新增的字段和表

#### (1) 扩展 `mcp_skill` 表 —— 增加自迭代相关字段

```sql
ALTER TABLE mcp_skill ADD COLUMN (
    -- 来源溯源
    provenance         VARCHAR(20) DEFAULT ''manual''
                       COMMENT ''来源: manual/agent/import/system'',
    created_by_agent_id BIGINT COMMENT ''创建此Skill的Agent ID(provenance=agent时)'',
    state              VARCHAR(20) DEFAULT ''draft''
                       COMMENT ''draft(草稿)/published(已发布)/stale(过时)/archived(归档)'',
    approved_by        BIGINT COMMENT ''审批人ID'',
    approved_at        DATETIME COMMENT ''审批时间'',

    -- 自迭代统计
    use_count          INT DEFAULT 0 COMMENT ''累计使用次数'',
    success_count      INT DEFAULT 0 COMMENT ''累计成功次数'',
    success_rate       DECIMAL(5,2) GENERATED ALWAYS AS (
                           IF(use_count>0, success_count/use_count*100, NULL)
                       ) STORED COMMENT ''成功率(自动计算)'',
    avg_duration_ms    INT COMMENT ''平均执行耗时'',
    last_used_at       DATETIME COMMENT ''最后使用时间'',
    last_eval_score    DECIMAL(5,2) COMMENT ''最近一次质量评测得分(0-100)'',

    -- 生命周期控制
    pinned             INT DEFAULT 0 COMMENT ''是否置顶(1=不受自动归档影响)'',
    stale_at           DATETIME COMMENT ''标记为过时的时间'',
    archived_at        DATETIME COMMENT ''归档时间'',
    archive_reason     VARCHAR(500) COMMENT ''归档原因'',

    -- 内容
    prompt_hint        TEXT COMMENT ''LLM提示：在什么场景下使用此Skill'',
    execution_rules    JSON COMMENT ''执行规则(审批级别/限流/超时等)'',
    category_path      VARCHAR(200) COMMENT ''分类路径(如 document/export)'',
    tags               JSON COMMENT ''标签数组(用于检索匹配)'',

    -- 元信息
    version            INT DEFAULT 1,
    changelog          TEXT COMMENT ''版本变更说明'',
    snapshot_backup    TEXT COMMENT ''变更前的完整快照(JSON格式备份)''
);
```

#### (2) 新增 `mcp_skill_eval` 表 —— Skill 质量评测记录

```sql
-- 每次 Skill 质量评测记录
CREATE TABLE mcp_skill_eval (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    skill_id        BIGINT NOT NULL COMMENT ''被评测的Skill'',
    eval_type       VARCHAR(20) NOT NULL COMMENT ''类型: periodic(定时)/manual(手动)/agent(Agent触发)'',
    accuracy_score  DECIMAL(5,2) COMMENT ''准确度(0-100)'',
    completeness_score DECIMAL(5,2) COMMENT ''完整度(0-100)'',
    relevance_score DECIMAL(5,2) COMMENT ''相关度(0-100)'',
    efficiency_score DECIMAL(5,2) COMMENT ''效率(0-100)'',
    overall_score   DECIMAL(5,2) COMMENT ''综合得分'',
    issues          JSON COMMENT ''发现的问题列表[{type, description, severity}]'',
    suggestions     TEXT COMMENT ''优化建议'',
    eval_context    TEXT COMMENT ''评测上下文(测试用例+结果)'',
    evaluated_by    BIGINT COMMENT ''评测人(空=自动评测)'',
    created_at      DATETIME,

    INDEX idx_skill (skill_id),
    INDEX idx_score (overall_score),
    FOREIGN KEY (skill_id) REFERENCES mcp_skill(id)
);
```

#### (3) 新增 `mcp_skill_auto_discovery_log` 表 —— Agent 自动发现日志

```sql
-- Agent 发现可复用的工具组合模式时记录
CREATE TABLE mcp_skill_auto_discovery (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    session_id      VARCHAR(64) NOT NULL,
    agent_id        BIGINT NOT NULL,
    trigger_type    VARCHAR(30) NOT NULL
                    COMMENT ''triggers: complex_task(5+步)/repeat_pattern(重复3次)
                               /user_feedback(用户纠正)/explicit_save(用户要求保存)'',
    discovered_name VARCHAR(200) COMMENT ''自动生成的Skill名称建议'',
    discovered_desc TEXT COMMENT ''自动生成的Skill描述'',
    tool_sequence  JSON NOT NULL COMMENT ''使用的工具序列[{tool, order, params_summary}]'',
    execution_path  TEXT COMMENT ''执行路径摘要(ReAct过程)'',
    success_metric  DECIMAL(5,2) COMMENT ''成功率/满意度'',
    draft_generated INT DEFAULT 0 COMMENT ''是否已生成SKill草案'',
    draft_skill_id  BIGINT COMMENT ''生成的Skill ID(如果已生成)'',
    approved        INT DEFAULT 0 COMMENT ''是否已审批'',
    created_at      DATETIME,

    INDEX idx_agent (agent_id),
    INDEX idx_trigger (trigger_type),
    INDEX idx_draft (draft_skill_id)
);
```

#### (4) 新增 `agent_conversation_memory` 表 —— 对话记忆

```sql
-- 会话级短期/长期记忆
CREATE TABLE agent_conversation_memory (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    session_id      VARCHAR(64) NOT NULL COMMENT ''会话ID'',
    agent_id        BIGINT NOT NULL COMMENT ''智能体ID'',
    tenant_id       BIGINT NOT NULL COMMENT ''租户ID'',
    user_id         BIGINT NOT NULL COMMENT ''用户ID'',

    -- Hermes 的 bookend 模式: 存首尾摘要
    bookend_start   TEXT COMMENT ''会话开头摘要(前3轮)'',
    bookend_end     TEXT COMMENT ''会话结尾摘要(最后3轮)'',
    compressed_body TEXT COMMENT ''压缩后的中间对话内容'',

    -- 对话统计
    turn_count      INT DEFAULT 0 COMMENT ''对话轮次'',
    token_count     INT DEFAULT 0 COMMENT ''Token消耗'',
    tool_call_count INT DEFAULT 0 COMMENT ''工具调用次数'',

    -- 时间线
    started_at      DATETIME NOT NULL,
    last_active_at  DATETIME,
    ended_at        DATETIME COMMENT ''会话结束时间(空=活跃中)'',
    status          VARCHAR(20) DEFAULT ''active'' COMMENT ''active/compressed/archived'',

    INDEX idx_session (session_id),
    INDEX idx_user_agent (user_id, agent_id),
    INDEX idx_tenant_time (tenant_id, last_active_at),
    INDEX idx_status_time (status, last_active_at)
);
```

#### (5) 新增 `agent_long_term_memory` 表 —— 长期持久记忆

```sql
CREATE TABLE agent_long_term_memory (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    tenant_id       BIGINT NOT NULL,
    user_id         BIGINT NOT NULL COMMENT ''所属用户(0=全局)'',
    agent_id        BIGINT COMMENT ''所属Agent(空=全局)'',
    memory_type     VARCHAR(30) NOT NULL
                    COMMENT ''类型: preference(偏好)/fact(事实)/entity(实体)
                              /business_rule(业务规则)/workflow(流程)'',
    content         TEXT NOT NULL COMMENT ''记忆内容(结构化JSON)'',
    summary         VARCHAR(500) COMMENT ''摘要(用于快速匹配)'',

    -- 语义检索 (需要 Milvus 或 pgvector)
    embedding_id    VARCHAR(64) COMMENT ''向量ID(关联向量数据库)'',

    -- 优先级控制
    importance      INT DEFAULT 5 COMMENT ''重要性 1-10 (>=8 常驻注入 prompt)'',
    confidence      DECIMAL(3,2) DEFAULT 0.80 COMMENT ''置信度 0-1'',

    -- 有效期
    ttl_seconds     INT COMMENT ''有效期秒数(空=永久)'',
    expires_at      DATETIME COMMENT ''过期时间'',
    last_accessed_at DATETIME,
    access_count    INT DEFAULT 0,

    -- 溯源
    source_session  VARCHAR(64) COMMENT ''来源会话ID'',
    created_at      DATETIME,
    updated_at      DATETIME,

    INDEX idx_user_type (user_id, memory_type),
    INDEX idx_importance (importance DESC),
    INDEX idx_expires (expires_at),
    INDEX idx_agent (agent_id)
);
```

#### (6) 新增 `agent_task_graph` 表 —— Agent 任务编排

```sql
CREATE TABLE agent_task_graph (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    root_session_id VARCHAR(64) NOT NULL COMMENT ''根会话ID'',
    parent_task_id  BIGINT COMMENT ''父任务ID(支持嵌套)'',
    agent_id        BIGINT NOT NULL COMMENT ''执行Agent'',
    user_id         BIGINT NOT NULL,
    tenant_id       BIGINT NOT NULL,

    -- 任务定义
    goal            TEXT NOT NULL COMMENT ''子任务目标'',
    input_context   TEXT COMMENT ''入参上下文'',
    expected_output VARCHAR(500) COMMENT ''期望输出描述'',

    -- 依赖的任务ID列表
    depends_on      JSON COMMENT ''依赖的任务ID列表(空=无依赖)'',
    sort_order      INT DEFAULT 0 COMMENT ''同一层级的执行顺序'',
    execution_mode  VARCHAR(20) DEFAULT ''auto''
                    COMMENT ''auto(自动)/manual(需人工确认后执行)'',

    -- 执行状态
    status          VARCHAR(20) DEFAULT ''pending''
                    COMMENT ''pending/waiting(等待依赖)/running/completed/failed/skipped'',
    progress        INT DEFAULT 0 COMMENT ''进度百分比 0-100'',
    output_summary  TEXT COMMENT ''执行结果摘要'',
    error_message   TEXT,
    retry_count     INT DEFAULT 0,
    max_retries     INT DEFAULT 3,

    -- 时间
    started_at      DATETIME,
    completed_at    DATETIME,
    created_at      DATETIME,

    -- 索引
    INDEX idx_root (root_session_id),
    INDEX idx_parent (parent_task_id),
    INDEX idx_status (status),
    INDEX idx_agent_status (agent_id, status),
    FOREIGN KEY (parent_task_id) REFERENCES agent_task_graph(id)
);
```

### 2.3 Skill 运行时注入 LLM 的格式

当 Skill 层就绪后，LLM 看到的工具列表从扁平变为分组结构：

```json
{
  "tools": [
    {
      "function": {
        "name": "skill__document__file_list",
        "description": "[文档处理] 列出指定目录下的文件",
        "parameters": {
          "type": "object",
          "properties": {
            "path": {"type": "string", "description": "目录路径(默认: /data/docs)"}
          }
        }
      }
    },
    {
      "function": {
        "name": "skill__knowledge__kb_search",
        "description": "[知识库检索] 语义搜索知识库中的相关内容",
        "parameters": {
          "type": "object",
          "properties": {
            "query": {"type": "string", "description": "搜索关键词"},
            "top_k": {"type": "integer", "description": "返回条数(默认: 5)"}
          }
        }
      }
    },
    {
      "function": {
        "name": "need_approval__export__export_docx",
        "description": "⚠️ [导出-需审批] 将文档导出为 Word 格式。注意：此操作需要审批",
        "parameters": {
          "type": "object",
          "properties": {
            "content": {"type": "string", "description": "文档内容"},
            "template": {"type": "string", "description": "模板ID"}
          }
        }
      }
    }
  ]
}
```

关键设计点：
- **命名前缀**: `{skill_category}__{tool_name}` 帮助 LLM 按上下文过滤
- **描述前缀**: `[文档处理]`、`[知识库检索]` 分组展示
- **审批标记**: `need_approval__` 前缀，工具引擎拦截后审批
- **⚠️ 标记**: 在描述中提示 LLM 此操作需要审批

---

## 三、Agent 任务编排（Delegation 模式）

### 3.1 为什么需要

从差距分析已明确：当前架构是**单 Agent**，所有请求命中同一 Agent。企业复杂场景需要：

| 场景 | 单 Agent 问题 | 编排方案 |
|------|-------------|---------|
| "查询上月质检数据并生成报告" | 一个Agent做所有事，上下文爆炸 | A查数据 -> B生成报告(流水线) |
| "对比A/B供应商的报价" | 无并发，串行慢 | 同时查A供应商知识库+B供应商知识库(扇出) |
| "帮我完成标书编写" | 30+工具选择困难 | 拆解为: 查模板->写技术方案->写商务部分->汇总(树状) |

### 3.2 三种编排模式

#### 模式 1：扇出 (Fan-out) —— 并行执行，汇总归并

```
用户: "对比A公司和B公司的产品方案"
    |
    v
主Agent拆解:
+-----------------------------------------+
| task1: 从知识库查询A公司产品信息         |
| task2: 从知识库查询B公司产品信息         |
| task3: 汇总对比(依赖task1+task2)         |
+-----------------------------------------+
    |
    v 并行执行
+------------+  +------------+
| 子Agent A  |  | 子Agent B  |
| 查A知识空间 |  | 查B知识空间 |
| kb_search  |  | kb_search  |
+------+-----+  +------+-----+
       |               |
       +-------+-------+
               v
+------------------+
| 主Agent: 汇总对比  |
| 输出对比报告       |
+------------------+
```

#### 模式 2：流水线 (Pipeline) —— 链式执行，前输出=后输入

```
用户: "生成一份本月质检报告"
    |
    v
+-------------+    +--------------+    +-------------+
| 子Agent A   | -> | 子Agent B    | -> | 子Agent C   |
| 查询质检数据  |    | 数据分析+汇总 |    | 生成报告+导出|
| kb_search    |    | 数据统计     |    | export_docx |
+-------------+    +--------------+    +-------------+
```

#### 模式 3：条件依赖 —— 复杂流程的条件分支

条件分支（如"工单分类→紧急处理/常规处理"）通过 task 级别的 `depends_on` 字段表达，由 TemplateExecutor 内部的 `waitForDependency` 机制处理。

```
串行(parallel=false) + 并行(parallel=true) + 条件依赖(depends_on) 已覆盖所有编排模式。
不需要独立的 DAG 执行器。
```

### 3.3 与 Dify 工作流的关系

| 维度 | Agent 编排 | Dify 工作流 |
|------|-----------|------------|
| **调用者** | LLM Agent 动态决策 | 管理员预设编排 |
| **灵活性** | 运行时 Agent 自主拆解 | 固定流程模板 |
| **场景** | 非结构化复杂任务 | 确定性业务自动化 |
| **执行** | 子 Agent (LLM驱动) | 流程节点 (规则驱动) |
| **关系** | 互补：Agent编排在执行中可触发Dify工作流作为子节点 |

---

## 四、多轮记忆与 Session 搜索

### 4.1 三层记忆架构

```
+---------------------------------------------------+
|              LiteKnow 记忆系统                      |
+---------------------------------------------------+
|                                                    |
|  L1: 短期记忆 (对话轮次内)                          |
|  +-------------------------------------------+    |
|  |  存储: Redis (key=session_id, TTL=会话超时)|    |
|  |  策略: Token 超限 -> 自动摘要压缩中间内容    |    |
|  |  注入: 直接拼入 Agent system prompt        |    |
|  +-------------------------------------------+    |
|                                                    |
|  L2: 长期记忆 (跨会话持久化)                        |
|  +-------------------------------------------+    |
|  |  存储: agent_long_term_memory (MySQL)       |    |
|  |         + Milvus (向量索引)                 |    |
|  |  策略: 重要性>=8 常驻注入 prompt            |    |
|  |        重要性<8 按向量匹配注入 top-3         |    |
|  +-------------------------------------------+    |
|                                                    |
|  L3: Session 搜索 (历史对话检索)                   |
|  +-------------------------------------------+    |
|  |  存储: ES (索引对话摘要)                    |    |
|  |  场景: "我上次问的那个质检标准是什么"        |    |
|  |  实现: 全文检索 (对标 Hermes session_search)|    |
|  +-------------------------------------------+    |
|                                                    |
+----------------------------------------------------+
```

### 4.2 记忆注入策略

```java
public class MemoryInjector {

    /** 组装记忆上下文，注入 system prompt */
    public String buildMemoryContext(Long userId, Long agentId, String currentQuery) {
        StringBuilder ctx = new StringBuilder();

        // 1. 长期记忆：高重要性常驻
        List<LongTermMemory> highImportance = memoryMapper
            .selectByImportance(userId, agentId, 8);
        for (LongTermMemory m : highImportance) {
            ctx.append("📌 [常驻记忆] ").append(m.getContent()).append("\\n");
        }

        // 2. 长期记忆：语义匹配 top-3
        List<LongTermMemory> matched = memoryMapper
            .searchSimilar(userId, agentId, currentQuery, 3);
        for (LongTermMemory m : matched) {
            ctx.append("📎 [相关记忆] ").append(m.getSummary()).append("\\n");
        }

        // 3. 短期记忆摘要
        ConversationMemory shortTerm = memoryMapper
            .getActiveSession(userId, agentId);
        if (shortTerm != null && shortTerm.getCompressedBody() != null) {
            ctx.append("💬 [本轮对话历史] ").append(shortTerm.getCompressedBody()).append("\\n");
        }

        return ctx.toString();
    }
}
```

### 4.3 Session 搜索工具

LiteKnow 需要新增一个 **Agent 可调用的搜索工具**：

```
工具名: session_search
描述:   搜索历史会话中的相关内容
参数:
  query:     搜索关键词 (必填)
  tenant_id: 租户筛选 (必填)
  user_id:   用户筛选 (可选)
  agent_id:  Agent筛选 (可选)
  limit:     返回条数 (默认5)

返回:
  session_id: 会话ID
  summary:    会话摘要
  match:      匹配片段
  timestamp:  会话时间
```

**实现方式**：使用 ES 的 `match` 查询，在 `agent_conversation_memory` 表字段上全文本检索。

---

## 五、Skill 自我迭代（自举机制）

### 5.1 Hermes 模式的 LiteKnow 适配

这是从 Hermes 借鉴的最核心设计。整体流程：

```
+--------------------------------------------------------------------+
|  LiteKnow Skill 自迭代完整生命周期                                   |
+--------------------------------------------------------------------+
|                                                                    |
|  Phase A: 发现 <- Agent 在执行中自动检测                             |
|  +-----------------------------------------------------------+    |
|  |  触发条件:                                                    |
|  |  +-- 复杂任务完成 (5+ 工具成功调用，无报错)                     |
|  |  +-- 重复模式 (同一个流程被 3 个不同用户使用过)                 |
|  |  +-- 用户显式要求 ("记住这个流程")                             |
|  |  +-- 用户纠正后成功 ("不对，应该先查模板再填写")                |
|  |  +-- 高价值结果 (用户点赞/评分>=4)                            |
|  +-----------------------------------------------------------+    |
|           |                                                        |
|           v                                                        |
|  Phase B: 提炼 <- LLM 自动分析工具序列                              |
|  +-----------------------------------------------------------+    |
|  |  LLM 生成:                                                    |
|  |  +-- Skill 名称 (如 "质检报告生成流程")                       |
|  |  +-- Skill 描述 (给其他 Agent 看的触发条件)                     |
|  |  +-- 工具列表 (按调用顺序 + 必需标记)                          |
|  |  +-- prompt_hint (使用场景提示)                                |
|  |  +-- execution_rules (约束规则)                                |
|  |  +-- tags (标签,用于检索)                                     |
|  +-----------------------------------------------------------+    |
|           |                                                        |
|           v                                                        |
|  Phase C: 审批 <- 管理员确认                                        |
|  +-----------------------------------------------------------+    |
|  |  推送到管理员审批面板:                                         |
|  |  +-- 展示 Skill 草案内容                                      |
|  |  +-- 展示来源会话摘要                                          |
|  |  +-- 管理员可: 批准 / 驳回 / 修改后批准                        |
|  |  +-- 审批后 state = ''published''                              |
|  +-----------------------------------------------------------+    |
|           |                                                        |
|           v                                                        |
|  Phase D: 使用 <- 团队共享可复用                                    |
|  +-----------------------------------------------------------+    |
|  |  Skill 发布后:                                                |
|  |  +-- 自动出现在相关 Agent 的工具列表中                         |
|  |  +-- Agent 可根据 prompt_hint 自动调用                         |
|  |  +-- 管理员可手动绑定到指定 Agent                              |
|  |  +-- 使用数据自动回写 (use_count等)                            |
|  +-----------------------------------------------------------+    |
|           |                                                        |
|           v                                                        |
|  Phase E: 维护 <- Curator 后台守护                                  |
|  +-----------------------------------------------------------+    |
|  |  定期检查:                                                    |
|  |  +-- 闲置 30 天无使用 -> state = ''stale'' -> 通知管理员       |
|  |  +-- 成功率 < 80% -> 标记"需优化" -> 推送给管理员               |
|  |  +-- Pin 的 Skill 不受影响                                     |
|  |  +-- 归档前自动备份 (snapshot_backup)                          |
|  +-----------------------------------------------------------+    |
|                                                                    |
+--------------------------------------------------------------------+
```

### 5.2 自动发现触发器核心逻辑

```java
@Component
public class SkillAutoDiscoveryTrigger {

    /**
     * Agent 完成任务后调用此方法
     */
    public void afterAgentCompletion(AgentSession session, AgentCompletionResult result) {
        // 触发条件检查
        List<String> triggers = new ArrayList<>();

        if (result.getToolCallCount() >= 5 && result.isAllSuccess()) {
            triggers.add("complex_task");
        }
        if (result.getRepeatPatternCount() >= 3) {
            triggers.add("repeat_pattern");
        }
        if (result.hasUserFeedback() && result.getUserFeedback().isPositive()) {
            triggers.add("user_feedback");
        }
        if (result.isExplicitSaveRequest()) {
            triggers.add("explicit_save");
        }

        if (triggers.isEmpty()) {
            return;
        }

        // 异步调用 LLM 生成 Skill 草案
        CompletableFuture.runAsync(() -> generateSkillDraft(session, result));
    }

    private void generateSkillDraft(AgentSession session, AgentCompletionResult result) {
        // 1. 构造 LLM 生成 Prompt
        String prompt = buildSkillDraftPrompt(result);

        // 2. 调用 LLM 生成
        LLMResponse llmResponse = aiAgentService.generate(prompt);

        // 3. 解析 LLM 返回的 JSON，创建 Skill 草案 (state=draft)
        SkillDraft draft = parseSkillDraft(llmResponse);
        skillMapper.insert(skill);

        // 4. 建立 Skill-工具关联
        for (ToolRef toolRef : draft.getTools()) {
            skillToolMapper.insert(skillId, toolId, sortOrder, ...);
        }

        // 5. 推送审批通知
        notificationService.pushApprovalNotice(
            "新的 Skill 草案待审批",
            "智能体自动发现了一个工作流模式，请确认是否发布",
            "/skill/approve/" + skill.getId()
        );
    }
}
```

### 5.3 Curator 后台守护

```java
@Component
public class SkillCurator {

    @Scheduled(cron = "0 0 3 * * ?") // 每天凌晨3点
    public void curatorRound() {
        List<McpSkill> skills = skillMapper.selectAllPublished();

        for (McpSkill skill : skills) {
            if (skill.getPinned() == 1) continue; // Pin 保护

            // 1. 闲置检测 -> stale
            if (isIdle(skill)) {
                backupSkill(skill);  // 变更前自动备份
                skill.setState("stale");
                skill.setStaleAt(new Date());
                skillMapper.updateById(skill);
                notificationService.pushAlert(...);
                continue;
            }

            // 2. 成功率检测 -> 优化提醒
            if (isLowSuccessRate(skill)) {
                notificationService.pushAlert(...);
            }
        }
    }

    private boolean isIdle(McpSkill skill) {
        return skill.getLastUsedAt() != null
            && Duration.between(skill.getLastUsedAt().toInstant(), Instant.now()).toDays() > 30;
    }

    private boolean isLowSuccessRate(McpSkill skill) {
        return skill.getSuccessRate() != null && skill.getSuccessRate() < 80.0;
    }
}
```

### 5.4 与已有模块的联动

```
Skill 自迭代 <-> 知识库召回测试:
  召回测试发现"这个QA不准" -> 标记问题类型
    -> Agent 自动调优切片/关键词 -> 复测 -> 效果提升
    -> 生成调优记录 Skill (沉淀为经验)

Skill 自迭代 <-> 可视化效果评测:
  效果评测评分 < 60 分 -> 标记 Skill 质量低
    -> Curator 通知管理员
    -> 管理员更新 Prompt/规则 -> 复测 -> 评分提升

Skill 自迭代 <-> 企业联接器:
  老旧系统对接成功后 -> 记录对接模式
    -> Agent 分析模式 -> 生成"老旧系统对接模板 Skill"
    -> 下次对接类似系统可复用
```

---

## 六、可观测性与质量度量

### 6.1 可观测性三层指标

```
Layer 1: 工具级指标 (Tool Level)
  mcp_tool_stats (你已设计)
  +-- 调用次数 / 成功次数 / 成功率
  +-- 平均耗时 P50/P95/P99
  +-- 调用者分布 (按Agent/User/Tenant)
  +-- ⚠️ 异常告警: 成功率<80% 或 耗时>5s

Layer 2: Skill 级指标 (Skill Level)
  mcp_skill 内置字段 + mcp_skill_eval
  +-- 使用频次 / 跨Agent复用率
  +-- 综合质量评分 (准确度/完整度/相关度/效率)
  +-- 工具内占比 (哪些工具最常用)
  +-- 组合模式分析

Layer 3: Agent 级指标 (Agent Level)
  agent_performance_stats (新增汇总表)
  +-- 响应时间 P50/P95/P99
  +-- Token 消耗 (按用户/Agent/租户分摊)
  +-- 问答准确率 (用户点赞率)
  +-- 知识库召回率 / 幻觉检测率
```

### 6.2 Dashboard 设计 (Grafana)

```
📊 LiteKnow 总览看板
+----------------------------------------------------+
|  [24h QPS]  [当前Token消耗]  [工具成功率]  [活跃Agent数]     |
|    1,234       45.6K           97.2%          12             |
+----------------------------------------------------+

  📈 工具调用趋势 (近7天)
  +-------------------------------------------+
  |  ████████████████████████ kb_search  1,284 |
  |  ██████████████         file_list    856   |
  |  ███████                 export_docx 234   |
  |  ███                     file_read   198   |
  +-------------------------------------------+

  ⚠️ 异常告警
  +-- export_docx 成功率 85.3% (低于阈值90%)
  +-- 「质检报告生成」Skill 已7天未使用

  🏆 Top 5 活跃 Skill
  +-- 知识库检索Skill    使用率 42%  复用Agent: 5
  +-- 文档处理Skill      使用率 28%  复用Agent: 3
```

---

## 七、三合一体质检验收闭环

### 7.1 设计理念

这是 LiteKnow 独有的差异化壁垒——**Hermes 没有知识库，但你有**。

```
+-------------------+     +-------------------+     +--------------+
|                   |     |                   |     |              |
|  ① 知识库召回测试  | --> |  ② Agent自迭代调优  | --> |  ③ 效果评测   |
|                   |     |                   |     |              |
|  . 单条/批量测试   |     |  . 自动调整切片     |     |  . 自动评分   |
|  . 问题标记归因    |     |  . 优化关键词权重   |     |  . 人工复核   |
|  . 质检报告        |     |  . 生成调优记录Skill|     |  . 对比调优前后|
|                   |     |                   |     |  . 验收报告    |
+---------+---------+     +---------+---------+     +------+-------+
          |                         |                       |
          +-------------------------+-----------------------+
                                   |
                                   v
                         ✅ 验收通过，交付使用
                         📝 沉淀为 Skill 进入自迭代池
```

### 7.2 闭环触发流程

```java
@Component
public class QualityInspectionOrchestrator {

    @Async
    public void onRecallTestCompleted(Long testId, RecallTestResult result) {
        if (result.getOverallAccuracy() >= 90.0) return; // 质量达标

        // 1. 收集问题列表
        List<RecallIssue> issues = result.getIssues();

        // 2. Agent 自动分析问题，生成调优方案
        AutoTuningPlan plan = aiAgentService.generateTuningPlan(issues);

        // 3. 执行调优
        recallTestService.applyTuningPlan(plan);

        // 4. 复测验证
        RecallTestResult retestResult = recallTestService.rerunTest(testId);

        // 5. 效果评测对比
        EvalResult evalResult = evalService.evaluateAfterTuning(testId, plan, retestResult);

        // 6. 调优效果显著 -> 沉淀为 Skill
        if (evalResult.getImprovement() > 15.0) {
            discoveryTrigger.createTuningSkill(plan, retestResult, evalResult);
        }

        // 7. 生成优化报告
        QualityReport report = new QualityReport();
        report.setBeforeScore(result.getOverallAccuracy());
        report.setAfterScore(retestResult.getOverallAccuracy());
        report.setImprovement(evalResult.getImprovement());
        report.setIssues(issues);
        report.setTuningActions(plan.getActions());
        qualityReportMapper.insert(report);
    }
}
```

---

## 八、Hermes 借鉴完整对照表

### 8.1 可直接借鉴的

| # | Hermes 能力 | LiteKnow 实现方式 | 工作量 | 状态 |
|---|------------|-----------------|--------|------|
| 1 | **Tool/Skill 分层** | `mcp_skill` + `mcp_skill_tool` + `mcp_agent_skill` | 2天 | 你已有设计 |
| 2 | **工具命名前缀** | `{category}__{tool_name}` | 1天 | 你已有设计 |
| 3 | **审批流三级别** | `mcp_approval` + WebSocket 推送 | 3天 | 你已有设计 |
| 4 | **用户级权限 RBAC** | `sys_role` -> `sys_role_permission` | 3天 | 你已有设计 |
| 5 | **工具推荐 (语义过滤)** | `ToolRecommender` | 2天 | 你已有设计 |
| 6 | **工具用量 Dashboard** | `mcp_tool_stats` + Prometheus + Grafana | 2天 | 你已有设计 |
| 7 | **多平台 Gateway** | 企微/飞书/微信三端 | - | 已有设计 |

### 8.2 需要适配性借鉴的

| # | Hermes 能力 | LiteKnow 适配方案 | 工作量 | 优先级 |
|---|------------|-----------------|--------|--------|
| 8 | **Skill 自我迭代** | Agent 自动发现 -> LLM 生成草案 -> 审批发布 | 5天 | **P0** |
| 9 | **Curator 生命周期管理** | 定时检查 -> 自动标记 stale/archive | 3天 | **P0** |
| 10 | **Delegation/子Agent** | 扇出/流水线两种执行 + depends_on 条件依赖 | 5天 | **P0** |
| 11 | **多轮记忆 (Memory)** | L1(Redis) + L2(MySQL+Milvus) + L3(ES) | 5天 | P1 |
| 12 | **Session 搜索** | ES 索引对话记忆表 | 2天 | P1 |
| 13 | **Cron 定时任务** | Quartz + Dify 工作流通知打通 | 3天 | P2 |
| 14 | **记忆 Prompt 注入** | `MemoryInjector.buildMemoryContext()` | 2天 | P1 |

### 8.3 不适用的

| Hermes 特性 | 不适用的原因 |
|------------|-------------|
| CLI 交互模式 (prompt_toolkit) | LiteKnow 是后端服务 |
| 实时代码文件编辑 (Read/Write/Patch) | LiteKnow 不是开发工具 |
| Tool use 作为唯一通信渠道 | LiteKnow 有 RAG + API 路径 |
| LLM 动态创建/注册新 Tool | 企业环境需要审批注册 |
| 会话级权限 (auto/prompt/deny) | 企业需要持久角色级权限 |
| FTS5 本地 SQLite 搜索 | 企业需要 ES 分布式搜索 |

---

## 九、实施路线图

### Phase 0（1周）：Skill 分组 + 基础数据层

```
第1-2天: 建表 (mcp_skill 含自迭代字段，mcp_skill_tool, mcp_agent_skill, mcp_skill_version)
第3天: 运行时注入 (SkillManager.listAgentTools() 输出分组工具列表)
第4-5天: 审批流 (mcp_approval 表 + McpToolEngine 审批拦截 + WebSocket)

交付: Agent 看到的工具列表从平铺变为分组列表，敏感操作需审批
```

### Phase 1（2周）：Agent 编排 + 自我迭代

```
第1-3天: Agent 编排 (agent_task_graph 表 + 三种模式执行器)
第4-7天: Skill 自动发现 (4种触发条件 + LLM 生成草案 + 审批通知)
第8-10天: Curator 后台 (闲置检测 + 成功率检测 + 自动备份 + 归档)

交付: Agent 可拆解复杂任务并行执行，Skill 自动发现和生命周期维护
```

### Phase 2（1周）：记忆系统 + Session 搜索

```
第1-2天: 短期/长期记忆 (agent_conversation_memory + agent_long_term_memory 表)
第3-4天: 向量索引 (Milvus 连接 + 语义召回 + 重要性分级注入)
第5天: Session 搜索 (ES 索引 + session_search 工具)

交付: Agent 可记忆用户偏好，跨会话引用前文，搜索历史对话
```

### Phase 3（1周）：三合一闭环 + 可观测性

```
第1-2天: 三合一闭环 (召回测试->Agent调优->效果评测)
第3-4天: 可观测性增强 (Prometheus exporter + Grafana Dashboard + 异常告警)
第5天: Cron 调度器 (Quartz + Dify 工作流触发)

交付: 完整的质检验收闭环 + 可观测运维体系
```

### 总工作量

| Phase | 时间 | 人天 | 核心交付 |
|-------|------|------|---------|
| Phase 0 | 1周 | 5天 | Skill 分组 + 审批流 |
| Phase 1 | 2周 | 10天 | Agent 编排 + 自我迭代 |
| Phase 2 | 1周 | 5天 | 记忆系统 + Session 搜索 |
| Phase 3 | 1周 | 5天 | 三合一闭环 + 可观测性 |
| **合计** | **5周** | **25人天** | |

---

## 十、附录：关键配置项

```yaml
# LiteKnow Skill 系统配置项
skill:
  auto_discovery:
    enabled: true
    triggers:
      complex_task_min_tools: 5    # 复杂任务工具数阈值
      repeat_pattern_min_count: 3  # 重复模式检测阈值
    draft:
      llm_model: "qwen2.5-7b"      # 生成草案的模型

  curator:
    enabled: true
    schedule: "0 0 3 * * ?"        # 每天凌晨3点
    idle_threshold_days: 30        # 闲置天数->stale
    stale_archive_days: 90         # stale天数->archive
    low_success_rate: 80.0         # 成功率低于此值->告警

  memory:
    short_term:
      provider: redis
      ttl_seconds: 3600            # 1小时
      max_turns_before_compress: 20
    long_term:
      provider: mysql
      vector_provider: milvus
      max_inject_count: 5
      high_importance_threshold: 8

  orchestration:
    max_concurrent_children: 3
    child_timeout_ms: 120000
    max_depth: 3
```
