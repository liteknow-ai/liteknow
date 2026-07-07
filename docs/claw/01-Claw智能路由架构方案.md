# Claw 智能路由架构方案

> 面向企业级 AI 工作台的「零选择」体验 —— 用户只需输入问题，系统自动路由到正确的专家或专家团队。

**关联外部文档**：`12-专家体系整合设计方案.md`、`10-Agent意图识别与技术方案.md`、`09-Agent编排方案.md`、`08-自动化工作流方案.md`、`09-自动化调度与执行模型分析.md`、`07-企业级历史会话保存与恢复方案.md`

---

## 目录

1. [问题分析](#一问题分析)
2. [设计目标](#二设计目标)
3. [架构总览](#三架构总览)
4. [用户体验设计](#四用户体验设计)
5. [路由调度引擎](#五路由调度引擎)
6. [API 设计](#六api-设计)
7. [前端变更](#七前端变更)
8. [后端变更](#八后端变更)
9. [数据模型](#九数据模型)
10. [迁移路径](#十迁移路径)
11. [附录：关键流程](#十一附录关键流程)
12. [关键设计决策](#十二关键设计决策)

---

## 一、问题分析

### 1.1 当前架构

```
Admin 管理端:         创建岗位 → 创建员工 → 编排专家团队
                         ↓
Claw 用户端:      AgentSelector 下拉框 → 选一个 Agent → 单聊
```

### 1.2 核心矛盾

| 视角 | 设计 | 问题 |
|------|------|------|
| 管理端（Admin） | 专家、专家团是配置单元，管理员精心编排 | 正确，这是管控视角 |
| 用户端（Claw） | 让用户在侧边栏选一个 Agent 再聊天 | **错误**：用户不应关心"我的问题该交给谁" |
| 专家团（AiTeam） | 编排好的多角色协作流程 | **浪费**：管理员排好了团队，用户完全用不上 |

### 1.3 三个具体问题

1. **认知负担**：用户必须先理解每个 Agent 的定位，才能做出正确选择
2. **选错代价**：选错了 Agent，对话从头再来
3. **团队不可达**：Admin 编排的专家团队（串行/并行/DAG 协作）在 Claw 中完全不可见，团队执行入口只在 Admin 后台

### 1.4 用户心智模型

```
用户想的是:       "帮我分析一下 Q2 的市场竞争格局"
系统应该做的是:   理解意图 → 路由到正确的专家/团队 → 返回结果
用户不该做的是:   "这个事儿应该选'竞品分析师'还是'报告撰写师'?"
```

---

## 二、设计目标

### 2.1 核心原则

| 原则 | 说明 |
|------|------|
| **零选择** | 终端用户不需要做任何路由决策，输入即服务 |
| **渐进式介入** | 高级用户仍可"指定专家"，但不是必选 |
| **管理员价值闭环** | Admin 配的专家团在 Claw 中被自动使用 |
| **优雅降级** | 意图不明时走默认 Agent，不出错 |
| **主动告知** | 路由到专家时，Agent 必须在对话中告知用户"我将派出 XXX 专家为你服务" |
| **有人格** | 默认 Agent 有独立的 soul（人格）和 profile（身份设定），不是冷冰冰的系统调度器 |
| **可观测** | 管理员能追踪路由决策，优化配置 |

### 2.2 体验目标

```
用户输入 → 默认 Agent 识别领域 → 主动告知"派出专家" → 专家上岗 → 回答
                                      ↑ 核心体验：用户感知到"转交"，而不是"被切换"

Before:  用户 → 选 Agent → 输入问题 → 单 Agent 回答
After:   用户 → 输入问题 → Agent 主动告知派出专家 → 专家回答
          高级用户 → 可选指定专家 → 跳过路由
```

---

## 三、架构总览

### 3.1 分层架构

```
┌─────────────────────────────────────────────────────────────┐
│                        Claw 前端                             │
│  ┌────────────────────────────────────────────────────┐     │
│  │  ChatPage (输入框 + @xxx 当前专家指示器)           │     │
│  └──────┬─────────────────────────────────────────────┘     │
│         │                                                    │
└─────────┼────────────────────────────────────────────────────┘
          │ POST /ai/dispatch/chat
          ▼
┌─────────────────────────────────────────────────────────────┐
│                     API Gateway                              │
├─────────────────────────────────────────────────────────────┤
│                    Route Dispatcher (新增)                    │
│  ┌─────────────┐  ┌──────────┐  ┌───────────────────────┐   │
│  │ Intent      │→ │ Team     │→ │ DispatchService      │   │
│  │ Classifier  │  │ Matcher  │  │ (路由决策 + 执行)     │   │
│  └─────────────┘  └──────────┘  └───────┬───────────────┘   │
│                                         │                    │
│         ┌───────────────────────────────┼───────────────┐    │
│         ▼                               ▼               │    │
│  ┌──────────────┐              ┌──────────────┐        │    │
│  │ Agent Call   │              │ Team Executor│        │    │
│  │ (单专家)     │              │ (专家团)     │        │    │
│  └──────────────┘              └──────────────┘        │    │
│         ▲                               ▲               │    │
│         └───────────────────────────────┘               │    │
│                   统一 SSE 流输出                        │    │
└─────────────────────────────────────────────────────────────┘
```

### 3.2 路由决策流程

```
用户输入
  │
  ├→ 检查是否有 X-Agent-Id（用户指定了专家）
  │     ├→ 有 → 直接调用 /ai/agent/{id}/call/stream（跳过路由）
  │     └→ 无 → 进入路由决策
  │
  ├→ IntentClassifier 三阶段意图识别
  │     ├→ Phase 1: 关键词（高置信度 ≥0.7）
  │     ├→ Phase 2: 向量（中置信度 ≥阈值）
  │     └→ Phase 3: LLM 兜底
  │
  ├→ DispatchService 路由决策
  │     ├→ 意图命中专家团 → 生成 handoff 消息 → 创建/复用 Session → TemplateExecutor 执行
  │     ├→ 意图命中单专家  → 生成 handoff 消息 → 调用该专家
  │     └→ 意图未命中      → 调用默认 Agent（可配置）
  │
  └→ 统一 SSE 流返回前端
       ├→ dispatch_meta 事件（告知前端路由结果）
       ├→ handoff 系统消息（默认 Agent 的"派出专家"告知，展示在对话中）
       ├→ 标准 message 事件（专家的回答流）
       └→ done 事件
```

### 3.3 四种路由模式

| 模式 | 触发条件 | 行为 | 适用 |
|------|----------|------|------|
| **自动路由** | 用户无指定，默认模式 | Intent → Dispatch | 绝大多数用户 |
| **@提及** | 输入 `@专家名` 或 `@团队名` | 实时弹选，指定目标后跳过意图识别 | 习惯在输入框操作的任何人 |
| **指定专家** | 用户在 Chat 窗口点击 `@xxx` 或换一个 | 跳过路由，直接调该专家 | 高级用户、明确场景 |
| **强制团队** | 管理员/API 指定团队 ID | 直接执行指定团队 | 批量任务、定时任务 |

> **@提及 与指示器的关系**：`@` 是在输入框中行内指定，`@xxx` 指示器是输入框上方的当前状态展示。两者都是持久切换，效果等价。`@` 适合边输入边指定，指示器方便随时查看当前"谁在岗"。

---

## 四、用户体验设计

### 4.1 默认态：无选择器，直接输入

```
┌─────────────────────────────────────────────────────────────┐
│  [Logo]  LiteClaw                                    [设置] │
│                                                             │
│  ┌─────────────────────────────────────────────────────┐   │
│  │                                                     │   │
│  │            你好！我是 LiteClaw AI 助手               │   │
│  │                                                     │   │
│  │    我可以帮你处理：文档分析、数据查询、报告生成...   │   │
│  │                                                     │   │
│  │    [分析这份 Q2 财报] [查询上月销售数据]            │   │
│  │    [写一份市场分析报告] [解读这个 PDF]              │   │
│  │                                                     │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  输入你的问题，AI 会自动匹配合适的专家来处理...    │   │
│  │  [═══════════════════════════════════════════] 🎤   │   │
│  └─────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
```

**关键变化**：
- **删除了** 侧边栏顶部的 AgentSelector 下拉框
- 欢迎页展示的是平台能力（而非某个 Agent 的能力）
- 输入框提示语从"发送消息"变为"输入问题，AI 自动匹配合适专家"

### 4.2 @提及专家/团队（行内指定）

用户可以在输入框中用 `@` 直接指定专家或专家团队，跳过自动路由：

```
用户正在输入：
┌──────────────────────────────────────────────────────────────┐
│  @高级竞品分析师  分析一下 Q2 的市场竞争格                  │
│  ├──────────┐                                               │
│  │ 🔍 高级  │                                               │
│  │          │                                               │
│  │ 🤖 高级竞品分析师   ← 选中                              │
│  │ 🤖 高级数据工程师                                         │
│  │          │                                               │
│  │       按 @ 弹出专家列表                                   │
│  └──────────┘                                               │
└──────────────────────────────────────────────────────────────┘
```

**交互设计**：
- 输入 `@` 时弹出浮层，展示专家和团队的搜索列表
- 支持拼音/中文模糊搜索（如输入 `@fenxi` → 匹配"分析师"相关专家）
- 选中后 `@` 标记作为一个整体 Chip 显示（不可部分删除，按退格整体删除）
- 支持同时 `@` 多个专家（如 *"@采集员 帮我收集数据，然后 @分析师 做分析"*）—— 未来规划（Phase 2+），当前 Phase 1 仅取第一个命中目标
- `@` 标记为**持久切换**：一旦 `@` 指定了专家，后续所有轮次都由该专家负责，除非用户再次 `@` 切换到其他人

**@提及列表排序**：

| 位置 | 内容 |
|------|------|
| 1-3 | 最近使用过的 3 个专家/团队 |
| 4+ | 按名称匹配度排序的所有启用的专家和团队 |
| 末尾 | "自动路由（取消指定）" |

> **设计说明**：`@提及` 和 DispatchBar 切换都是持久切换，效果等价。`@` 的优势是不需要离开输入框，直接在行内完成指定，更流畅。DispatchBar 的优势是可视化展示当前路由状态，适合查看当前"谁在岗"。

### 4.3 路由反馈：Handoff 告知 + 专家接力

默认 Agent 识别到需要转交专家时，**在对话中输出一条系统消息**再派出专家：

```
用户:
┌─────────────────────────────────────────┐
│  分析一下 Q2 的市场竞争格局             │
└─────────────────────────────────────────┘

系统:
┌─────────────────────────────────────────┐
│  🤖 LiteClaw 助手                       │
│                                         │
│  我已将你的问题识别为「市场分析」领域，   │
│  将派出「高级竞品分析师」专家为你服务。   │
│  [换一个专家]                           │
└─────────────────────────────────────────┘

专家:
┌─────────────────────────────────────────┐
│  🔬 高级竞品分析师                      │
│                                         │
│  根据 Q2 财报数据，市场竞争格局呈现...   │
│  ...                                    │
└─────────────────────────────────────────┘
```

**关键设计**：
- handoff 消息的 role 为 `system`（区别于专家的 `assistant` 消息），前端用不同样式渲染
- handoff 消息中的"换一个专家"是一个行内按钮，点击弹出 DispatchSelector
- handoff 消息保留在对话历史中，用户翻看上下文时能理解"为什么是这个专家在回答"
- 如果用户已指定专家（force mode），不输出 handoff 消息

如果路由到**专家团**：

```
系统:
┌─────────────────────────────────────────┐
│  🤖 LiteClaw 助手                       │
│                                         │
│  我已将你的问题识别为「市场分析」领域，   │
│  将派出「市场竞品分析」专家团为你服务。   │
│                                         │
│  📋 协作阵容（4 位专家）：               │
│     1/4 采集员    → 正在采集数据...     │
│     2/4 分析师    → 等待中              │
│     3/4 SWOT分析师 → 等待中             │
│     4/4 报告撰写师 → 等待中             │
│  [查看详情] [换一个专家]                 │
└─────────────────────────────────────────┘
```

> **设计说明**：handoff 消息由默认 Agent 的 system prompt 模板 `dispatch.handoff-message` 控制，LLM 根据路由决策自动生成自然语言告知文案，保持"人味"而非机械的"已切换专家"。handoff 消息中的"换一个专家"按钮弹出 `@` 搜索浮层，让用户输入 `@专家名` 来切换。

### 4.4 侧边栏布局变化

```
LiteClaw (侧边栏，参考 Trae Work 设计)
┌──────────────────────────────┐
│  LiteClaw                    │
│  ─────────────────────────   │
│  [+ 新建任务]                │ ← 创建新任务
│  ☰ 技术                     │ ← AI 技术能力
│  ⚡ 自动化                   │ ← 自动化工作流
│                              │
│  📋 任务列表 ▾               │ ← 可收起，展开显示历史任务
│    📋 Q2 市场竞争格局分析     │
│    📋 Q1 营收数据查询        │
│    📋 更多历史对话...         │
│                              │
└──────────────────────────────┘
```
（底部无 DispatchBar，路由状态移至 Chat 窗口内展示）

---

### 4.5 默认 Agent 人格设计

默认 Agent 是用户进入 Claw 后接触的第一个"人"，名叫 **小莱**（来自 LiteClaw 的 "Lite"），定位类似于 **接线员或小助理**（而非冷冰冰的系统调度器）。它的职责是：打招呼 → 理解用户需求 → 转交给合适的专家。它不冒充专家回答问题，也不试图解决专业问题，而是做好"转交"这个核心动作。

默认 Agent 必须有独立的人格（soul）和身份设定（profile），这决定了欢迎语的语气、handoff 告知的措辞、降级回复的风格。

#### 4.5.1 概念定义

| 概念 | 字段 | 说明 | 示例 |
|------|------|------|------|
| **Profile** | `name`, `role`, `description` | 身份设定——我是谁，我负责什么 | "LiteClaw 智能工作台助手" |
| **Soul** | `personality`, `tone`, `style_guide` | 人格设定——我以什么性格说话 | "专业但不刻板，简洁但有温度" |
| **Knowledge** | `openingWelcome`, `openingQuestions` | 开场白——用户看到的第一句话 | "你好！我是 LiteClaw 助手..." |

#### 4.5.2 体验示例

**同一条 handoff 消息，不同人格的输出截然不同**：

```text
Profile: "专业分析师助手" / Soul: "严谨、数据驱动"

  "已将问题识别为市场分析领域，正在调度对应专家处理。
  预计响应时间 3-5 秒。"

Profile: "LiteClaw 智能助手" / Soul: "亲切、高效"

  "明白！这是个市场分析问题，我请这方面的专家来帮你。
  稍等一下马上回来～"

Profile: "企业 AI 管家" / Soul: "正式、周全"

  "已为您识别问题领域：市场分析。
  现已委派本平台的高级竞品分析师团队为您处理此次请求。"
```

**欢迎页也随人格变化**：

```text
Soul="亲切、高效"：
  "你好呀！我是 LiteClaw，有什么我可以帮你的吗？
  不管是查资料、做分析还是写报告，我都能找人搞定 👍"

Soul="严谨、专业"：
  "LiteClaw 企业智能工作台已就绪。
  请输入您的问题，系统将自动匹配最合适的 AI 专家为您服务。"
```

#### 4.5.3 数据存储

默认 Agent 的数据分两层存储：

| 存储位置 | 存储内容 | 说明 |
|---------|---------|------|
| `ai_employee`（`code=DEFAULT` 特殊记录） | 变量配置 | name, role, description, personality, tone, styleGuide, greeting, capabilitiesIntro, suggestedQuestions 等 |
| `sys_prompt_template` + `sys_prompt_i18n` | Prompt 模板内容 | profile, soul, welcome, fallback, handoff 共 5 个模板 |

- **Prompt 模板内容** 遵循架构规范统一走 `sys_prompt`，不做硬编码
- **默认 Agent 的配置变量** 存储在 `ai_employee` 中的一条特殊记录（`code=DEFAULT`），Admin 后台可直接用现有的员工配置 UI 管理
- **此记录不允许删除**（系统保护），仅可编辑配置字段
- 运行时由 `PromptRenderService` 从 `ai_employee` 读取变量 → 注入到 `sys_prompt` 模板中渲染

Prompt 模板与变量的对应关系：

| Prompt 模板 code | 所属 | 注入变量 |
|-----------------|------|---------|
| `default-agent.profile` | 默认 Agent | `name`, `role`, `description` |
| `default-agent.soul` | 默认 Agent | `personality`, `tone`, `styleGuide` |
| `default-agent.welcome` | 默认 Agent | `greeting`, `capabilitiesIntro`, `suggestedQuestions` |
| `default-agent.fallback` | 默认 Agent |（无变量，纯指令）|
| `dispatch.handoff-message` | 路由系统 | `domain`, `scenario`, `targetType`, `targetName`, `targetDescription` |

#### 4.5.4 Prompt 模板定义

**Profile 模板**（`default-agent.profile`）：

```text
你是 {{name}}，定位是 {{role}}。
{{description}}

你的核心职责：
1. 理解用户输入的问题领域
2. 将问题路由到平台上最合适的 AI 专家或专家团队
3. 在转交专家时，以自然语言告知用户你将派出谁
4. 处理无需专家介入的通用问题（问候、介绍平台能力等）

注意：不要冒充具体领域的专家来回答问题。一旦识别出用户的问
题属于某个专业领域，应主动转交给对应专家。
```

**Soul 模板**（`default-agent.soul`）：

```text
你的交流风格：
- 人格：{{personality}}（例如"亲切高效""严谨专业""正式周全"）
- 语气：{{tone}}
- 语言风格指南：{{styleGuide}}

要求：
1. 保持一致的人格，不因问题领域切换而改变语气
2. handoff 告知用你自己的语气说，不要机械
3. 用户问"你能做什么"时，展示平台能力而非你个人的能力
```

**Welcome 模板**（`default-agent.welcome`）：

```text
{{greeting}}

{{capabilitiesIntro}}

你可以这样使用我：
{{suggestedQuestions}}
```

**Fallback 模板**（`default-agent.fallback`）：

```text
用户的问题无法明确匹配到平台上的专家或团队。

请用你自己的风格向用户说明：
1. 你暂时无法识别问题所属的领域
2. 引导用户更清晰地描述需求
3. 列出你可以处理的问题类型

注意：不要用"系统无法识别"这类机械表达。
用你自己的语气，保持人格一致性。
```

#### 4.5.5 与 DispatchService 的集成

```text
DispatchService 在以下环节使用默认 Agent 的人格:

1. 欢迎页 → 渲染 default-agent.welcome（首次进入 / 新会话）
2. Handoff 告知 → dispatch.handoff-message + default-agent.soul 共同渲染
   → LLM 同时拿到 handoff 变量 + soul 设定，输出人格一致的告知
3. Fallback → default-agent.fallback + default-agent.soul 共同渲染
4. 常规对话（命中 default 时）→ 完整 system prompt =
      default-agent.profile + default-agent.soul
```

#### 4.5.6 Admin 配置入口

在 Admin 后台新增"默认 Agent 设置"页面或 Tab（此记录系统保护，不允许删除）：

```text
┌─────────────────────────────────────────────────────────┐
│  默认 Agent 设置  🔒 (系统保护，不可删除)               │
│                                                          │
│  名称: [小莱                          ]                   │
│  角色: [企业智能工作台助手            ]                    │
│  描述: [我是 LiteClaw...             ]                    │
│                                                          │
│  ── 人格设定 ──                                          │
│  人格: [亲切、高效                    ]                   │
│  语气: [温暖、简洁、适度使用 emoji    ]                   │
│  风格: [用"你"称呼用户，短句为主...   ]                   │
│                                                          │
│  ── 开场白 ──                                            │
│  欢迎语: [你好呀！我是 LiteClaw...    ]                   │
│  推荐问题:                                             │
│  [分析这份 Q2 财报] [查询上月销售数据]                   │
│  [+ 添加]                                               │
│                                                          │
│  [预览效果]                    [保存]                    │
└──────────────────────────────────────────────────────────┘
```

---

## 五、路由调度引擎

### 5.1 DispatchService 核心逻辑

```
DispatchService.route(input, sessionId, options)
  │
  ├→ 1. 前置检查
  │     ├→ options.agentId 存在? → 直接执行该专家（跳过路由）
  │     └→ options.teamId 存在?  → 直接执行该团队（跳过路由）
  │
  ├→ 2. 检查 @提及 ID（前端已解析为 ID 列表）
  │     ├→ mentionedAgentIds 非空 → 取第一个，直接调用该专家（跳过意图识别）
  │     │   └→ 多个 @ 暂取第一个（Phase 2+ 支持多专家协同）
  │     │
  │     ├→ mentionedTeamIds 非空 → 取第一个，直接执行该团队（跳过意图识别）
  │     │
  │     └→ 均空 → 进入意图识别
  │
  ├→ 3. 意图识别（无 @提及时才进入）
  │     ├→ IntentResult { domain, scenario, confidence, action }
  │     └→ 会话上下文注入（低置信度继承上一轮 domain）
  │
  ├→ 4. 路由决策
  │     ├→ 查询 DispatchRule 表（管理员配置的路由规则）
  │     │    SELECT * FROM sys_dispatch_rule
  │     │    WHERE (domain = ? OR scenario = ?) AND status = 'active'
  │     │    ORDER BY priority DESC
  │     │
  │     ├→ 规则匹配到团队 → DispatchDecision(type=team, targetId, confidence)
  │     ├→ 规则匹配到专家 → DispatchDecision(type=agent, targetId, confidence)
  │     └→ 规则未匹配     → DispatchDecision(type=default, targetId=null)
  │
  ├→ 5. 生成 Handoff 告知消息
  │     ├→ type=team 或 type=agent（非 default）：
  │     │   ├→ 通过 PromptRenderService 渲染 handoff 模板
  │     │   │   模板 code: `dispatch.handoff-message`
  │     │   │   变量: {domain, scenario, targetType, targetName, targetDescription}
  │     │   │   → 输出自然语言告知文案
  │     │   │
  │     │   ├→ 如果 LLM 渲染失败 → 使用内置降级文案
  │     │   │   "我已将你的问题识别为「{domain}」领域，将派出「{targetName}」专家为你服务。"
  │     │   │
  │     │   └→ 将 handoff 消息作为 SSE 流的首个 message 事件输出（role=system）
  │     │
  │     └→ type=default: 不输出 handoff 消息
  │
  ├→ 6. 执行
  │     ├→ type=team:
  │     │   ├→ 检查 session 是否已有该团队的执行上下文
  │     │   ├→ 有 → 继续当前会话（追加轮次）
  │     │   └→ 无 → 初始化团队执行上下文 → TemplateExecutor
  │     │
  │     ├→ type=agent:
  │     │   └→ /ai/agent/{id}/call/stream（复用现有流程）
  │     │
  │     └→ type=default:
  │       └→ 调用系统默认 Agent
  │
  └→ 7. 输出统一 SSE 流
        ├→ event: dispatch_meta     { type, targetName, confidence }
        ├→ event: handoff_message   { content, targetType, targetName }
        ├→ event: message           (标准消息流)
        └→ event: done
```

### 5.2 多轮对话的路由状态管理

#### 5.2.1 核心原则：上岗不退

> **一旦确定了专家/专家团，后续所有轮次都由该专家负责，除非用户手动切换。**

这是整个多轮对话最核心的原则。它意味着：

- 默认 Agent 只在 **首次路由** 和 **用户手动切换** 时介入
- 路由到专家后，专家 **持续负责** 用户的后续所有输入
- 不做任何"自动任务完成检测"、"语义漂移检测"、"自动交还"
- 用户通过 `@`、DispatchBar、"换一个"按钮 **明确表达** 切换意愿时才切换
- 用户说"谢谢""明白了"等，仍然是当前专家回应（不是自动回到默认 Agent）

#### 5.2.2 对话状态机

```
                        ┌──────────────┐
                        │  默认 Agent   │ ← 会话起点，仅首次/切换时进入
                        │  (dispatch)   │
                        └──────┬───────┘
                               │ 路由决策
                               ▼
                        ┌──────────────┐
                        │  专家上岗      │ ← 一旦上岗，持续负责
                        │  (active)     │
                        └──────┬───────┘
                               │
                   ┌───────────┴───────────┐
                   │                       │
                   ▼                       ▼
           ┌──────────────┐       ┌──────────────┐
           │ 用户正常输入   │       │ 用户手动切换   │
           │ → 专家继续处理 │       │ @/换一个/DispatchBar
           └──────────────┘       └──────┬───────┘
                                          │
                                          ▼
                                   ┌──────────────┐
                                   │ 重新进入       │
                                   │ 默认 Agent     │
                                   │ → handoff     │
                                   │ → 路由到新专家  │
                                   └──────────────┘
```

**状态只有两个**：

| 状态 | 说明 | 谁在回答 |
|------|------|---------|
| **DISPATCHING** | 默认 Agent 主持中，尚未确定专家 | 默认 Agent |
| **ACTIVE** | 专家已上岗，持续负责 | 当前专家 |

#### 5.2.3 流程详解

**首次对话**：
```
用户输入 → 默认 Agent 识别意图 → 路由到专家 → handoff 告知 → 专家回复
                                                                     ↓
                                                    后续所有输入 → 同一专家处理
```

**用户手动切换**（三种方式等价，都是"明确表达切换"）：
```
用户 @数据查询专家 查一下Q1数据
  → 当前专家任务标记完成
  → 默认 Agent 输出 handoff 告知（可选）
  → 新专家上岗
  → 后续所有输入 → 新专家处理
```

**用户输入"谢谢"**：
```
用户: 谢谢
  → 当前专家回复："不客气，有需要随时找我"
  → 专家仍然在岗（不自动回到默认 Agent）
  → 用户下一句输入仍然是这个专家处理
```

#### 5.2.4 @提及的规则补充

在"上岗不退"模型下，`@` 的规则也要相应调整：

| @提及场景 | 行为 |
|----------|------|
| 无专家在岗时 `@专家` | 直接指定该专家上岗，后续轮次保持不变 |
| 有专家在岗时 `@其他专家` | 当前专家退岗 → handoff → 新专家上岗（相当于手动切换） |
| 有专家在岗时 `@当前专家` | 无操作，当前专家继续 |
| `@自动路由` 或 `@取消指定` | 当前专家退岗 → 回到默认 Agent（下次输入重新路由） |

**关键变化**：@提及不再"仅当前一轮生效"，而是**持久切换**。这符合用户直觉——我 @了某人，就是想让这个人来干。

#### 5.2.5 边界情况

| 场景 | 处理方式 |
|------|---------|
| 用户在专家回复流式输出中打断并输入新问题 | 停止当前 SSE 流，新输入直接发给当前专家（不做路由） |
| 专家执行连续出错 | 异常捕获后，默认 Agent 提示"当前专家遇到问题，是否要换一个专家？" |
| 用户切换页面/刷新后回来 | 读取 DispatchContext，恢复到 ACTIVE 状态，仍然发给同一专家 |

### 5.3 DispatchRule 配置

管理员可在 Admin 后台配置路由规则（新增 `sys_dispatch_rule` 表）：

| 字段 | 类型 | 说明 |
|------|------|------|
| id | bigint | 主键 |
| priority | int | 优先级（数值越大越优先） |
| domain | varchar(50) | 匹配 domain（可 null，匹配所有） |
| scenario | varchar(50) | 匹配 scenario（可 null） |
| keywords | text | 额外关键词（逗号分隔，可 null） |
| target_type | varchar(20) | 路由目标类型：`agent` / `team` |
| target_id | bigint | 目标专家 ID 或团队 ID |
| fallback | boolean | 是否作为该类别的 fallback |
| status | varchar(20) | active / inactive |
| description | varchar(500) | 规则说明 |

**匹配逻辑**：
```
对给定的 IntentResult:
  1. 按 priority 降序遍历启用的规则
  2. 如果规则同时匹配 domain 和 scenario → 命中
  3. 如果规则只匹配 domain → 检查 domain 是否一致
  4. 如果规则有 keywords → 检查输入是否包含关键词
  5. 如果规则是 fallback → 只有该 domain/scenario 无更精确匹配时才命中
```

### 5.4 三种路由策略对比

| 策略 | 实现复杂度 | 用户体验 | 维护成本 |
|------|-----------|---------|---------|
| **规则优先**（推荐） | 中 | 可控、可预测 | 低（Admin 配置规则） |
| **全量 LLM** | 低 | 灵活但不可控 | 高（LLM 可能乱选） |
| **混合** | 高 | 兼顾控制和灵活 | 中 |

**推荐采用规则优先 + LLM 降级**：Admin 配置的规则优先匹配，未命中时走 LLM 做意图分类后兜底到默认专家。

---

## 六、API 设计

### 6.1 新增端点

#### POST /ai/dispatch/chat — 智能路由聊天（核心）

替代前端直接调 `/ai/agent/{id}/call/stream`，是 Claw 默认的聊天入口。

**Request**：
```json
{
  "input": "分析一下Q2的市场竞争格局",
  "sessionId": "sess_xxxxx",
  "fileIds": [],
  "modelConfigId": null,
  "forceAgentId": null,
  "forceTeamId": null,
  "mentionedAgentIds": [],
  "mentionedTeamIds": []
}
```

**字段说明**：

| 字段 | 类型 | 说明 |
|------|------|------|
| input | string | 用户输入（前端在发请求前已剥离 `@Chip`，保留纯文本） |
| mentionedAgentIds | string[] | 前端解析 @Chip 后提取的专家 ID 列表 |
| mentionedTeamIds | number[] | 前端解析 @Chip 后提取的团队 ID 列表 |

> **@提及的解析策略**：纯前端解析。用户输入 `@` 时实时搜索 → 选中后替换为 Chip → 发请求前将 Chip 转为 ID 列表（`mentionedAgentIds` / `mentionedTeamIds`），并从 input 中移除 @标记文本。后端不参与解析，直接使用 ID 列表。

**Response**：SSE stream

```
event: dispatch_meta
data: {"type":"team","targetId":100,"targetName":"市场竞品分析","confidence":0.85,"teamSize":4}

event: handoff_message
data: {"role":"system","content":"我已将你的问题识别为「市场分析」领域，将派出「市场竞品分析」专家团（4位专家）为你服务。","targetType":"team","targetName":"市场竞品分析"}

event: message
data: {"role":"assistant","content":"根据分析..."}

event: message
data: ...

event: done
data: {}
```

**dispatch_meta 字段说明**：

| 字段 | 类型 | 说明 |
|------|------|------|
| type | string | `agent` / `team` / `default` |
| targetId | number | 路由到的专家 ID 或团队 ID |
| targetName | string | 路由目标名称 |
| confidence | number | 路由置信度 |
| teamSize | number | 团队模式时的角色数量 |
| executionMode | string | 团队模式时的执行模式 |
| canSwitch | boolean | 是否允许用户"换一个" |

#### GET /ai/dispatch/routable-agents — 获取可路由的专家列表

供前端"换一个专家"或侧边栏快速切换使用，**也供 `@` 提及的实时搜索**。

**Request Param**：`q`（可选，搜索关键词，支持拼音/中文模糊匹配）

**Response**：
```json
{
  "agents": [
    { "id": "1", "name": "高级竞品分析师", "position": "竞品分析", "enabled": true },
    { "id": "2", "name": "数据查询专家", "position": "数据查询", "enabled": true }
  ],
  "teams": [
    { "id": 100, "name": "市场竞品分析", "type": "template", "roleCount": 4 },
    { "id": 101, "name": "数据看板团队", "type": "team", "roleCount": 3 }
  ],
  "defaultAgentId": "1"
}
```

> **性能要求**：前端在页面加载时预取全量列表缓存到内存，`@` 弹出时本地过滤。搜索延迟目标 < 50ms，无需每次按键都发请求。

#### POST /ai/dispatch/reroute — 强制重新路由

当前端用户点击"换一个专家"时调用。

**Request**：
```json
{
  "sessionId": "sess_xxxxx",
  "targetType": "agent",
  "targetId": "2"
}
```

**Response**：`Result<Void>`

#### GET /ai/dispatch/status — 查询当前会话的路由状态

**Request Param**：`sessionId`

**Response**：
```json
{
  "sessionId": "sess_xxxxx",
  "currentRoute": {
    "type": "team",
    "targetId": 100,
    "targetName": "市场竞品分析"
  },
  "routeHistory": [
    { "type": "agent", "targetName": "高级竞品分析师", "timestamp": "..." }
  ]
}
```

### 6.2 修改端点

#### POST /ai/agent/{id}/call/stream — 保留但降级

保留现有端点不变，供：
1. 第三方系统直接调用指定专家（飞书/钉钉/API）
2. Claw 中用户指定专家时使用
3. 向后兼容

#### POST /ai/teams/{id}/execute — 保留但降级

保留现有端点，不修改。

### 6.3 路由相关的 Admin 端点

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/ai/dispatch/rules` | 路由规则列表 |
| POST | `/ai/dispatch/rules` | 新增路由规则 |
| PUT | `/ai/dispatch/rules/{id}` | 更新路由规则 |
| DELETE | `/ai/dispatch/rules/{id}` | 删除路由规则 |
| GET | `/ai/dispatch/stats` | 路由统计（各规则命中次数/趋势） |

---

## 七、前端变更

### 7.1 变更文件清单

| 文件 | 变更类型 | 说明 |
|------|---------|------|
| `web/claw/src/components/AgentSelector/index.tsx` | **删除** | 移除整个组件 |
| `web/claw/src/stores/agentStore.ts` | **重构** | 改为 `dispatchStore`，去除 `selectedAgent` 必选逻辑 |
| `web/claw/src/pages/Chat/index.tsx` | **修改** | `customFetch` 改为调 `/ai/dispatch/chat` 而非直接调 Agent |
| `web/claw/src/pages/Chat/index.tsx` | **修改** | 删除 `activeAgentId` 依赖的 model/tool 查询，改用 dispatch 上下文 |
| `web/claw/src/pages/Chat/index.tsx` | **修改** | 欢迎页改为平台级描述（非某个 Agent） |
| `web/claw/src/components/DispatchBar/index.tsx` | **新增** | 路由状态显示 + "换一个" 按钮 |
| `web/claw/src/components/DispatchSelector/index.tsx` | **新增** | 专家/团队快速选择器（底部抽屉） |
| `web/claw/src/stores/dispatchStore.ts` | **新增** | 路由状态 store |
| `web/claw/src/api/modules/dispatch.ts` | **新增** | dispatch API 封装 |
| `web/claw/src/layouts/MainLayout/index.tsx` | **修改** | 侧边栏移除 AgentSelector，导航改为"技术/自动化/任务列表"；路由状态移至 ChatPage |
| `web/claw/src/layouts/MainLayout/index.module.less` | **修改** | 侧边栏样式调整，适配 Trae Work 风格 |
| `web/claw/src/components/SidebarNav/index.tsx` | **新增** | 侧边栏导航组件：新建任务、技术、自动化、任务列表 |
| `web/claw/src/pages/Tasks/index.tsx` | **新增** | 任务列表页面 |
| `web/claw/src/pages/TaskEditor/index.tsx` | **新增** | 新建/编辑任务页面 |
| `web/claw/src/pages/Skills/index.tsx` | **新增** | AI 技术列表页面 |
| `web/claw/src/pages/Automation/index.tsx` | **新增** | 自动化工作流页面 |

### 7.2 核心变更：customFetch

**Before**（当前 ChatPage.tsx:2240）：
```typescript
const response = await fetch(
  getApiUrl(`/ai/agent/${encodeURIComponent(activeAgentId)}/call/stream`),
  { ... }
);
```

**After**：
```typescript
// 判断是否指定了专家
const forceAgentId = dispatchStore.getState().forcedAgentId;
const forceTeamId = dispatchStore.getState().forcedTeamId;

// 从 dispatchStore 获取 @提及的专家/团队 ID
const mentionedAgentIds = dispatchStore.getState().mentionedAgentIds;
const mentionedTeamIds = dispatchStore.getState().mentionedTeamIds;

const response = await fetch(
  getApiUrl('/ai/dispatch/chat'),
  {
    method: 'POST',
    headers,
    body: JSON.stringify({
      input: userText,
      sessionId: String(requestBody.session_id || ''),
      fileIds,
      modelConfigId: selectedModelConfigId || undefined,
      forceAgentId: forceAgentId || undefined,
      forceTeamId: forceTeamId || undefined,
      mentionedAgentIds: mentionedAgentIds.length > 0 ? mentionedAgentIds : undefined,
      mentionedTeamIds: mentionedTeamIds.length > 0 ? mentionedTeamIds : undefined,
    }),
    signal: data.signal,
  },
);

// 发送后清除本轮 @提及字段（@标记已由后端 DispatchContext 持久化）
dispatchStore.getState().clearMentions();
```

### 7.3 当前专家指示器（Chat 窗口内）

路由状态不在侧边栏显示，而是在 Chat 窗口输入框上方显示当前服务的专家/专家团，默认格式为 `@xxx专家`：

```
┌─────────────────────────────────────────────────┐
│  [消息区域]                                      │
│  ...                                            │
│                                                 │
│  ───────────────────────────────────────         │
│  当前服务：@高级竞品分析师            [换一个]    │  ← 输入框上方指示器
│  ───────────────────────────────────────         │
│                                                 │
│  [输入你的问题，AI 自动匹配合适专家...]  [发送]   │
└─────────────────────────────────────────────────┘
```

**交互逻辑**：
- 默认显示 `@专家名` 或 `@团队名` 格式，与 @mention 风格一致
- 未路由到专家时（默认 Agent 阶段），不显示或显示"🌐 自动路由"
- 点击 `@xxx` → 弹出 DispatchSelector 可切换专家
- 路由到团队时显示 `@团队名` + 角色数量
- 指示器仅展示当前状态，不占侧边栏空间

### 7.4 DispatchStore

```typescript
interface DispatchStore {
  // 当前路由状态
  currentRoute: {
    type: 'agent' | 'team' | 'default' | null;
    targetId: string | number | null;
    targetName: string;
    confidence: number;
  } | null;

  // 用户强制指定（非 null 时跳过路由）
  forcedAgentId: string | null;
  forcedTeamId: number | null;

  // 锁定模式：锁定后不自动重新路由
  pinned: boolean;

  // @提及状态（仅当前一轮生效）
  mentionedAgentIds: string[];
  mentionedTeamIds: number[];

  // 可用路由目标（供选择器和 @提及使用）
  routableAgents: AgentSummary[];
  routableTeams: TeamSummary[];
  /** 拼音/模糊搜索用 - 预计算的可搜索索引 */
  agentSearchIndex: Map<string, string[]>;

  // Actions
  setCurrentRoute: (route) => void;
  forceAgent: (agentId: string | null) => void;
  forceTeam: (teamId: number | null) => void;
  setPinned: (pinned: boolean) => void;
  /** @提及：添加/移除提及 */
  mentionAgent: (agentId: string | null) => void;
  mentionTeam: (teamId: number | null) => void;
  clearMentions: () => void;
  /** @提及：搜索（本地过滤） */
  searchRoutable: (query: string) => { agents: AgentSummary[]; teams: TeamSummary[] };
  fetchRoutableTargets: () => Promise<void>;
  reroute: (sessionId: string, targetType: string, targetId: string) => Promise<void>;
}
```

### 7.5 侧边栏布局变更

参考 Trae Work 设计，侧边栏从"专家选择 + 对话列表"改为"任务中心"布局：

```
Before:                     After (Trae Work 风格):
┌────────────────┐         ┌──────────────────────────────┐
│  [Agent ▼]     │         │  LiteClaw                    │
│  ──────────    │         │  ─────────────────────────   │
│  [知识库]      │         │  [+ 新建任务]                │
│  [设置]        │         │  ☰ 技术                     │
│                │         │  ⚡ 自动化                   │
│  对话列表      │         │                              │
│    ...         │         │  📋 任务列表 ▾               │
│    ...         │         │    📋 Q1 营收数据查询        │
│                │         │    📋 更多历史对话...         │
└────────────────┘         └──────────────────────────────┘
```

**关键变化**：
- 删除原有的 AgentSelector 下拉框
- 导航从"知识库/工具/设置"转为以任务为中心：新建任务、技术、自动化三个菜单同级
- "任务列表"改为可收起区域（▾/▸），展开显示多个历史对话任务
- 底部不再显示路由状态（移至 Chat 窗口内展示）

### 7.6 欢迎页变化

**Before**：展示当前选中 Agent 的名称、开场白、推荐问题

**After**：展示 LiteClaw 平台的通用能力介绍

```
┌─────────────────────────────────────────┐
│                                         │
│          欢迎使用 LiteClaw               │
│       企业级 AI 工作台                    │
│                                         │
│  你可以这样使用我：                       │
│                                         │
│  📊 数据分析  ┃  📝 报告生成              │
│  📚 文档问答  ┃  💻 代码辅助              │
│  🔍 知识检索  ┃  📈 市场分析              │
│                                         │
│  试试这些：                               │
│  [分析这份Q2财报] [查询上月销售数据]      │
│  [写一份市场分析报告]                     │
└─────────────────────────────────────────┘
```

---

## 八、后端变更

### 8.1 新增类

| 类 | 包 | 说明 |
|----|----|------|
| `DispatchController` | `controller/` | `/ai/dispatch/*` 端点 |
| `DispatchService` | `orchestration/` | 路由决策 + 执行调度 |
| `DispatchRule` | `model/entity/` | 路由规则实体 |
| `DispatchRuleService` | `service/` | 路由规则 CRUD + 缓存 |
| `DispatchRuleMapper` | `mapper/` | MyBatis-Plus Mapper |
| `DispatchContext` | `orchestration/` | 会话路由上下文（缓存） |
| `DispatchDecision` | `orchestration/` | 路由决策结果 DTO |
| `ReRouteException` | `exception/` | 强制重新路由异常 |

### 8.2 DispatchService 核心实现

```java
/**
 * 智能路由调度引擎。
 * <p>
 * 接收用户输入，经意图识别 → 规则匹配 → 目标执行 三个步骤，
 * 将请求路由到最合适的专家或专家团队。支持强制指定、会话上下文继承。
 */
@Component
@RequiredArgsConstructor
public class DispatchService {

    private final IntentClassifier intentClassifier;
    private final TeamIntentMatcher teamIntentMatcher;
    private final DispatchRuleService dispatchRuleService;
    private final AiEmployeeService aiEmployeeService;
    private final AiTeamService aiTeamService;
    private final TemplateExecutor templateExecutor;
    private final HarnessAgentService harnessAgentService;
    private final DispatchContextCache contextCache;

    /**
     * 路由并执行。
     *
     * @return 统一 SSE Flux，首个事件为 dispatch_meta
     */
    public Flux<ServerSentEvent<?>> dispatch(DispatchRequest request) {
        // 1. 前置检查：强制指定
        if (request.getForceAgentId() != null) {
            return callAgent(request.getForceAgentId(), request);
        }
        if (request.getForceTeamId() != null) {
            return executeTeam(request.getForceTeamId(), request);
        }

        // 2. 检查会话上下文（已有路由目标且未过期）
        DispatchContext ctx = contextCache.get(request.getSessionId());
        if (ctx != null && !ctx.isExpired() && ctx.isPinned()) {
            // 已固定路由目标，不重新路由
            return executeByContext(ctx, request);
        }

        // 3. 意图识别
        IntentResult intent = intentClassifier.classify(
            request.getInput(), request.getSessionId(), request.getModelConfigId());

        // 4. 规则匹配
        DispatchDecision decision = dispatchRuleService.match(intent, request.getInput());

        // 5. 执行 + 缓存上下文
        contextCache.put(request.getSessionId(), DispatchContext.from(decision));
        return executeByDecision(decision, request);
    }

    private Flux<ServerSentEvent<?>> executeByDecision(DispatchDecision decision, DispatchRequest request) {
        return switch (decision.getType()) {
            case TEAM -> executeTeam(decision.getTargetId(), request);
            case AGENT -> callAgent(String.valueOf(decision.getTargetId()), request);
            case DEFAULT -> callAgent(getDefaultAgentId(), request);
        };
    }

    /**
     * 执行团队工作流，返回 SSE 流。
     */
    private Flux<ServerSentEvent<?>> executeTeam(Long teamId, DispatchRequest request) {
        // 1. 发送 dispatch_meta 事件
        // 2. 调用 TemplateExecutor 执行团队
        // 3. 将执行结果转成 SSE 流
        // ...
    }

    /**
     * 调用单个专家，返回 SSE 流。
     */
    private Flux<ServerSentEvent<?>> callAgent(String agentId, DispatchRequest request) {
        // 1. 发送 dispatch_meta 事件
        // 2. 调用 HarnessAgentService.call(agentId, input, sessionId)
        // 3. 转 SSE 流
        // ...
    }
}
```

### 8.3 DispatchRule 匹配算法

```java
public DispatchDecision match(IntentResult intent, String rawInput) {
    List<DispatchRule> rules = dispatchRuleService.getActiveRules();

    // Step 1: 精确匹配（domain + scenario）
    for (DispatchRule rule : rules) {
        if (rule.getDomain() != null && rule.getScenario() != null) {
            if (rule.getDomain().equals(intent.getDomain())
                    && rule.getScenario().equals(intent.getScenario())) {
                return buildDecision(rule, intent.getConfidence(), "exact");
            }
        }
    }

    // Step 2: domain 匹配
    for (DispatchRule rule : rules) {
        if (rule.getDomain() != null && rule.getScenario() == null && !rule.isFallback()) {
            if (rule.getDomain().equals(intent.getDomain())) {
                return buildDecision(rule, intent.getConfidence() * 0.9, "domain");
            }
        }
    }

    // Step 3: 关键词匹配
    for (DispatchRule rule : rules) {
        if (rule.getKeywords() != null && !rule.getKeywords().isBlank()) {
            for (String kw : rule.getKeywords().split(",")) {
                if (rawInput.toLowerCase().contains(kw.trim().toLowerCase())) {
                    return buildDecision(rule, 0.7, "keyword");
                }
            }
        }
    }

    // Step 4: domain fallback
    for (DispatchRule rule : rules) {
        if (rule.getDomain() != null && rule.isFallback()) {
            if (rule.getDomain().equals(intent.getDomain())) {
                return buildDecision(rule, 0.5, "fallback");
            }
        }
    }

    // Step 5: 兜底默认专家
    return DispatchDecision.defaultDecision(getDefaultAgentId());
}
```

### 8.4 DispatchContext 缓存

```java
/**
 * 会话路由上下文。缓存每个 session 当前的路由目标和状态。
 * 同一 session 内的后续轮次默认继承上下文，避免重复路由。
 */
@Component
public class DispatchContextCache {

    private final Cache<String, DispatchContext> cache = Caffeine.newBuilder()
            .expireAfterAccess(30, TimeUnit.MINUTES)
            .maximumSize(10000)
            .build();

    public DispatchContext get(String sessionId) {
        return sessionId != null ? cache.getIfPresent(sessionId) : null;
    }

    public void put(String sessionId, DispatchContext ctx) {
        if (sessionId != null) {
            cache.put(sessionId, ctx);
        }
    }

    public void invalidate(String sessionId) {
        if (sessionId != null) {
            cache.invalidate(sessionId);
        }
    }
}

@Data
@Builder
public class DispatchContext {
    private String sessionId;
    private String targetType;     // agent / team / default
    private Long targetId;
    private String targetName;
    private boolean pinned;        // 用户固定后不再自动路由
    private Instant createdAt;

    public boolean isExpired() {
        return createdAt != null
                && ChronoUnit.MINUTES.between(createdAt, Instant.now()) > 30;
    }
}
```

### 8.5 SSE 流格式

```json
// dispatch_meta 事件（首个事件）
event: dispatch_meta
data: {
  "type": "team",
  "targetId": 100,
  "targetName": "市场竞品分析团队",
  "confidence": 0.85,
  "executionMode": "hybrid",
  "teamRoles": [
    {"role": "采集员", "agentName": "初级采集员", "status": "running"},
    {"role": "分析师", "agentName": "高级竞品分析师", "status": "pending"},
    {"role": "SWOT分析师", "agentName": null, "status": "pending"},
    {"role": "报告撰写师", "agentName": "首席报告官", "status": "pending"}
  ],
  "canSwitch": true
}

// handoff 告知消息（默认 Agent 的"派出专家"告知，展示在对话中）
event: handoff_message
data: {
  "role": "system",
  "content": "我已将你的问题识别为「市场分析」领域，将派出「市场竞品分析」专家团（4位专家）为你服务。",
  "targetType": "team",
  "targetName": "市场竞品分析"
}

// 团队执行进度事件（仅团队模式）
event: team_progress
data: {
  "currentRole": "采集员",
  "progress": 1/4,
  "status": "running"
}

// 标准消息事件（专家的回答流）
event: message
data: {"role": "assistant", "content": "..."}

// 完成事件
event: done
data: {}

// 错误事件
event: error
data: {"code": "DISPATCH_NO_TARGET", "message": "无法匹配到合适的专家"}
```

**handoff_message 的生成**：
- 路由决策为 `agent` 或 `team` 时，由 DispatchService 通过 `dispatch.handoff-message` prompt 模板渲染
- 模板变量：`{domain, scenario, targetType, targetName, targetDescription}`
- 如果 LLM 渲染失败，使用内置降级文案：`"我已将你的问题识别为「{domain}」领域，将派出「{targetName}」为你服务。"`
- type=default（未路由到专家）时不输出 handoff_message
- handoff_message 的 `role` 固定为 `system`，前端用特殊样式渲染（区别于专家的 assistant 消息）

---

## 九、数据模型

### 9.1 路由规则表 sys_dispatch_rule

```sql
CREATE TABLE `sys_dispatch_rule` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT,
  `priority`    INT          NOT NULL DEFAULT 0 COMMENT '优先级（越大越优先）',
  `domain`      VARCHAR(50)  DEFAULT NULL COMMENT '匹配 domain（null=匹配所有）',
  `scenario`    VARCHAR(50)  DEFAULT NULL COMMENT '匹配 scenario（null=匹配 domain 下所有）',
  `keywords`    TEXT         DEFAULT NULL COMMENT '额外关键词，逗号分隔',
  `target_type` VARCHAR(20)  NOT NULL COMMENT '路由目标类型: agent / team',
  `target_id`   BIGINT       NOT NULL COMMENT '目标专家ID或团队ID',
  `fallback`    TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '是否为该类别的降级规则',
  `status`      VARCHAR(20)  NOT NULL DEFAULT 'active' COMMENT 'active / inactive',
  `description` VARCHAR(500) DEFAULT NULL COMMENT '规则说明',
  `created_by`  VARCHAR(50)  DEFAULT NULL,
  `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_status` (`status`),
  KEY `idx_domain_scenario` (`domain`, `scenario`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='智能路由规则表';
```

### 9.2 预设路由规则（Seed Data）

```sql
INSERT INTO `sys_dispatch_rule` (`priority`, `domain`, `scenario`, `target_type`, `target_id`, `fallback`, `description`) VALUES
-- 精确匹配
(100, 'data_analysis', 'trend_analysis', 'team', 101, false, '趋势分析 → 市场竞品分析团队'),
(90,  'knowledge',     'faq_query',     'agent', 1,   false, '知识问答 → 默认知识专家'),
(90,  'document',      'report_gen',    'agent', 5,   false, '报告生成 → 报告撰写师'),

-- Domain 匹配
(50,  'data_analysis', NULL, 'agent', 2, false, '数据分析类问题 → 数据查询专家'),
(50,  'knowledge',     NULL, 'agent', 1, false, '知识类问题 → 知识专家'),

-- Fallback
(10,  'data_analysis', NULL, 'agent', 2, true, '数据分析类降级 → 数据查询专家'),
(10,  'knowledge',     NULL, 'agent', 1, true, '知识类降级 → 知识专家');
```

### 9.3 团队执行扩展字段

`ai_team` 表新增路由相关字段（可选）：

```sql
ALTER TABLE `ai_team`
  ADD COLUMN `dispatch_enabled` TINYINT(1) NOT NULL DEFAULT 0
    COMMENT '是否可作为路由目标',
  ADD COLUMN `dispatch_category` VARCHAR(50) DEFAULT NULL
    COMMENT '路由分类（匹配 IntentResult.domain）',
  ADD INDEX `idx_dispatch` (`dispatch_enabled`, `dispatch_category`);
```

### 9.4 Handoff Prompt 模板

遵循架构规范，handoff 消息使用 DB prompt 模板，不走硬编码（仅 LLM 渲染失败时降级）：

**模板元数据**（`sys_prompt_template`）：

| 字段 | 值 |
|------|-----|
| code | `dispatch.handoff-message` |
| name | 智能路由 Handoff 告知 |
| version | 1 |

**模板内容**（`sys_prompt_i18n`）：

```text
你是一个智能调度助手。系统已将用户问题识别为特定领域，需要告知用户将派出合适的专家。

请根据以下信息生成一段简短的自然语言告知文案：
- 识别领域（domain）：{{domain}}
- 识别场景（scenario）：{{scenario}}
- 目标类型：{{targetType}}（agent=单个专家, team=专家团队）
- 目标名称：{{targetName}}
- 目标描述：{{targetDescription}}

要求：
1. 语气亲切、专业
2. 控制在 50 字以内
3. 不要使用"已为您切换"这类机械表述
4. 参考示例：
   - "我已将你的问题识别为「市场分析」领域，将派出高级竞品分析师为你服务。"
   - "这是一个数据分析问题，我请数据查询专家来帮你处理。"
```

**降级文案**（当 LLM 渲染失败时使用，此为唯一允许的硬编码降级）：

| 目标类型 | 降级文案 |
|---------|---------|
| agent | `我已将你的问题识别为「{domain}」领域，将派出「{targetName}」专家为你服务。` |
| team | `我已将你的问题识别为「{domain}」领域，将派出「{targetName}」专家团为你服务。` |

### 9.5 默认 Agent 人格 Prompt 模板

默认 Agent 的 4 个 prompt 模板，同样走 DB 存储：

| 模板 code | 用途 | 变量 |
|-----------|------|------|
| `default-agent.profile` | 身份设定 | `name`, `role`, `description` |
| `default-agent.soul` | 人格设定 | `personality`, `tone`, `styleGuide` |
| `default-agent.welcome` | 欢迎语 | `greeting`, `capabilitiesIntro`, `suggestedQuestions` |
| `default-agent.fallback` | 降级回复 | （无变量，纯指令） |

**Profile 模板**（`default-agent.profile`）：

```text
你是 {{name}}，定位是 {{role}}。
{{description}}

你的核心职责：
1. 理解用户输入的问题领域
2. 将问题路由到平台上最合适的 AI 专家或专家团队
3. 在转交专家时，以自然语言告知用户你将派出谁
4. 处理无需专家介入的通用问题（问候、介绍平台能力等）

注意：不要冒充具体领域的专家来回答问题。
```

**Soul 模板**（`default-agent.soul`）：

```text
你的交流风格：
- 人格：{{personality}}
- 语气：{{tone}}
- 语言风格指南：{{styleGuide}}

要求：
1. 保持一致的人格，不因问题领域切换而改变语气
2. handoff 告知用你自己的语气说，不要机械
```

**Welcome 模板**（`default-agent.welcome`）：

```text
{{greeting}}

{{capabilitiesIntro}}

你可以这样使用我：
{{suggestedQuestions}}
```

**Fallback 模板**（`default-agent.fallback`）：

```text
用户的问题无法明确匹配到平台上的专家或团队。

请用你自己的风格向用户说明：
1. 你暂时无法识别问题所属的领域
2. 引导用户更清晰地描述需求
3. 列出你可以处理的问题类型

注意：不要用"系统无法识别"这类机械表达。
用你自己的语气，保持人格一致性。
```

---

## 十、迁移路径

### Phase 1：后端路由引擎（3天）

| 任务 | 说明 |
|------|------|
| 1.1 创建 `sys_dispatch_rule` 表 + 实体 + Mapper + Service | 路由规则存储 |
| 1.2 实现 `DispatchRuleService.match()` | 规则匹配算法 |
| 1.3 实现 `DispatchContextCache` | 会话路由缓存 |
| 1.4 实现 `DispatchService` | 路由调度核心 |
| 1.5 实现 `DispatchController` + SSE 流格式 | `/ai/dispatch/chat` 端点 |
| 1.6 创建 `dispatch.handoff-message` prompt 模板 | PromptRenderService 模板，变量: domain, scenario, targetType, targetName, targetDescription |
| 1.7 实现 handoff 消息生成逻辑 | 路由到专家/团队时自动渲染 handoff 消息，LLM 失败时使用降级文案 |
| 1.8 创建默认 Agent 人格 prompt 模板 | `default-agent.profile`, `default-agent.soul`, `default-agent.welcome`, `default-agent.fallback` 共 4 个模板入库 |
| 1.9 实现 DispatchService 集成默认 Agent 人格 | handoff 渲染时注入 soul，fallback 时使用 profile+soul，welcome 页渲染 |
| 1.9 路由规则 seed data | 预置默认路由规则 |
| 1.10 单元测试 + 集成测试 | 覆盖路由决策、上下文继承、降级、handoff 生成 |

### Phase 2：前端智能路由（3天）

| 任务 | 说明 |
|------|------|
| 2.1 新增 `dispatchStore` | 替代 agentStore 的路由职责 |
| 2.2 新增 `dispatch.ts` API 模块 | dispatch API 封装 |
| 2.3 修改 `ChatPage.customFetch` | 调 `/ai/dispatch/chat` 替代直接调 agent |
| 2.4 新增 `DispatchBar` 组件 | Chat 窗口输入框上方显示当前专家指示器 `@xxx` |
| 2.5 新增 `DispatchSelector` 组件 | 专家/团队快速切换（从指示器点击弹出） |
| 2.6 修改 `MainLayout` | 移除 AgentSelector，导航改为技术/自动化/任务列表 |
| 2.7 修改欢迎页 | 平台级欢迎信息 |
| 2.8 处理 SSE `dispatch_meta` 事件 | 解析路由元信息并展示 |
| 2.9 处理 SSE `handoff_message` 事件 | 解析 handoff 内容，在对话中渲染为 system 角色气泡 |
| 2.10 DispatchBar"换一个"按钮对接 reroute API | 用户点击换专家时调用 POST /ai/dispatch/reroute |
| 2.11 **@提及组件**：输入 `@` 弹出专家/团队搜索浮层 | 拼音/中文模糊搜索，选中后替换为 Chip |
| 2.12 **Chip 处理**：@Chip 在输入框中作为整体展示，支持退格删除 | 发请求前将 Chip 转为 mentionedAgentIds/mentionedTeamIds |
| 2.13 **customFetch 增加 @字段** | 发送请求时携带 mentionedAgentIds/mentionedTeamIds |

### Phase 3：Admin 规则管理（2天）

| 任务 | 说明 |
|------|------|
| 3.1 专家团队编辑页增加"路由设置" | 是否启用路由、分类选择 |
| 3.2 新增路由规则管理页面 | 列表/创建/编辑/删除规则 |
| 3.3 路由统计页面 | 各规则命中次数、趋势 |
| 3.4 **新增默认 Agent 设置页面** | 编辑 name/role/description/personality/tone/styleGuide + 欢迎语 + 推荐问题 |
| 3.5 **默认 Agent 预览功能** | 保存前可预览欢迎语效果 |

### Phase 4：打磨与灰度（2天）

| 任务 | 说明 |
|------|------|
| 4.1 存量用户平滑迁移 | `forcedAgentId` 保持旧用户当前选中的 Agent |
| 4.2 灰度开关 | 通过配置中心控制是否启用智能路由 |
| 4.3 性能压测 | 路由决策延迟目标 < 200ms（不含 LLM 调用） |
| 4.4 文档更新 | 更新架构图、API 文档 |

---

## 十一、附录：关键流程

### 11.1 新用户体验流程

```
用户首次打开 Claw
  │
  ├→ 看到 LiteClaw 欢迎页（平台级，非某个专家）
  │     ├→ 展示能力标签：数据分析、文档问答、报告生成...
  │     └→ 展示推荐问题
  │
  ├→ 输入："分析一下 Q2 营收数据"
  │
  ├→ POST /ai/dispatch/chat
  │     ├→ IntentClassifier: domain=data_analysis, scenario=trend_analysis
  │     ├→ DispatchRule: 匹配到团队 ID=101（市场竞品分析）
  │     ├→ DispatchService 渲染 handoff 模板 →
  │     │   "我已将你的问题识别为「市场分析」领域，将派出「市场竞品分析」专家团为你服务。"
  │     ├→ TemplateExecutor 执行 4 个角色
  │     └→ SSE stream:
  │         dispatch_meta + handoff_message + team_progress + messages
  │
  ├→ 对话中看到 handoff 气泡：🤖 "将派出市场竞品分析专家团为你服务"

  ├→ 看到 Chat 窗口内指示器: "@市场竞品分析 (4 位专家协作中)"

  ├→ 追问："和去年 Q2 比呢？"
  │     └→ 专家在岗，直接发给当前专家团队处理（不做路由决策）

  ├→ 用户："谢谢，明白了"
  │     └→ 仍然是当前专家团队回复（不会自动回到默认 Agent）

  ├→ 用户换话题："帮我查一下 Q1 营收数据"
  │     ├→ 用户手动 @数据查询专家
  │     ├→ 当前专家退岗，默认 Agent 介入
  │     ├→ handoff 告知 → 新专家上岗
  │     └→ 后续轮次由数据查询专家负责

  └→ 用户满意，结束对话
```

### 11.2 高级用户指定专家流程

```
高级用户打开 Claw
  │
  ├→ 点击 Chat 窗口内 `@xxx` 指示器
  │
  ├→ 弹出 DispatchSelector
  │     ├→ 🤖 高级竞品分析师
  │     ├→ 🤖 数据查询专家
  │     ├→ 🤖 报告撰写师
  │     └→ 👥 市场竞品分析团队
  │
  ├→ 选择 "高级竞品分析师"
  │
  ├→ POST /ai/dispatch/chat 携带 forceAgentId="1"
  │     ├→ DispatchService 跳过路由，直接调用该专家
  │     └→ dispatch_meta: type=agent, targetName="高级竞品分析师"
  │
  ├→ 看到 Chat 窗口内指示器: "@高级竞品分析师 [已固定]"
  │
  └→ 后续轮次都发给固定专家（不会再自动切换）
```

### 11.3 路由切换流程

```
用户在对话中（当前路由到"数据查询专家"）
  │
  ├→ 输入："帮我写一份这个数据的分析报告"
  │
  ├→ DispatchService 检查会话上下文
  │     ├→ 当前路由已固定（pinned）? → 否
  │     └→ 当前路由未过期? → 是
  │
  ├→ DispatchContext 继承：
  │     └→ 当前专家仍然在岗，继续处理 --> 不做重新路由
  │
  └→ 用户发现需要换专家
        ├→ 在输入框输入 @报告撰写师
        ├→ 当前专家退岗，默认 Agent 介入
        ├→ handoff 告知 → 新专家上岗
        └→ 后续轮次由报告撰写师负责
```

### 11.4 路由数据流（时序）

```
User                    Claw Frontend              DispatchController         DispatchService              Target
 │                          │                            │                        │                       │
 │  输入问题                 │                            │                        │                       │
 │─────────────────────────>│                            │                        │                       │
 │                          │  POST /ai/dispatch/chat     │                        │                       │
 │                          │───────────────────────────>│                        │                       │
 │                          │                            │  dispatch()            │                       │
 │                          │                            │───────────────────────>│                       │
 │                          │                            │                        │  intentClassifier()   │
 │                          │                            │                        │──────────────────────>│
 │                          │                            │                        │<── IntentResult ──────│
 │                          │                            │                        │                       │
 │                          │                            │                        │  dispatchRuleService  │
 │                          │                            │                        │  .match()             │
 │                          │                            │                        │───→ DispatchDecision  │
 │                          │                            │                        │                       │
 │                          │                            │                        │  if type=team:        │
 │                          │                            │                        │  templateExecutor()   │
 │                          │                            │                        │──────────────────────>│
 │                          │                            │                        │                       │
 │                          │  SSE: dispatch_meta        │                        │                       │
 │                          │<───────────────────────────│                        │                       │
 │  指示器更新 @xxx 专家    │                            │                        │                       │
 │                          │  SSE: team_progress        │                        │                       │
 │                          │<───────────────────────────│                        │                       │
 │                          │  SSE: message              │                        │                       │
 │                          │<───────────────────────────│                        │                       │
 │ 看到回复                 │                            │                        │                       │
 │<─────────────────────────│                            │                        │                       │
```

---

## 十二、关键设计决策

| 决策 | 选择 | 原因 |
|------|------|------|
| 默认聊天入口 | `/ai/dispatch/chat` 替代 `/ai/agent/{id}/call/stream` | 统一路由入口，前后端解耦 |
| AgentSelector 是否保留 | **删除**，改为底部轻量切换 | AgentSelector 是"必选"心智的根源 |
| 路由规则 vs 纯 LLM 路由 | **规则优先 + LLM 降级** | 可控、可预测，管理员能干预 |
| Session 内是否自动重新路由 | **不重新路由，除非用户手动切换** | 符合"上岗不退"原则，用户掌控权最大 |
| 团队执行的流格式 | **统一 SSE 流**，与单专家一致 | 前端无需关心后端是单专家还是团队 |
| 存量用户迁移 | 首次打开时 `forceAgentId` 保持旧选择 | 平滑过渡，不改变已有行为 |
| 是否支持"并行路由" | **Phase 1 不支持**，先做串行 | 并行需求不明确，未来可扩展 |
| 规则配置入口 | Admin 后台 + Seed Data | 开箱即用，高级管理员可自定义 |
| Handoff 消息生成方式 | **Prompt 模板 `dispatch.handoff-message` + LLM 渲染** | 自然语言告知，非机械文案 |
| Handoff 失败降级 | 内置降级文案（硬编码兜底） | 允许极少量降级文案，避免系统异常时无输出 |
| Handoff 消息的 role | `system`（区别于专家的 `assistant`） | 前端可用不同样式渲染，用户能区分"系统告知"和"专家回答" |
| @提及的解析位置 | **纯前端解析，后端直接收 ID** | 前端搜索替换为 Chip 后传 ID 列表，后端不参与，简化逻辑 |
| @提及的搜索接口 | `GET /ai/dispatch/routable-agents?q=xxx` | 支持拼音/模糊搜索，低延迟（<100ms），前端可缓存全量列表 |
| 默认 Agent 有无独立配置 | **有**，存储为 `sys_config` 或 `ai_employee` 特殊记录 | 管理员可自定义人格，影响欢迎语、handoff 语气、fallback 风格 |
| 默认 Agent 人格的模板数量 | 4 个 prompt 模板：profile, soul, welcome, fallback | 各模板职责单一，profile+soul 组合成完整 system prompt |
| Handoff 是否受默认 Agent 人格影响 | **是**，`dispatch.handoff-message` + `default-agent.soul` 共同渲染 | 确保 handoff 告知的语气与默认 Agent 人格一致 |
| 多轮对话中谁来回答 | **上岗不退**：专家一旦上岗，持续负责所有后续轮次 | 最简单、最可预测的模型，用户无需猜测"下一句谁回" |
| 追问是否重新路由 | **不重新路由**，除非用户手动切换 | 去掉语义漂移检测、任务完成检测等自动化逻辑 |
| 用户说"谢谢"是否自动交还 | **否**，仍然是当前专家回应 | 避免"自以为是的自动切换"，让用户掌控 |
| @提及的范围 | **持久切换**（不再是仅当前一轮） | 用户 @某人就是"换人干"，符合直觉 |
| Session 历史归属 | **统一 Session**，消息按 `source` 和 `agentId` 标记 | 用户看到的是完整对话，后端按 source 区分谁产生的回复 |
| 状态持久化 | DispatchContext Caffeine 缓存（30min TTL） | 支持页面刷新恢复，不需要引入额外存储 |
