# LiteKnow Prompt 工程化方案

> 目标：从「代码里硬编码 Prompt 字符串」演进到「DB 存储、多语言、可热加载」的工程化体系  
> 原则：改 prompt 不需要改代码、不需要重启服务、支持多语言客户

---

## 目录

1. [现状与目标](#1-现状与目标)
2. [总体架构](#2-总体架构)
3. [DB 存储层设计](#3-db-存储层设计)
4. [模板系统设计](#4-模板系统设计)
5. [国际化方案](#5-国际化方案)
6. [变量注入引擎](#6-变量注入引擎)
7. [管理与运维](#7-管理与运维)
8. [版本与生命周期](#8-版本与生命周期)
9. [测试与评估](#9-测试与评估)
10. [监控与观测](#10-监控与观测)
11. [实施路线图](#11-实施路线图)

---

## 1. 现状与目标

### 1.1 当前问题

```
┌─────────────────────────────────────────────────────────┐
│  Python 代码字符串（硬编码）                               │
│  generator.py:  RAG_PROMPT_TEMPLATE = """..."""          │
│  cot_decomposer.py: DECOMPOSE_PROMPT = """..."""         │
│  query_rewriter.py:  REWRITER_PROMPT = """..."""         │
│                                                         │
│  → 改 prompt = 改代码 = 部署 = 重启服务                   │
│  → 国外客户需要英文 prompt，只能复制一套新代码               │
│  → 不同租户需要不同话术，做不到                            │
└─────────────────────────────────────────────────────────┘
```

### 1.2 核心目标

| # | 目标 | 现状 | 目标状态 |
|---|------|------|---------|
| 1 | **改 prompt 不改代码** | prompt 散落在 Python 字符串 + DB 中 | 全部存储在 `sys_prompt_template` 表，通过 API 更新 |
| 2 | **多语言支持** | 只有中文，国外客户无法用 | 每个模板可配置多语言版本，运行时按 locale 加载 |
| 3 | **租户隔离/覆盖** | 所有租户共享同一套 prompt | 租户可覆盖特定模板，不影响其他租户 |
| 4 | **热加载** | 改完需重启 | 模板变更 30s 内自动生效 |
| 5 | **版本可追溯** | 无版本管理 | 每次修改自动生成版本快照到 DB，支持一键回滚 |
| 6 | **无代码调用** | 业务代码直接拼字符串 | 统一通过 `PromptRenderService` 调用 |

---

## 2. 总体架构

### 2.1 三面架构

```
┌─────────────────────────────────────────────────────────────────────┐
│                        管理面（Management）                           │
│                                                                     │
│  ┌────────────────┐  ┌──────────────┐  ┌────────────────────────┐  │
│  │ 模板管理 API     │  │ 多语言管理    │  │ 测试评估              │  │
│  │ POST /template  │  │ PUT /i18n    │  │ POST /eval/run        │  │
│  │ PUT /template   │  │ POST /i18n   │  │ GET  /eval/report     │  │
│  │ DELETE /template│  │ GET  /i18n   │  │                      │  │
│  └────────┬───────┘  └──────┬───────┘  └──────────┬─────────────┘  │
└───────────┼─────────────────┼─────────────────────┼────────────────┘
            │                 │                     │
┌───────────▼─────────────────▼─────────────────────▼────────────────┐
│                       存储面（Storage）                              │
│                                                                     │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │                       DB (主存储)                              │  │
│  │                                                              │  │
│  │  sys_prompt_template    ← 模板定义 + 多版本                     │  │
│  │  sys_prompt_i18n        ← 多语言内容                            │  │
│  │  sys_prompt_version     ← 版本快照                              │  │
│  │  sys_prompt_override    ← 租户覆盖                              │  │
│  │  sys_prompt_eval        ← 评估结果                              │  │
│  └──────────────────────────────────────────────────────────────┘  │
│                                                                     │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │   YAML 文件（开发态）←→  DB（运行态）                            │  │
│  │   开发在 YAML 中编辑 → 通过 CLI 同步到 DB                        │  │
│  │   紧急修正在 DB 直接改 → 可选同步回 YAML                         │  │
│  └──────────────────────────────────────────────────────────────┘  │
└───────────┬─────────────────┬─────────────────────┬────────────────┘
            │                 │                     │
┌───────────▼─────────────────▼─────────────────────▼────────────────┐
│                       运行时面（Runtime）                             │
│                                                                     │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────────┐  │
│  │ 模板加载器     │  │ 变量注入引擎   │  │ 多语言路由              │  │
│  │ DB 缓存       │  │ 校验+转义     │  │ locale → content      │  │
│  │ 30s 自动刷新   │  │ 片段引用解析  │  │ tenantId → override   │  │
│  └──────────────┘  └──────────────┘  └────────────────────────┘  │
│                                                                     │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │  对外接口：PromptRenderService(templateCode, locale, variables) │  │
│  │  返回：messages[{role, content}]                               │  │
│  └──────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────┘
```

### 2.2 设计原则

1. **DB 是主存储，YAML 是开发态副本**——运行时不依赖文件系统
2. **改 prompt 不改代码**——通过管理 API 更新，30s 自动生效
3. **多语言是一等公民**——每个模板必须声明支持的语言列表
4. **租户可覆盖**——租户级 override 在不修改原模板的前提下定制

### 2.3 分层调用关系

```java
// 业务代码中 —— 永不出现 prompt 字符串
@Autowired
private PromptRenderService promptRenderService;

// 唯一调用方式
String systemPrompt = promptRenderService.render(
    "pipe.rag-chat",        // templateName / code
    agentId,                // agentId（可为 null，用于 Agent 级覆盖）
    Map.of(
        "user_query", userQuery,
        "retrieval_context", context
    )
);

// 拼入消息列表后调用 LLM
List<ChatMessage> messages = List.of(
    new ChatMessage("system", systemPrompt),
    new ChatMessage("user", userQuery)
);
response = llmService.chat(messages);
```

---

## 3. DB 存储层设计

### 3.1 表结构总览

```sql
-- ============================================================
-- 1. 模板主表：sys_prompt_template（当前实现）
-- ============================================================
CREATE TABLE IF NOT EXISTS `sys_prompt_template` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT,
    `code`            VARCHAR(100) DEFAULT NULL COMMENT '模板编码，全局唯一，如 pipe.rag-chat',
    `name`            VARCHAR(200) NOT NULL COMMENT '模板名称',
    `display_name`    VARCHAR(200) DEFAULT NULL,
    `description`     TEXT,
    `category`        VARCHAR(50)  DEFAULT NULL COMMENT '分类：agent/pipeline/fragment/system',

    -- 单文本内容（非 messages_json）
    `content`         TEXT         NOT NULL COMMENT '模板内容（纯文本，含 {{var}} 占位符）',

    -- 变量声明（JSON）
    `variables`       TEXT         DEFAULT NULL COMMENT '变量定义 [{"name":"user_query","type":"string","required":true}]',

    `tags`            TEXT         DEFAULT NULL,
    `version`         INT          NOT NULL DEFAULT 1 COMMENT '版本号（Integer 自增）',
    `status`          VARCHAR(20)  NOT NULL DEFAULT 'published'
                      COMMENT 'draft/published/archived',
    `created_by`      BIGINT       DEFAULT NULL,
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Prompt 模板主表';

-- ============================================================
-- 2. 国际化内容表：sys_prompt_i18n（预留，渲染层暂未集成）
-- ============================================================
CREATE TABLE IF NOT EXISTS `sys_prompt_i18n` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT,
    `template_id`     BIGINT       NOT NULL COMMENT 'FK → sys_prompt_template.id',
    `locale`          VARCHAR(10)  NOT NULL COMMENT '语言代码: zh-CN / en-US',
    `content`         TEXT         NOT NULL COMMENT '该语言的内容',
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_template_locale` (`template_id`, `locale`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Prompt 国际化内容表（预留）';

-- ============================================================
-- 3. 版本历史表：sys_prompt_version
-- ============================================================
CREATE TABLE IF NOT EXISTS `sys_prompt_version` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT,
    `template_id`     BIGINT       NOT NULL COMMENT 'FK → sys_prompt_template.id',
    `version`         INT          NOT NULL COMMENT '版本号（Integer）',
    `content`         TEXT         NOT NULL COMMENT '该版本的 content 快照',
    `variables`       TEXT         DEFAULT NULL COMMENT '该版本的 variables 快照',
    `changelog`       VARCHAR(500) DEFAULT NULL COMMENT '变更说明',
    `created_by`      VARCHAR(100) DEFAULT NULL,
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_template_id` (`template_id`),
    KEY `idx_template_version` (`template_id`, `version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Prompt 版本历史表';

-- ============================================================
-- 4. Agent 覆盖表：sys_prompt_override
-- ============================================================
CREATE TABLE IF NOT EXISTS `sys_prompt_override` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT,
    `template_id`     BIGINT       NOT NULL COMMENT 'FK → sys_prompt_template.id',
    `agent_id`        BIGINT       NOT NULL COMMENT 'Agent ID（LiteKnow 以 Agent 为定制单元）',
    `content`         TEXT         NOT NULL COMMENT '覆盖内容（全量替换，非消息级合并）',
    `variables`       TEXT         DEFAULT NULL,
    `is_enabled`      TINYINT(1)   DEFAULT 1,
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_agent_template` (`agent_id`, `template_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Prompt Agent 覆盖表';

-- ============================================================
-- 5. 评估结果表：sys_prompt_eval
-- ============================================================
CREATE TABLE IF NOT EXISTS `sys_prompt_eval` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT,
    `template_id`     BIGINT       NOT NULL,
    `version`         INT          NOT NULL,
    `input_text`      TEXT         NOT NULL COMMENT '输入变量快照',
    `output_text`     TEXT         NOT NULL COMMENT '模型输出',
    `score`           DECIMAL(5,2) DEFAULT NULL,
    `feedback`        TEXT         DEFAULT NULL,
    `evaluated_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_template_version` (`template_id`, `version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Prompt 评估结果表';

-- ============================================================
-- 6. 片段引用表：sys_prompt_fragment
-- ============================================================
CREATE TABLE IF NOT EXISTS `sys_prompt_fragment` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT,
    `name`            VARCHAR(200) NOT NULL COMMENT '片段名称（模板中用 {frag:name} 引用）',
    `content`         TEXT         NOT NULL COMMENT '片段内容（可含 {{var}} 变量）',
    `category`        VARCHAR(50)  DEFAULT NULL,
    `tags`            TEXT         DEFAULT NULL,
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Prompt 可复用片段表（非递归单层注入）';

### 3.2 DB 存储在 content 中的 {{var}} 格式

```text
template.content:
你是{{agent_role}}，负责处理企业 HR 相关咨询。

## 核心能力
- 解答员工入离职、社保公积金、考勤休假等政策问题

## 行为准则
- 严格基于知识库内容回答，不编造政策

---

以下是相关知识库内容：

{{retrieval_context}}

请回答以下问题：
{{user_query}}
```

变量使用 `{{var}}` 双括号语法，与 LLM 输出中的 `{}` 无歧义冲突。片段引用使用 `{frag:name}` 语法（单括号，非递归单层注入）。

### 3.3 DB vs YAML 的关系

```
YAML 文件（开发态）            DB（运行态）
────────────────────────      ────────────────────────
prompt/*.yaml                 sys_prompt_template 表
  开发者本地编辑                  运行时唯一事实源
  方便本地预览                    API 直接更新
  不参与运行时                    30s 自动生效
                                  版本历史全部在 DB 中
                                  (sys_prompt_version 表)

同步方向：
  YAML → DB  ：部署时通过 CLI 命令同步（可选，不强制）
  DB → YAML  ：导出当前模板内容供本地参考

版本归属：
  所有历史版本统一存储在 sys_prompt_version 表，
  YAML 仅作为开发阶段的本地编辑格式，不承担版本管理职责。

同步命令：
  # YAML → DB（可选）
  python manage.py prompt:sync --dir prompt/

  # DB → YAML（导出本地副本）
  python manage.py prompt:dump --code hr-assistant --output prompt/agents/hr-assistant.yaml
```

---

## 4. 模板系统设计

### 4.1 模板类型

| 类型 | 编码前缀 | 说明 | 示例 |
|------|---------|------|------|
| agent | `agent.` | 智能体角色定义 | `agent.hr-assistant` |
| pipeline | `pipe.` | 完整流程 prompt 组合 | `pipe.rag-chat` |
| fragment | `frag.` | 可复用片段 | `frag.source-citation` |
| system | `sys.` | 系统内部模块 prompt | `sys.intent-classifier` |

### 4.2 content 格式（当前实现）

当前系统以 DB 为唯一事实源，模板内容为单文本格式：

```text
模板名称: {{agent_name}}
模板编码: agent.hr-assistant
内容:
你是{{agent_role}}，负责处理企业 HR 相关咨询。

## 核心能力
- 解答员工入离职、社保公积金、考勤休假等政策问题

## 行为准则
- 严格基于知识库内容回答，不编造政策

---

以下是相关知识库内容：

{{retrieval_context}}

请回答以下问题：
{{user_query}}
```

变量使用 `{{var}}`，片段引用使用 `{frag:name}`。模板本身不声明 locale、不声明变量元信息（变量定义在 `sys_prompt_template.variables` 中作为 JSON 存储）。

### 4.3 片段引用（Fragment）

片段存储在 `sys_prompt_fragment` 表，每个片段有 `name` 和 `content`（单文本，不含多语言）。

模板内容中用 `{frag:name}` 引用片段：

```text
你是 HR 助手。

## 通用要求
{frag:source-citation}

用户问题：{{user_query}}
```

**解析规则**（非递归单层）：
- `PromptRenderService.render()` 在变量替换前扫描 `{frag:xxx}` 模式
- 从 `PromptTemplateCache.fragmentCache` 按 name 获取片段内容
- 片段内容中可包含 `{{var}}`，由后续变量替换步骤统一处理
- 片段不支持嵌套引用其他片段（`{frag:yyy}` 在片段内容中会被原样保留）
- 片段不存在时保留 `{frag:xxx}` 原样 + 日志警告

### 4.4 模板覆盖（Agent 级）

当某个 Agent 需要独立定制 prompt 时，通过 `sys_prompt_override` 表存储 Agent 级覆盖内容：

```sql
-- sys_prompt_override 表中 agent_id=42 的覆盖记录
template_id = 1001      -- 引用 sys_prompt_template.id
agent_id    = 42        -- 引用的 Agent
content     = "你是{{agent_role}}，专门处理研发部门的 HR 咨询...（完整 prompt，非 diff）"
is_enabled  = 1
```

**规则**：
- 覆盖是**全量 content 替换**，不做消息级合并
- 覆盖内容中同样支持 `{{var}}` 变量替换和 `{frag:xxx}` 片段注入
- 原始模板的 `variables` 元信息依然有效
- 合并优先级：**Agent 覆盖 > 原始模板内容**（只有两级，无多租户链）

---

## 5. 国际化方案（已延迟）

### 状态说明

多语言支持已从核心实现中**延迟**，当前版本以中文为主，原因：

1. **客户场景**：LiteKnow 当前面向中文企业客户，无明确多语言需求
2. **基础设施已就位**：`sys_prompt_i18n` 表和 `SysPromptI18n` 实体已创建，渲染层暂未集成
3. **实施时机**：待海外客户场景明确后，按「内嵌 content Map<locale, string>」方案实施

### 当前约束

- `PromptRenderService.render()` 不接受 `locale` 参数
- `SysPromptTemplate.content` 为单文本 `TEXT`，不含多语言内容
- `sys_prompt_i18n` 表可用但渲染层未查询
- Python `prompt_service.render_prompt()` 不传递 `locale`

### 未来方案（待实施）

```
sys_prompt_template.content
  └─ 改为 content_json（JSON），格式为 {"zh-CN": "...", "en-US": "..."}
     PromptRenderService 新增 render(templateCode, locale, agentId, variables) 重载
     locale 降级链：fr-FR → fr → 模板默认语言（zh-CN）
```

`sys_prompt_fragment.content` 同理改为多语言结构。

---

## 6. 变量注入引擎

### 6.1 PromptRenderService 设计（当前实现）

```java
@Component
public class PromptRenderService {

    private static final Pattern VAR_PATTERN = Pattern.compile("\\{\\{\\s*(\\w+)\\s*}}");
    private static final Pattern FRAG_PATTERN = Pattern.compile("\\{frag:(\\w+)}");

    private final PromptTemplateCache cache;

    /**
     * 渲染 prompt
     *
     * @param templateName 模板名称或 code，如 "pipe.rag-chat"
     * @param agentId      Agent ID（用于 override，可为 null）
     * @param variables    变量值 Map<String, String>
     * @return 渲染后的文本（扁平 String）
     */
    public String render(String templateName, Long agentId, Map<String, String> variables) {
        // 1. 加载模板（从缓存）
        SysPromptTemplate template = cache.getTemplate(templateName);
        if (template == null) return "";

        String content = template.getContent();

        // 2. Agent 级覆盖（全量替换）
        if (agentId != null) {
            String overrideContent = resolveOverride(template.getId(), agentId);
            if (overrideContent != null) content = overrideContent;
        }

        // 3. 片段注入 {frag:xxx}（非递归）
        content = resolveFragments(content);

        // 4. 变量替换 {{var}} → value
        if (variables != null && !variables.isEmpty()) {
            content = replaceVariables(content, variables);
        }

        return content;
    }
}
```

### 6.2 变量替换规则

- 缺失的 `{{var}}` 保留原样，不做报错——LLM 场景容错比报错重要
- 片段引用 `{frag:xxx}` 不存在时同样保留原样 + debug 日志
- {{var}} 正则：`\{\{\s*(\w+)\s*}}`，支持 `{{var}}` 和 `{{ var }}`

### 6.3 与现有推理引擎的适配

```python
# ai/app/services/prompt_service.py
def render_prompt(template_code: str, variables: dict) -> str:
    """调用 Java PromptRenderService.render()"""
    resp = requests.post(
        f"{BACKEND_URL}/api/prompt-templates/render/{template_code}",
        json={"variables": variables}
    )
    return resp.json()["data"]["content"]

# 调用方式 —— 不再有 prompt 字符串
system_prompt = render_prompt(
    template_code="pipe.rag-chat",
    variables={
        "user_query": query,
        "retrieval_context": context,
    }
)
messages = [{"role": "system", "content": system_prompt},
            {"role": "user", "content": query}]
response = engine.generate(messages=messages)
```

---

## 7. 管理与运维

### 7.1 管理 API

| 方法 | 路径 | 说明 | 状态 |
|------|------|------|------|
| `GET` | `/api/prompt-templates` | 模板列表 | ✅ 已实现 |
| `GET` | `/api/prompt-templates/{id}` | 模板详情 | ✅ 已实现 |
| `POST` | `/api/prompt-templates` | 创建模板 | ✅ 已实现 |
| `PUT` | `/api/prompt-templates/{id}` | 更新模板（自动生成版本快照） | ✅ 已实现 |
| `DELETE` | `/api/prompt-templates/{id}` | 删除模板 | ✅ 已实现 |
| `POST` | `/api/prompt-templates/{id}/publish` | 发布模板 | ✅ 已实现 |
| `POST` | `/api/prompt-templates/{code}/render` | 测试渲染（预览变量注入结果） | ✅ 已实现 |
| `PUT` | `/api/prompt-templates/{id}/i18n` | 更新某语言内容 | ✅ 已实现（API 就绪，渲染层未集成） |
| `GET` | `/api/prompt-templates/{id}/versions` | 版本历史 | ✅ 已实现 |
| `POST` | `/api/prompt-templates/{id}/rollback` | 回滚到指定版本 | ✅ 已实现 |
| `PUT` | `/api/prompt-templates/{code}/override` | 设置 Agent 覆盖 | ✅ 已实现 |
| `POST` | `/api/prompt-templates/fragments` | 片段 CRUD | ✅ 已实现 |
| `POST` | `/api/prompt-templates/cache/reload` | 刷新缓存 | ✅ 已实现 |
| `POST` | `/api/prompt-templates/{code}/diff?v1=X&v2=Y` | 版本 diff | ⏳ 已延迟 |
| `POST` | `/api/prompt-templates/{code}/i18n/translate` | 机器翻译补充语言 | ⏳ 已延迟 |
| `POST` | `/api/prompt-templates/sync` | 从 YAML 同步到 DB | ⏳ 已延迟 |
| `GET` | `/api/prompt-templates/export?code=xxx` | 从 DB 导出 YAML | ⏳ 已延迟 |
| `POST` | `/api/prompt-templates/eval/run` | 运行评估 | ⏳ 已延迟 |
| `GET` | `/api/prompt-templates/eval/report` | 查看评估报告 | ⏳ 已延迟 |

### 7.2 更新模板的工作流

```
场景：管理员在后台修改 agent.hr-assistant 的英文内容

PUT /api/v1/prompt/template/agent.hr-assistant/i18n
{
  "locale": "en-US",
  "messages": [
    {
      "role": "system",
      "content": "You are an updated HR assistant..."
    }
  ],
  "changelog": "完善英文版的引导话术"
}

后端自动：
  1. 校验 JSON Schema
  2. 更新 sys_prompt_template.messages_json 中的 en-US 内容
  3. 创建版本快照到 sys_prompt_version（version 自动 bump patch）
  4. 清除模板缓存
  5. 返回新版版本号

→ 30 秒内新内容生效，无需部署、无需重启
```

### 7.3 热加载机制

```java
@Component
public class PromptTemplateCache {

    private final Map<String, PromptTemplate> cache = new ConcurrentHashMap<>();
    private volatile long lastRefreshTime = 0;

    @PostConstruct
    public void init() {
        loadAll();  // 启动时全量加载
        scheduleRefresh();  // 定时刷新
    }

    /**
     * 30 秒轮询 DB，检测 updated_at 变更
     */
    @Scheduled(fixedRate = 30_000)
    public void refresh() {
        List<Long> changedIds = templateMapper.selectUpdatedSince(lastRefreshTime);
        if (!changedIds.isEmpty()) {
            for (Long id : changedIds) {
                PromptTemplate t = templateMapper.selectById(id);
                cache.put(t.getCode(), t);
            }
            lastRefreshTime = System.currentTimeMillis();
            log.info("Prompt 模板缓存刷新: {} 个变更", changedIds.size());
        }
    }

    public PromptTemplate get(String code) {
        PromptTemplate t = cache.get(code);
        if (t == null) {
            // 兜底：从 DB 直接加载（防止缓存未命中）
            t = templateMapper.selectByCode(code);
            if (t != null) cache.put(code, t);
        }
        return t;
    }
}
```

### 7.4 版本 Diff 示例

```
PUT /api/v1/prompt/template/agent.hr-assistant/diff?v1=2.0.0&v2=2.1.0&locale=zh-CN

返回:
{
  "old_version": "2.0.0",
  "new_version": "2.1.0",
  "locale": "zh-CN",
  "changes": [
    {
      "type": "modified",
      "role": "system",
      "old": "敏感信息需验证身份后才可回答",
      "new": "敏感信息（工资、绩效、合同）需验证身份后才可回答",
      "diff": "+ (工资、绩效、合同)"
    },
    {
      "type": "added",
      "role": "user",
      "old": null,
      "new": "如果用户要求，请使用 polite 语气"
    }
  ]
}
```

---

## 8. 版本与生命周期

### 8.1 版本策略

```
版本号: Integer 自增（1, 2, 3, ...）

更新触发:
  PUT /template API → 自动 version + 1 + 创建快照
  POST /rollback    → 恢复快照内容，version 设为目标版本号
```

**为什么不使用 semver**：
- Prompt 模板没有 major/minor/patch 的语义需求——模板修改只有「改了什么内容」没有「破坏性变更」
- Integer 自增在 DB 中更简单（INT 列 vs VARCHAR），排序、比较、查询都更高效
- 如果需要标记重要版本，用 `changelog` 字段描述变更内容

### 8.2 发布流程

```
PUT /template → 写入 DB → 创建版本快照（content 快照）→ 清除缓存
                                                      ↓
                                              下次请求命中新内容
```

当前无自动评估流水线。评估功能（eval）通过独立的 `POST /eval` 端点手动触发。

### 8.3 回滚操作

```java
@Transactional
public SysPromptTemplate rollback(Long templateId, int targetVersion) {
    SysPromptTemplate template = templateMapper.selectById(templateId);

    SysPromptVersion version = versionMapper.selectOne(
        wrapper.eq("template_id", templateId)
               .eq("version", targetVersion));

    template.setContent(version.getContent());    // 恢复 content 快照
    template.setVariables(version.getVariables());// 恢复 variables 快照
    template.setVersion(targetVersion);           // 设置为目标版本号
    template.setUpdatedAt(LocalDateTime.now());
    templateMapper.updateById(template);

    cache.invalidateTemplate(template.getName());
    return template;
}
```

---

## 9. 测试与评估

### 9.1 测试金字塔

```
           ┌──────────┐
           │ 在线评估   │  人工标注 + LLM-as-Judge
           │ (真人打分) │  ⭐ 最终质量标准
           └────┬─────┘
           ┌────▼─────┐
           │ 自动化评估  │  pytest + 评估数据集
           │           │  召回率、准确率、拒绝率
           └────┬─────┘
           ┌────▼─────┐
           │ 单元测试   │  schema 校验、变量注入测试
           │          │  异常场景、边界条件
           └────┬─────┘
           ┌────▼─────┐
           │ 静态检查   │  yamllint + schema 校验
           │ CI 门禁   │  自动化校验
           └──────────┘
```

### 9.2 评估数据集

```yaml
# tests/prompt-eval/datasets/hr-assistant.yaml
code: test.hr-assistant
template: agent.hr-assistant
locales:
  - zh-CN
  - en-US

cases:
  - id: HR-001-zh
    locale: zh-CN
    description: "离职流程 — 正常回答"
    variables:
      user_query: "离职流程是什么？"
      retrieval_context: "正式员工需提前30天提交离职申请..."
    expectations:
      contains: ["30天", "提交申请"]
      not_contains: ["不确定"]
      min_score: 4.0

  - id: HR-001-en
    locale: en-US
    description: "Resignation process - normal response"
    variables:
      user_query: "What is the resignation process?"
      retrieval_context: "Regular employees must submit resignation 30 days in advance..."
    expectations:
      contains: ["30 days", "submit"]
      min_score: 4.0
```

### 9.3 LLM-as-Judge 评分

```python
# 评估运行器（概念设计）
class PromptEvaluator:
    def evaluate(self, dataset_path: str, llm=None):
        dataset = load_yaml(dataset_path)

        for case in dataset.cases:
            # 通过 Java API 渲染 prompt
            messages = prompt_service.render(
                template_code=dataset.template,
                locale=case.locale,
                tenant_id=None,
                variables=case.variables,
            )

            # 调用 LLM
            output = (llm or default_llm).generate(messages)

            # 文本检查
            passed = True
            for keyword in case.expectations.get("contains", []):
                if keyword not in output:
                    passed = False
            for keyword in case.expectations.get("not_contains", []):
                if keyword in output:
                    passed = False

            # LLM-as-Judge 评分
            score = self.judge_score(messages, output, case)

            # 记录到 DB
            self.save_result(dataset.template, case, output, passed, score)
```

### 9.4 自动化评估

```bash
# 命令行执行评估（独立于 Git/CI，直接基于 DB）
python tests/prompt-eval/run_eval.py \
  --template agent.hr-assistant \
  --locales zh-CN,en-US \
  --min-score 3.5
```

---

## 10. 监控与观测

### 10.1 埋点字段

```json
{
  "prompt": {
    "code": "agent.hr-assistant",
    "version": "2.1.0",
    "locale": "zh-CN",
    "tenant_id": 1001,
    "has_override": true,
    "has_fragment": true
  },
  "variables": {
    "has_context": true,
    "context_length": 1523,
    "history_rounds": 3
  },
  "metrics": {
    "prompt_tokens": 486,
    "completion_tokens": 128,
    "total_tokens": 614,
    "latency_ms": 2340
  },
  "user_feedback": {
    "thumbs_up": true
  }
}
```

### 10.2 核心看板

| 看板 | 指标 | 告警阈值 |
|------|------|---------|
| 模板健康度 | 各模板调用量、错误率 | 错误率 > 5% |
| Token 消耗 | 各模板 token 分布 | 日均 > 2x 基线 |
| 多语言占比 | 各 locale 调用比例 | 新增语言无调用时告警 |
| 回答质量 | 用户点赞/点踩比 | 点踩率 > 10% |
| 延迟 | p50 / p95 / p99 | p95 > 10s |
| 覆盖命中率 | 租户 override 使用率 | 新增租户无 override |

---

## 11. 实施路线图

### ✅ Phase 0 — 现状评估（已完成）
- 已梳理所有硬编码 prompt 位置（Python 代码 5 处 + DB 21 条）
- 已整理模板清单，标注是否涉及多语言需求
- 已评估每个模板的变量依赖

### ✅ Phase 1 — 基础设施（已完成）
- 6 张表全部建表：`sys_prompt_template` + `sys_prompt_i18n` + `sys_prompt_version` + `sys_prompt_override` + `sys_prompt_fragment` + `sys_prompt_eval`
- V037 迁移（创建）+ V041 迁移（扩展 code 列 + 导入种子数据）
- `PromptRenderService`：变量替换（`{{var}}`）、Agent 级覆盖、`{frag:xxx}` 片段注入
- `PromptTemplateCache`：Caffeine + 30s 轮询热加载
- `PromptTemplateController`：CRUD + 版本 + 发布 + 回滚 + 片段管理

### ✅ Phase 2 — 模板迁移（已完成）
- 21 条 `ai_agent_template` 已迁移到 `sys_prompt_template`（code = `agent.sys.{id}`）
- 4 个内部 prompt 已迁移：`pipe.rag-chat`、`pipe.rag-chat.no-context`、`agent.task-decomposer`、`agent.query-expander`
- 已有 agent 创建专属模板并设置 `prompt_template_code`
- Python 侧 5 处硬编码 prompt 全部迁移完成

### ⏳ Phase 3 — 多语言支持（已延迟）
- `sys_prompt_i18n` 表和 CRUD API 已就位
- 渲染层 locale 集成、语言降级、翻译工作流待实施
- 当前版本中文优先

### ⏳ Phase 4 — Agent 覆盖（基础版已完成）
- `sys_prompt_override` 表基于 `agent_id` 的全量 content 覆盖
- 管理端覆盖界面待完善

### ⏳ Phase 5 — 评估体系（已延迟）
- `sys_prompt_eval` 表已建，API 端点待完善
- 评估数据集、LLM-as-Judge、diff 可视化待实施

---

## 附录：迁移示例

### 改造前（当前代码）

```python
# generator.py — 硬编码
RAG_PROMPT_TEMPLATE = """你是一个专业的知识库问答助手。请根据以下检索到的上下文内容...
上下文内容：{context}
用户问题：{query}
请回答："""

messages = [
    {"role": "system", "content": RAG_PROMPT_TEMPLATE.format(
        context=context, query=query)}
]
```

### 改造后

```python
# generator.py — 通过 PromptRenderService
messages = prompt_service.render(
    template_code="pipe.rag-chat",
    locale="zh-CN",
    tenant_id=user.tenant_id,
    variables={
        "context": context,
        "query": query,
    }
)
# 没有 prompt 字符串，没有 .format()
```

> 文档版本：v2.0 · 最后更新：2026-06-13
