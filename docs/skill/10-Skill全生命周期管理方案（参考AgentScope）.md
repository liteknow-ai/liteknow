# LiteKnow 技能全生命周期管理方案

> 参考：[AgentScope](https://java.agentscope.io/) Harness 架构 — Skill Package、Skill Manager、Skill Agent
> 对应代码路径：`com.ailite.harness.skill.*`
> 状态：组件层已完成（实体/Service/Controller/前端页面），**集成链路存在断点**
> 代码验证结论（2026-07-06）：
>   ✅ 组件完整 — 实体/Service/Controller/前端代码均存在且功能完整
>   ⚠️ 集成断点 — `buildSkillPrompt()` 未被注入LLM管道、`McpApprovalEngine` 未接入 `McpToolEngine`、`SkillAutoDiscoveryTrigger` 未被触发
>   📋 未启动 — Admin端技能市场页面、质检自迭代与运行时管道的关联

---

## 目录

1. [架构总览](#一架构总览)
2. [核心模型](#二核心模型)
3. [技能市场（Skill Hub）](#三技能市场skill-hub)
4. [技能安装与绑定（Install & Binding）](#四技能安装与绑定install--binding)
5. [技能运行时（Runtime）](#五技能运行时runtime)
6. [技能生命周期（Lifecycle）](#六技能生命周期lifecycle)
7. [管理端（Admin）](#七管理端admin)
8. [终端用户端（Claw User）](#八终端用户端claw-user)
9. [技能包格式与分发](#九技能包格式与分发)
10. [安全与审批](#十安全与审批)
11. [质检与自迭代](#十一质检与自迭代)
12. [实施路线图](#十二实施路线图)

---

## 一、架构总览

### 1.1 整体分层

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        LiteKnow 技能全生命周期架构                        │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│  🖥️ 展示层                              Admin Page     Claw Page       │
│     ├── 管理端                               │              │           │
│     │   ├── 技能管理（CRUD/版本/工具绑定）    │              │           │
│     │   ├── 技能市场（Hub发现/安装）          │              │           │
│     │   ├── 技能升级审核（个人→企业）          │              │           │
│     │   └── 审批面板（工具调用审批）           │              │           │
│     │                                          │              │           │
│     └── 终端用户端                             │              │           │
│         ├── 我的技能（安装/卸载/配置）          │              │           │
│         ├── 技能市场（浏览/安装）               │              │           │
│         └── 技能池（企业级技能库）              │              │           │
│                                                                         │
│  🌐 API 层（Controller）                                               │
│     ├── McpSkillController     — Skill CRUD / 状态 / 版本 / 工具绑定     │
│     ├── SkillInstallController — 两层绑定安装（enterprise/personal）     │
│     ├── SkillPackageController — .skill.zip 导入/导出                    │
│     └── McpApprovalController  — 审批待办 / 批准 / 拒绝                 │
│                                                                         │
│  ⚙️ 业务层（Service）                                                   │
│     ├── McpSkillService        — Skill 定义 CRUD + 版本管理              │
│     ├── SkillBindingService    — 两层绑定 + 审批升级                     │
│     ├── SkillPackageService    — Import/Export 编排                      │
│     └── McpApprovalService     — 审批流管理                              │
│                                                                         │
│  🧠 运行时引擎（Harness）                                                │
│     ├── SkillManager           — 获取用户生效技能、构建 LLM prompt       │
│     ├── SkillLoader            — 从 DB 加载完整技能定义（含工具）        │
│     ├── SkillCurator           — 后台守护：闲置/成功率/归档              │
│     ├── SkillAutoDiscoveryTrigger — Agent 会话后自动发现技能            │
│     ├── SkillMarkdownRenderer  — 技能 ↔ SKILL.md 互转                    │
│     ├── ToolRecommender        — 语义工具推荐                            │
│     ├── McpApprovalEngine      — 工具调用审批拦截                        │
│     ├── SkillScriptRunner      — 外部脚本执行（python/node/shell）      │
│     └── SkillPackageUnpacker/Packer — 技能包解包/打包                     │
│                                                                         │
│  📦 数据层（DB + File）                                                  │
│     ├── mcp_skill              — 技能定义主表                            │
│     ├── mcp_skill_binding      — 两层绑定表（enterprise/personal）       │
│     ├── mcp_skill_tool         — 技能-工具关联                            │
│     ├── mcp_skill_version      — 版本快照                                │
│     ├── mcp_skill_stats        — 使用统计热数据                          │
│     ├── mcp_skill_eval         — 质量评测记录                            │
│     ├── mcp_skill_install_log  — 安装/审批审计日志                        │
│     ├── mcp_approval           — 工具调用审批待办                        │
│     └── data/skills/{id}/      — 文件系统：脚本/资产                     │
│                                                                         │
│  🔗 集成层                                                              │
│     ├── 外部市场 Hub（skills.sh / clawhub.ai / lobehub / modelscope）   │
│     ├── MCP 工具引擎（McpToolEngine — jplugin + Core Tool 双通道）       │
│     └── Agent ReAct Loop（LLM 驱动的技能选择与执行）                      │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

### 1.2 数据流全景

```
┌──────────┐   ┌────────────┐   ┌──────────────┐   ┌──────────────┐
│  外部 Hub  │   │  .skill.zip │   │  Admin 管理   │   │  Claw 终端用户 │
│  (市场)    │   │  (导入/导出) │   │  (技能管理)    │   │  (安装/使用)   │
└─────┬────┘   └─────┬──────┘   └──────┬───────┘   └──────┬───────┘
      │              │                 │                  │
      ▼              ▼                 ▼                  ▼
┌─────────────────────────────────────────────────────────────────────┐
│                       Skill 业务层                                   │
│  ┌─────────┐  ┌───────────┐  ┌──────────┐  ┌──────────────────┐   │
│  │ 市场安装  │  │  导入/导出  │  │ CRUD/版本 │  │ 绑定/审批升级     │   │
│  │ hubInstall│  │ import/   │  │ create/  │  │ enterprise/      │   │
│  │ marketUrl │  │ export    │  │ publish  │  │ personal/review  │   │
│  └─────┬───┘  └─────┬─────┘  └────┬─────┘  └────────┬─────────┘   │
│        │            │             │                  │              │
│        ▼            ▼             ▼                  ▼              │
│  ┌────────────────────────────────────────────────────────────────┐ │
│  │                     mcp_skill 数据表                             │ │
│  │  + skill_binding + skill_tool + skill_version + skill_stats     │ │
│  └────────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    运行时（Harness）                                   │
│  用户发起对话                                                         │
│      │                                                               │
│      ▼                                                               │
│  SkillManager.getEffectiveSkills(userId)  ← 读取绑定 + 合并配置      │
│      │                                                               │
│      ▼                                                               │
│  SkillLoader.loadDef(skillId)  ← 加载技能 + 关联工具                  │
│      │                                                               │
│      ▼                                                               │
│  构建 LLM Prompt Prefix  ← skill 描述 + prompt_hint                  │
│      │                                                               │
│      ▼                                                               │
│  LLM 选择调用工具 → McpToolEngine.callTool()                         │
│      │                                                               │
│      ├── [需审批] → McpApprovalEngine → 待办表 → WebSocket → 审批人   │
│      └── [直接执行] → MCP Server / Core Tool → 结果返回               │
│                                                                     │
│  会话结束后 → SkillAutoDiscoveryTrigger → 检测模式 → 生成技能草案     │
│                                                                     │
│  每天凌晨 → SkillCurator → 闲置标记stale / 低成功率告警 / 归档归档    │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 二、核心模型

### 2.1 实体关系图

```
┌───────────────┐     ┌──────────────────┐     ┌────────────────┐
│  mcp_skill    │ 1──n│  mcp_skill_tool  │ n──1│  mcp_my_tool   │
│  (技能定义)    │     │  (技能-工具关联)   │     │  (MCP 工具)     │
└───────┬───────┘     └──────────────────┘     └────────────────┘
        │
        │ 1
        │
        ├── 1:1 ── mcp_skill_stats (使用统计热数据，高频更新)
        ├── 1:n ── mcp_skill_version (版本快照历史)
        ├── 1:n ── mcp_skill_eval (质量评测记录)
        ├── 1:n ── mcp_skill_install_log (安装/审批审计日志)
        │
        │ 两层绑定：
        ├── n:1 ── mcp_skill_binding (enterprise=企业级, personal=个人级)
        │
        │ 引用：
        └── 1:n ── mcp_approval (工具调用审批记录)
```

### 2.2 核心表结构

#### mcp_skill — 技能定义主表

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | BIGINT PK | 主键 |
| `name` | VARCHAR(100) | 技能标识名（唯一），如 `document_exporter` |
| `display_name` | VARCHAR(200) | 展示名，如 "文档导出" |
| `description` | TEXT | 详细描述（给 LLM 看，影响工具选择） |
| `category` | VARCHAR(50) | 分类：document/knowledge/communication/export/... |
| `icon` | VARCHAR(50) | 图标标识 |
| `prompt_hint` | TEXT | LLM 提示：什么场景下使用此 Skill |
| `content` | TEXT | SKILL.md 原始内容（Markdown 完整文本） |
| `execution_rules` | JSON | 执行规则（审批级别/限流/超时等） |
| `tags` | JSON | 标签数组（用于检索匹配） |
| `provenance` | VARCHAR(20) | 来源：manual/agent/import/system |
| `state` | VARCHAR(20) | draft/published/stale/archived |
| `version` | INT | 版本号 |
| `changelog` | TEXT | 版本变更说明 |
| `owner_id` | BIGINT | 创建者 ID |
| `global_default` | TINYINT | 是否全局默认 |
| `install_count` | INT | 安装次数（缓存） |
| `pinned` | TINYINT | 是否置顶（不受自动归档） |
| `stale_at` / `archived_at` | DATETIME | 生命周期时间戳 |

**关键设计原则**：
- `mcp_skill` 仅存放低频变动的定义字段
- 高频更新的统计字段（use_count / success_count / avg_duration_ms / last_used_at）分离到 `mcp_skill_stats` 副表，避免行锁竞争

#### mcp_skill_binding — 两层绑定表

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | BIGINT PK | 主键 |
| `skill_id` | BIGINT | FK → mcp_skill.id |
| `provenance` | VARCHAR(20) | enterprise(企业级) / personal(个人级) |
| `user_id` | BIGINT | 用户 ID（personal 级有值, enterprise=0） |
| `user_id_key` | BIGINT GENERATED | 生成列：enterprise=0, personal=userId |
| `config_json` | TEXT | 个性化配置（JSON Merge Patch 覆盖） |
| `is_enabled` | TINYINT | 是否启用 |
| `created_by` | BIGINT | 创建者 |

#### mcp_skill_tool — 技能-工具关联

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | BIGINT PK | 主键 |
| `skill_id` | BIGINT | FK → mcp_skill.id |
| `tool_id` | BIGINT | FK → mcp_my_tool.id |
| `sort_order` | INT | 排序/调用顺序 |
| `is_required` | TINYINT | 是否必需 |
| `usage_hint` | VARCHAR(500) | LLM 提示：如何在此技能上下文中使用 |

---

## 三、技能市场（Skill Hub）

### 3.1 市场来源

技能市场支持多个外部来源：

| 来源 | 协议 | 说明 |
|------|------|------|
| **skills.sh** | URL 导入 | 通过技能页面 URL 直接安装 |
| **clawhub.ai** | URL 导入 | Claw Hub 市场 |
| **lobehub.com** | URL 导入 | LobeHub 市场 |
| **modelscope.cn** | URL 导入 | ModelScope 市场 |
| **github.com** | URL 导入 | GitHub 上的技能仓库 |
| **本地 .skill.zip** | 文件上传 | 内网/离线环境使用 |

URL 前缀白名单定义在 `constants/skill.ts` — `SUPPORTED_SKILL_URL_PREFIXES`。

### 3.2 市场安装流程

```
用户选择技能来源
    │
    ├── 外部 URL 市场
    │     └── 输入 URL → 校验前缀白名单
    │           └── 后端拉取技能包 → 解析 SKILL.md
    │                 └── 预览 → 确认安装
    │
    ├── 上传 .skill.zip
    │     └── 拖拽/选择文件 → 后端解包
    │           └── 预检验证
    │                 ├── SKILL.md 格式校验
    │                 ├── 依赖工具检查（工具是否存在于当前系统）
    │                 ├── 安全检查（脚本静态扫描）
    │                 └── 命名冲突检查
    │                       └── 冲突策略：skip/override/rename
    │                             └── 写入 DB + 文件系统
    │
    └── 内置技能（Builtin）
          └── 系统预定义的技能 → 多语言版本
                └── 导入到技能池
```

### 3.3 外部 URL 获取实现

```
GET /v1/skill/import/hub?url={marketUrl}
  → 后端通过 HttpClient 获取 SKILL.md
  → 解析 frontmatter + body
  → 返回预览（名称/描述/工具列表/冲突状态）
  → 用户确认 → POST /v1/skill/import/hub → 写入 DB
```

### 3.4 前端市场页面

Claw 前端（用户端）：
- `Settings/Market` — 市场浏览、安装（含 `SkillIcon` 组件显示各市场来源图标）
- `Settings/MySkills` — 已安装技能列表 + 市场入口 Tab
- `Agent/Skills/ImportHubModal` — 外部 Hub 导入弹窗

Admin 前端（管理端）：
- `SkillsPage` — Tab 切换：技能列表 / SkillHub 市场

---

## 四、技能安装与绑定（Install & Binding）

### 4.1 两层绑定架构

LiteKnow 采用**企业级 + 个人级**两层绑定模型：

```
┌─────────────────────────────────────────────────────┐
│                    企业租户                           │
│  ┌─────────────────────────────────────────────┐    │
│  │  企业级技能池（Enterprise Skills）              │    │
│  │  provenance=enterprise, user_id=0            │    │
│  │  由 Admin 管理，对全员生效                     │    │
│  └─────────────────────────────────────────────┘    │
│                                                     │
│  ┌─────────┐  ┌─────────┐  ┌─────────┐             │
│  │ 用户 A   │  │ 用户 B   │  │ 用户 C   │             │
│  ├─────────┤  ├─────────┤  ├─────────┤             │
│  │ 企业级A  │  │ 企业级A  │  │ 企业级A  │             │
│  │ 企业级B  │  │ 企业级B  │  │ 企业级B  │             │
│  │ 个人级C  │  │         │  │ 个人级D  │             │
│  └─────────┘  └─────────┘  └─────────┘             │
│                                                     │
│  个人级可覆盖企业级配置（JSON Merge Patch）            │
└─────────────────────────────────────────────────────┘
```

### 4.2 安装 API

| 端点 | 说明 |
|------|------|
| `POST /skill/install/enterprise` | 管理员：安装到企业级（全员生效） |
| `POST /skill/install/personal` | 用户：安装到个人（仅自己可见） |
| `DELETE /skill/install/{id}` | 卸载 |
| `PATCH /skill/install/{id}/config` | 更新配置 |
| `GET /skill/install/enterprise` | 列表：企业级已安装 |
| `GET /skill/install/personal` | 列表：个人级已安装 |
| `GET /skill/install/effective` | 合并生效列表（企业+个人，去重+合并） |

### 4.3 生效技能合并逻辑

```java
// SkillBindingService.getEffectiveSkills(userId)
// 1. 查询企业级绑定（user_id=0）
// 2. 查询个人级绑定（user_id=当前用户）
// 3. 企业级 + 个人级 UNION（按 skill_id 去重）
// 4. 若同时存在：个人级 config_json 以 JSON Merge Patch 覆盖企业级
// 5. 标记 removable = true/false（企业级不可由用户卸载）
// 6. 返回合并后的 EffectiveSkill 列表
```

### 4.4 个人→企业升级审批流程

```
用户在 Claw 端安装个人级技能
    └── 若希望全员可用 → 提交升级申请（submitReview）
          └── 写入 mcp_skill_install_log (action=submit_review, status=pending)
                └── Admin 在"技能升级审核"页面看到申请
                      ├── 批准 → 创建 enterprise 级绑定 → 全员生效
                      └── 驳回 → 记录审批意见
```

---

## 五、技能运行时（Runtime）

### 5.1 运行时注入流程

```
LLM 对话请求
    │
    ├── ① SkillManager.getEffectiveSkills(userId)
    │     ├── 查询企业级 + 个人级绑定（去重合并）
    │     ├── 过滤 disabled 的技能
    │     └── 返回 (skillId, config) 列表
    │
    ├── ② SkillLoader.loadDefs(skillIds)
    │     └── 批量加载技能定义 + 关联工具
    │           └── 构建 SkillDef(skill, toolBindings, tools) 对象
    │
    ├── ③ 构建 LLM Prompt Prefix
    │     └── SkillManager 注入技能提示到 system prompt：
    │           "你有以下技能可用：\n
    │            ## 文档导出（document_exporter）
    │            场景：当用户需要导出文档时...
    │            可用工具：export_docx, export_pdf..."
    │
    ├── ④ LLM 根据上下文选择技能和工具
    │     └── 调用 McpToolEngine.callTool(toolName, args)
    │
    └── ⑤ 工具调用后
          ├── 记录调用统计（McpSkillService.recordCall）
          └── 触发审批检查（McpApprovalEngine）
```

### 5.2 技能与系统核心技能

```
SkillManager 特殊处理：
├── system.core 技能 — 始终可用，不可卸载
│     └── 提供系统级工具（知识库检索、上下文获取等）
└── 普通技能 — 按绑定列表加载
```

### 5.3 资源文件结构

```
data/skills/
└── {skill_id}/
    ├── SKILL.md                      # 技能完整定义
    ├── scripts/                      # 可执行脚本（可选）
    │   ├── pre_check.py
    │   ├── post_process.py
    │   └── requirements.txt
    ├── tools/                        # 内置工具定义（可选）
    ├── assets/                       # 静态资源（可选）
    │   └── icon.svg
    └── tests/                        # 测试用例（可选，质检用）
```

---

## 六、技能生命周期（Lifecycle）

### 6.1 状态机

```
                          ┌──────────┐
                  ┌──────│  draft   │◄──────┐
                  │      │  (草稿)   │       │
                  │      └────┬─────┘       │
                  │           │ 审批通过     │ 管理员恢复
                  │           ▼             │
                  │      ┌──────────┐       │
        撤回编辑    │      │published │       │
        (回到draft)│      │ (已发布)  │───────┤
                  │      └────┬─────┘       │
                  │           │ 闲置>30天    │
                  │           ▼             │
                  │      ┌──────────┐       │
                  │      │  stale   │───────┘
                  │      │ (过时)    │ 手动重启
                  │      └────┬─────┘
                  │           │ stale>90天
                  │           ▼
                  │      ┌──────────┐
                  └──────│ archived │
                         │ (归档)    │
                         └──────────┘
```

### 6.2 状态流转表

| 状态 | Agent 可见 | 可编辑 | 可执行 | 触发动作 |
|------|-----------|--------|--------|---------|
| `draft` | ❌ | ✅ | ❌ | 审批通过 → published |
| `published` | ✅ | ✅（创建新版） | ✅ | 闲置 > 30 天 → stale |
| `stale` | ⚠️ 告警 | ✅ | ⚠️ 确认后可用 | stale > 90 天 → archived |
| `archived` | ❌ | ❌ | ❌ | 管理员手动恢复 → draft |

### 6.3 Curator 后台守护

`SkillCurator` 每天凌晨 3:00 执行：

```
@Scheduled(cron = "0 0 3 * * ?")
def curatorRound():
    for skill in allPublished:
        if skill.pinned: continue  # 置顶保护

        # 1. 闲置检测：30 天未使用 → stale
        if idle > 30 days:
            snapshotBackup()       # 变更前自动备份
            setState("stale")
            notifyAdmin()

        # 2. 成功率检测：< 80% → 优化提醒
        if successRate < 80%:
            notifyAdmin()

        # 3. stale > 90 天 → archived
        if stale > 90 days:
            snapshotBackup()
            setState("archived")
            setArchiveReason("长期未使用自动归档")
```

### 6.4 版本管理

- 每次发布创建 `mcp_skill_version` 快照（完整 JSON）
- 回滚时从快照恢复 + 自动备份当前版本
- 版本号自增 INT（1, 2, 3...），足够标识迭代次序

---

## 七、管理端（Admin）

### 7.1 功能总览

| 页面 | 路由 | 功能 |
|------|------|------|
| 技能管理 | `/skill` | CRUD、分类筛选、发布/归档/回滚、工具绑定 |
| 技能市场 | `/skill` (Hub Tab) | 浏览外部市场、安装 |
| 技能升级审核 | `/skill-review` | 审批/驳回个人→企业升级申请 |
| 审批面板 | `/approval` | 工具调用审批待办列表 |
| 导入导出 | `/skill` (操作按钮) | .skill.zip 导入/导出 |

### 7.2 Admin 端操作能力

```
Admin 技能管理
├── 创建技能（手动创建/基于工具编排）
│   ├── 填写名称/描述/分类/标签
│   ├── 编辑 SKILL.md 内容（Markdown 含 YAML frontmatter）
│   ├── 选择关联工具（从 MCP 工具列表选取）
│   ├── 配置执行规则（审批级别/限流/超时）
│   └── 保存为草稿
│
├── 发布技能（审批通过 → published）
│   ├── 自动创建版本快照
│   └── 通知已绑定的 Agent
│
├── 编辑技能（已发布状态）
│   ├── 变更检测（仅描述/标签 → 直接更新；工具/规则 → 需审批）
│   └── 版本号 +1
│
├── 绑定工具
│   ├── 搜索可用工具
│   ├── 设置排序和必需标记
│   └── 配置使用提示（给 LLM 的上下文 hint）
│
├── 绑定到企业级
│   └── 广播到指定工作空间
│
├── 导入技能（.skill.zip / 外部 URL / 内置技能）
│   ├── 预检 → 冲突处理 → 写入
│   └── 状态默认为 draft，需审批后可用
│
├── 导出技能（→ .skill.zip）
│
├── 版本管理
│   ├── 查看版本历史
│   └── 回滚到指定版本
│
└── 生命周期管理
    ├── 手动标记 stale
    ├── 归档
    └── 从归档恢复
```

### 7.3 Admin 端数据库 DDL（技能池广播）

```sql
-- 技能池广播到工作空间（poolBroadcast 功能）
CREATE TABLE IF NOT EXISTS `mcp_skill_broadcast` (
    `id`          BIGINT       NOT NULL AUTO_INCREMENT,
    `skill_id`    BIGINT       NOT NULL COMMENT 'FK → mcp_skill.id',
    `workspace_id` BIGINT      NOT NULL COMMENT '目标工作空间 ID',
    `status`      VARCHAR(20)  DEFAULT 'pending' COMMENT 'pending/sent/failed',
    `created_by`  BIGINT       NOT NULL,
    `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_skill_workspace` (`skill_id`, `workspace_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='技能池广播记录表';
```

---

## 八、终端用户端（Claw User）

### 8.1 我的技能（MySkills）

用户端核心页面 — `Settings/MySkills`：

```
┌──────────────────────────────────────────────────────┐
│  ⚡ 我的技能                                           │
│                                                       │
│  ┌─ Tab: 已安装 ─────────────────────────────────┐    │
│  │                                                  │    │
│  │  文档处理工具        来源：企业      [卸载] [配置] │    │
│  │  知识库检索          来源：个人      [卸载]       │    │
│  │  ...                                             │    │
│  │                                                  │    │
│  │  展示信息：                                      │    │
│  │  - 技能名称 + 分类图标                            │    │
│  │  - provenanc 标签（企业/个人/内置）                │    │
│  │  - 启用/禁用开关                                  │    │
│  │  - 来源标签 + 安装时间                            │    │
│  └──────────────────────────────────────────────────┘    │
│                                                       │
│  ┌─ Tab: 技能市场 ───────────────────────────────┐    │
│  │  搜索 / 分类浏览 / 来源筛选                     │    │
│  │  格式：[图标] 技能名 | 来源 | 安装量 | [安装]    │    │
│  └──────────────────────────────────────────────────┘    │
│                                                       │
│  [+] 从文件安装（.skill.zip 拖拽上传）                   │
└──────────────────────────────────────────────────────┘
```

### 8.2 技能市场页面（Market）

用户可浏览和安装来自多个市场的技能：

```
┌──────────────────────────────────────────────────────┐
│  技能市场                                              │
│                                                       │
│  ┌─ 筛选栏 ────────────────────────────────────┐     │
│  │  搜索: [___________]  来源: [全部 ▼]         │     │
│  └──────────────────────────────────────────────────┘     │
│                                                       │
│  ┌─ 技能列表 ─────────────────────────────────┐     │
│  │                                              │     │
│  │  [图标] 标书评审助手                         │     │
│  │         自动评估标书的完整性和合规性            │     │
│  │         来源: ClawHub  安装: 1.2k  评分: ★4.5 │     │
│  │                                    [安装]     │     │
│  │                                              │     │
│  │  [图标] 周报生成器                           │     │
│  │         自动汇总本周工作数据生成周报            │     │
│  │         来源: ModelScope  安装: 856  评分: ★4.2│     │
│  │                                    [安装]     │     │
│  └──────────────────────────────────────────────────┘     │
└──────────────────────────────────────────────────────┘
```

### 8.3 用户端操作能力

```
Claw 用户技能操作
├── 查看已安装技能（企业级 + 个人级合并展示）
│   ├── 企业级技能显示来源标签（不可卸载）
│   ├── 个人级技能可卸载
│   └── 查看技能详情（描述/工具列表/版本）
│
├── 安装技能
│   ├── 从市场安装（外部 Hub / .skill.zip）
│   │   ├── 输入 URL → 预览 → 确认安装（个人级）
│   │   └── 上传文件 → 预检 → 确认导入（个人级）
│   ├── 从技能池安装（运维已导入企业池的技能）
│   └── 内置技能 → 快速启用
│
├── 提交升级申请（个人→企业）
│   └── 提交后 Admin 端审核
│
├── 技能配置
│   ├── 启用/禁用
│   └── 个人级配置覆盖（JSON Merge Patch）
│
└── 卸载个人级技能
```

### 8.4 路由与菜单

```
路由: /my-skills → MySkillsPage
菜单: 注册在 builtinMenu.ts → core.my-skills
路由定义: builtinRoutes.tsx → /my-skills → MySkillsPage
```

---

## 九、技能包格式与分发

### 9.1 .skill.zip 包结构

```
my-skill.skill.zip
├── SKILL.md                       # 技能定义（必选，YAML frontmatter + Markdown）
│
├── metadata.json                  # 结构化元数据（必选，含 name/displayName/description/category/promptHint/tools）
│
├── scripts/                       # 可执行脚本（可选）
│   ├── pre_check.py
│   └── post_process.py
│
├── tools/                         # 内置工具定义（可选）
│   └── my_tool.yaml
│
├── assets/                        # 静态资源（可选）
│   └── icon.svg
│
└── tests/                         # 测试用例（可选）
    └── test_case_1.json
```

### 9.2 SKILL.md 规范

```markdown
---
name: document_exporter
display_name: 文档导出
version: 1.0.0
category: export
icon: file-text
provenance: manual
state: published
tags:
  - export
  - docx
  - approval
execution_rules:
  requires_approval: true
  max_calls_per_session: 5
  timeout_ms: 120000
permissions:
  network: false
  filesystem: true
---

## Description

将内容导出为 Word 或 PDF 格式。导出的文档将作为正式交付件...

## Prompt Hint

当用户需要将内容保存为文件时，使用此 Skill...

## Tools

| Tool | Required | Sort | Usage |
|------|----------|------|-------|
| export_docx | true | 1 | 导出 Word 格式 |
| export_pdf | false | 2 | 导出 PDF 格式 |
```

### 9.3 导出流程

```
GET /v1/skill/{id}/export
    │
    ├── ① SkillMarkdownRenderer.render(skill) → SKILL.md
    ├── ② 生成 metadata.json（从实体字段序列化）
    ├── ③ 读取 data/skills/{id}/ 下的 scripts/tools/assets
    ├── ④ 组装 ZIP（SKILL.md + metadata.json + 文件）
    └── ⑤ 返回 Stream（Content-Disposition: attachment; filename="xxx.skill.zip"）
```

### 9.4 导入流程

```
POST /v1/skill/import (MultipartFile + conflictStrategy)
    │
    ├── ① SkillPackageUnpacker.unpack() → SKILL.md + metadata.json
    ├── ② SkillPackageValidator.validate()
    │     ├── metadata.json 必填字段（name/displayName/description/category）
    │     ├── name 格式（字母开头 + 字母数字下划线连字符）
    │     └── 依赖的工具是否存在
    │
    ├── ③ 冲突检测
    │     ├── name 是否已存在 → skip/override/rename
    │     └── 工具缺失 → warning（允许继续）
    │
    ├── ④ 写入
    │     ├── mcp_skill 表（version=1, state=draft）
    │     ├── mcp_skill_tool 表（映射到当前系统的 tool_id）
    │     ├── data/skills/{newId}/ 文件系统
    │     └── 安装脚本依赖
    │
    └── ⑤ 返回导入结果（success/message/issues/skillId）
```

---

## 十、安全与审批

### 10.1 三级审批体系

| 级别 | 标识 | 行为 |
|------|------|------|
| `NONE` | 无前缀 | 直接执行，无需审批 |
| `NOTIFY` | 工具描述含 ⚠️ | 执行后通知管理员 |
| `APPROVE` | `need_approval__` 前缀 | 创建审批待办，等待批准后才执行 |

### 10.2 审批流程时序

```
用户提问 → LLM 调用工具
    │
    └── McpToolEngine.callTool()
          │
          ├── 检查工具名是否含 need_approval__ 前缀
          │     └── McpToolEngine.resolvePrefixedToolName()
          │
          ├── [需要审批] → McpApprovalEngine.createApproval()
          │     ├── 写入 mcp_approval 表（status=pending）
          │     ├── WebSocket 推送审批通知 → 审批人
          │     └── 返回 PENDING_APPROVAL 状态（含 approval_id）
          │           └── Agent 轮询等待/返回等待提示给用户
          │                 └── 审批人操作
          │                       ├── 批准 → McpApprovalEngine.approve()
          │                       │     └── Agent 继续执行
          │                       └── 拒绝 → McpApprovalEngine.reject()
          │                             └── Agent 向用户说明被拒绝
          │
          └── [无需审批] → 直接执行 MCP 工具
```

### 10.3 安全扫描

Skill 安全扫描器（Settings/Security/SkillScannerSection）：

| 模式 | 行为 |
|------|------|
| `block` | 禁止安装含安全风险的技能 |
| `warn` | 安装时告警，用户确认后可继续 |
| `off` | 关闭扫描 |

扫描内容：
- SKILL.md 中的脚本执行声明
- permissions.network 是否开启
- 依赖的工具是否涉及危险操作（delete/drop/exec/shell/write）

### 10.4 安全配置

```yaml
liteknow:
  skill:
    security:
      scanner:
        mode: warn                  # block/warn/off
        risky_tool_patterns:        # 风险工具名模式
          - "delete"
          - "drop"
          - "exec"
          - "shell"
          - "write"
      sandbox:
        memory_limit_mb: 256
        cpu_limit: 1
        network_default_deny: true  # 默认禁止网络访问
        script_timeout_ms: 30000
```

---

## 十一、质检与自迭代

### 11.1 质量评测（Skill Eval）

```sql
-- mcp_skill_eval: 每次评测记录
CREATE TABLE IF NOT EXISTS mcp_skill_eval (
    id                BIGINT PRIMARY KEY AUTO_INCREMENT,
    skill_id          BIGINT NOT NULL,
    eval_type         VARCHAR(20) NOT NULL COMMENT 'periodic/manual/agent',
    accuracy_score    DECIMAL(5,2) COMMENT '准确度 0-100',
    completeness_score DECIMAL(5,2) COMMENT '完整度 0-100',
    relevance_score   DECIMAL(5,2) COMMENT '相关度 0-100',
    efficiency_score  DECIMAL(5,2) COMMENT '效率 0-100',
    overall_score     DECIMAL(5,2) COMMENT '综合得分',
    issues            JSON COMMENT '[{type, description, severity}]',
    suggestions       TEXT COMMENT '优化建议',
    eval_context      TEXT COMMENT '评测上下文',
    evaluated_by      BIGINT COMMENT '评测人',
    created_at        DATETIME,
    INDEX idx_skill(skill_id),
    INDEX idx_score(overall_score)
);
```

### 11.2 自动发现（Auto Discovery）

Agent 会话完成后，`SkillAutoDiscoveryTrigger` 检测以下模式：

| 触发条件 | 条件 | 动作 |
|---------|------|------|
| 复杂任务 | 成功调用 5+ 工具无报错 | 生成 Skill 草案 |
| 重复模式 | 同一序列被 3+ 用户使用 | 生成 Skill 草案 |
| 用户反馈 | 用户正面反馈 | 生成 Skill 草案 |
| 显式保存 | 用户要求"记住这个流程" | 生成 Skill 草案 |

自动发现流程：

```
Agent 会话完成
    │
    ├── SkillAutoDiscoveryTrigger.afterAgentCompletion()
    │     ├── 检查触发条件
    │     ├── 无匹配 → 返回
    │     └── 有匹配 → 异步生成草案
    │
    └── 异步流程
          ├── 调用 LLM 分析工具序列
          ├── LLM 生成 Skill 名称/描述/prompt_hint/tags
          ├── 创建 mcp_skill (state=draft, provenance=agent)
          ├── 创建 mcp_skill_tool 关联
          ├── 写入 mcp_skill_auto_discovery 日志
          └── 推送通知："新 Skill 草案待审批"
```

### 11.3 自迭代闭环

```
质检评分 < 60 分
    │
    ├── 标记技能为"需优化"
    ├── 通知管理员
    ├── 管理员更新 Prompt/规则/工具
    ├── 复测 → 评分提升
    └── 迭代记录沉淀到 mcp_skill_eval

Agent 自动发现新模式
    │
    ├── 生成 Skill 草案
    ├── 审批通过 → published
    ├── 使用数据回写 → stats 更新
    └── Curator 持续监控健康度
```

---

## 十二、实施路线图

### 实现状态说明

> 以下分为三个维度评估：
> **组件** — 代码文件是否存在且功能完整
> **集成** — 组件是否被上游调用方接入
> **终端** — 用户能否通过 UI 完整使用该功能

### 数据层（Entity + Mapper）

| 模块 | 组件 | 集成 | 文件 | 说明 |
|------|------|------|------|------|
| McpSkill | ✅ | — | `model/entity/McpSkill.java` | 完整 |
| McpSkillBinding | ✅ | — | `model/entity/McpSkillBinding.java` | 完整 |
| McpSkillTool | ✅ | — | `model/entity/McpSkillTool.java` | 完整 |
| McpSkillVersion | ✅ | — | `model/entity/McpSkillVersion.java` | 完整 |
| McpSkillStats | ✅ | — | `model/entity/McpSkillStats.java` | 完整，含 `getSuccessRate()` |
| McpSkillEval | ✅ | — | `model/entity/McpSkillEval.java` | 完整 |
| McpSkillAutoDiscovery | ✅ | — | `model/entity/McpSkillAutoDiscovery.java` | 完整 |
| McpSkillInstallLog | ✅ | — | `model/entity/McpSkillInstallLog.java` | 完整 |
| McpApproval | ✅ | — | `model/entity/McpApproval.java` | 完整 |
| 全部 Mapper 接口 | ✅ | — | `mapper/*.java` | BaseMapper + 自定义查询 |

### 服务层（Service）

| 模块 | 组件 | 集成 | 说明 |
|------|------|------|------|
| McpSkillService + Impl | ✅ | ✅ Controller 调用 | CRUD、状态管理、版本、工具绑定、统计记录 |
| SkillBindingService + Impl | ✅ | ✅ Controller 调用 | install/uninstall/config/review，个人配额10个，enterprise/personal合并 |
| McpApprovalService | ✅ | ⚠️ 无上游调用方 | 基本 CRUD，未集成到 McpToolEngine |
| SkillPackageService | ✅ | ✅ Controller 调用 | export/import/preview 编排 |

### 运行时引擎（Harness）

| 模块 | 组件 | 集成 | 说明 |
|------|------|------|------|
| **SkillManager** | ✅ | ⚠️ 部分集成 | `getSystemCoreToolIds()` 在 McpToolEngine 使用；`buildSkillPrompt()` 存在但**未被任何 LLM prompt 组装方调用** |
| **SkillLoader** | ✅ | ✅ 被 SkillManager 使用 | `loadById/loadByName/loadAllPublished` → SkillDef |
| **SkillCurator** | ✅ | ✅ Scheduled | 每日凌晨3点执行 idle/stale/archive 轮转，snapshot backup |
| **SkillAutoDiscoveryTrigger** | ✅ | ❌ 未被触发 | `afterAgentCompletion()` 方法完整（含 LLM 草案生成），但**没有地方调用它** |
| **McpApprovalEngine** | ✅ | ❌ 未被集成 | `needsApproval()/requestApproval()/waitForApproval()` 完整，但 **McpToolEngine 未调用** |
| **QualityInspectionOrchestrator** | ✅ | ❌ 未被集成 | `onRecallTestCompleted()` 完整，但无测试管道触发 |
| **ToolRecommender** | ✅ | ❌ 未被集成 | 关键词评分+高频补全，但未被 Agent 管道调用 |
| **SkillMarkdownRenderer** | ✅ | ✅ 被 Packer 调用 | render(skill, tools) → SKILL.md 文本 |
| **SkillScriptRunner** | ✅ | ⚠️ 有沙箱支持 | ProcessBuilder 执行外部脚本，依赖 mcp-pyhost/mcp-jhost |
| **ScriptInput** | ✅ | — | 脚本入参数据模型 |

### 包管理（Package）

| 模块 | 组件 | 集成 | 说明 |
|------|------|------|------|
| SkillPackagePacker | ✅ | ✅ | DB → ZIP（SKILL.md + metadata.json） |
| SkillPackageUnpacker | ✅ | ✅ | ZIP → DB + 文件系统，支持 skip/override/rename |
| SkillPackageValidator | ✅ | ✅ | 必填字段/name格式/工具依赖检查 |
| SkillPackageController | ✅ | ✅ REST API | GET export / POST import / POST preview |
| SkillImportResult/Preview | ✅ | — | DTO 记录 |

### 前端 — Claw 终端用户

| 页面 | 组件 | 集成 | 说明 |
|------|------|------|------|
| `MySkills/index.tsx` | ✅ | ✅ 真实 API 调用 | 已安装/市场双 Tab，安装/卸载/升级审核/上传 ZIP/从对话创建 |
| `UploadSkillModal.tsx` | ✅ | ✅ | ZIP 拖拽上传弹窗 |
| `Agent/Skills/index.tsx` | ✅ | ⚠️ 需验证 | 技能管理 CRUD，含导入Hub/上传/池传输 |
| `Agent/Skills/ImportHubModal` | ✅ | ⚠️ 需验证 | 外部市场 URL 导入弹窗 |
| `Agent/Skills/PoolTransferModal` | ✅ | ⚠️ 需验证 | 技能池上传/下载弹窗 |
| `Agent/Skills/SkillDrawer` | ✅ | ⚠️ 需验证 | 技能创建/编辑抽屉含 AI 优化 |
| `Settings/SkillPool/index.tsx` | ✅ | ⚠️ 需验证 | 企业技能池管理 |
| `Settings/Market/DetailDrawer` | ✅ | ⚠️ 需验证 | 市场技能详情 |
| `Settings/Market/ResultCard` | ✅ | ⚠️ 需验证 | 安装结果卡片 |
| `Settings/Market/QueueItem` | ✅ | ⚠️ 需验证 | 安装队列项 |

### 前端 — Admin 管理端

| 页面 | 组件 | 集成 | 说明 |
|------|------|------|------|
| `SkillsPage.tsx` | ✅ | ⚠️ 需验证 | 技能 CRUD + SkillHub Tab + .skill.zip 导入导出 |
| `SkillReviewPage.tsx` | ✅ | ⚠️ 需验证 | 个人→企业升级审核 |

### 集成断点明细（关键）

| # | 断点 | 影响 | 文件 |
|---|------|------|------|
| 1 | `buildSkillPrompt()` 未被 LLM prompt 组装方调用 | **技能提示不注入** → LLM 不知道有哪些技能可用 | `SkillManager.java:107` |
| 2 | `McpApprovalEngine` 未被 `McpToolEngine.callTool()` 调用 | **审批流不生效** → 需审批的工具直接执行 | `McpApprovalEngine.java` → `McpToolEngine.java` |
| 3 | `SkillAutoDiscoveryTrigger.afterAgentCompletion()` 未被任何会话完成回调触发 | **自动发现不生效** → 不会自动生成技能草案 | `SkillAutoDiscoveryTrigger.java:36` |
| 4 | `QualityInspectionOrchestrator` 无触发管道 | **质检不执行** → 无评分无自迭代 | `QualityInspectionOrchestrator.java` |
| 5 | `ToolRecommender` 未被 Agent prompt 组装方调用 | **工具推荐不生效** → LLM 看到全部平铺工具 | `ToolRecommender.java` |
| 6 | 前端各页面（Agent/Skills, SkillPool, Market）实际 API 通路未验证 | **前端可能无法正常使用** | 多个前端文件 |

### 修复优先级

| 优先级 | 任务 | 影响面 | 预计工作量 |
|--------|------|--------|-----------|
| **P0** | 将 `buildSkillPrompt()` 集成到 LLM system prompt 组装流程 | LLM 看不到技能上下文 | 0.5天 |
| **P0** | 在 `McpToolEngine.callTool()` 中插入 `McpApprovalEngine` 审批检查 | 审批流失效 | 0.5天 |
| **P1** | 在 Agent 会话完成回调中调用 `SkillAutoDiscoveryTrigger.afterAgentCompletion()` | 自动发现不生效 | 0.5天 |
| **P1** | 验证并修复 Agent/Skills 前端页面的 API 通路 | 管理端技能 CRUD 不可用 | 1天 |
| **P2** | 接入 `ToolRecommender` 到 Agent prompt 组装 | 工具推荐不生效 | 1天 |
| **P2** | 触发 `QualityInspectionOrchestrator` 的测试管道 | 质检闭环不完整 | 2天 |
| **P2** | 验证 SkillPool/Market 前端页面的 API 通路 | 用户端功能不完整 | 1天 |

### 待增强功能

| 模块 | 优先级 | 说明 |
|------|--------|------|
| 技能依赖管理 | P2 | 技能间依赖关系（skill A → skill B） |
| 批量安装队列 | P2 | 市场批量安装时的队列状态追踪 |
| 技能版本对比 | P2 | 版本间 SKILL.md diff 可视化 |
| 技能评分/评论 | P2 | 用户对已安装技能打分评价 |
| 技能推荐算法 | P2 | 基于用户角色+使用历史的个性化推荐 |
| 技能分类体系 | P2 | 多级分类树 + 动态分类 |
| 离线市场同步 | P3 | 定期缓存外部市场技能列表到本地 |
| 技能使用报告 | P3 | 按用户/租户的技能使用分析报表 |
| 跨环境迁移 | P3 | 整租户技能包迁移工具 |

---

## 附录：配置参考

```yaml
liteknow:
  skill:
    enabled: true

    # 导入导出
    package:
      storage-path: data/skills
      max-file-size: 50MB
      allowed-runtimes: python,nodejs

    # 生命周期
    lifecycle:
      idle-threshold-days: 30          # 闲置天数 → stale
      stale-archive-days: 90           # stale 天数 → archive
      low-success-rate: 80.0           # 成功率阈值
      curator-cron: "0 0 3 * * ?"      # curator 执行时间

    # 自动发现
    auto-discovery:
      enabled: true
      complex-task-min-tools: 5        # 复杂任务最少工具数
      repeat-pattern-min-count: 3      # 重复模式检测阈值

    # 安全
    security:
      scanner-mode: warn
      risky-tool-patterns:
        - "delete"
        - "drop"
        - "exec"
        - "shell"
        - "write"
      sandbox:
        memory-limit-mb: 256
        cpu-limit: 1
        network-default-deny: true
        script-timeout-ms: 30000

    # 安装
    install:
      max-personal-skills: 10          # 用户最多安装个人技能数
      default-conflict-strategy: skip  # 导入冲突默认策略
```
