# Claw 技能市场架构方案

> 面向 LiteClaw 用户的 Skill 安装机制 —— 用户按需安装技能完成任务，无需感知底层专家/专家团。

**关联文档**：`01-Claw智能路由架构方案.md`、`02-Skill落地方案（可开发交付版）.md`

---

## 目录

1. [问题分析](#一问题分析)
2. [设计目标](#二设计目标)
3. [两级模型](#三两极模型)
4. [覆盖规则](#四覆盖规则)
5. [小莱的特殊位置](#五小莱的特殊位置)
6. [数据模型](#六数据模型)
7. [SkillManager 运行时合并](#七skillmanager-运行时合并)
8. [API 设计](#八api-设计)
9. [前端 UI 设计](#九前端-ui-设计)
10. [安装流程](#十安装流程)
11. [迁移路径](#十一迁移路径)

---

## 一、问题分析

### 1.1 现状

现有 `mcp_agent_skill` 表将 Skill 绑定到单个 Agent（ai_employee），技能是"装给某个专家"的。用户在 LiteClaw 中使用能力时，需要理解底层有哪些专家、该找谁。

### 1.2 核心矛盾

| 视角 | 现状 | 问题 |
|------|------|------|
| **用户** | 想用某个能力（翻译、分析PDF），需知道该找哪个专家 | 用户应只需安装技能，claw 自动路由到最合适的专家/专家团 |
| **平台管理员** | 想装一个"企业知识库"让全员能用 | 只能逐个给每个专家安装，重复劳动 |
| **用户个性化** | 想在工作台加一个个人工具 | 无法自主安装，技能都是绑定到专家而非用户 |
| **小莱** | 默认助手，没有技能绑定入口 | 只能硬编码，无法通过市场获得轻量能力 |

### 1.3 两个关键问题

1. **技能为谁而装** —— 技能应代表"用户具备的能力"，而非"某个专家的工具"。装技能是用户的事，路由分发是 claw 的事
2. **企业统一 vs 个人自主** —— 企业统一配置的能力和用户自装的能力如何共存

---

## 二、设计目标

| 原则 | 说明 |
|------|------|
| **用户无感路由** | 用户在 LiteClaw 安装技能后直接使用，不感知底层是哪个专家/专家团在处理。Claw 路由根据技能匹配自动分发 |
| **一次安装，能力加持** | 企业级技能装一次，所有用户自动获得该能力。Claw 在收到用户请求后，路由到具备该技能的专家/专家团执行 |
| **用户自主优先** | 用户可自装技能覆盖企业配置，个性化自己的工作台 |
| **小莱即接线员** | 小莱是默认入口，接收用户请求后根据技能匹配路由到对应专家，不自作主张处理专业任务 |
| **技能为用户服务** | 技能绑定到用户，而非绑定到专家。底层专家/专家团由 claw 路由调度，对用户透明 |

---

## 三、两级模型

### 3.1 模型定义

技能是"用户具备的能力"——用户安装技能后，Claw 路由自动将请求分发到最合适的专家/专家团执行。

```
类型        绑定目标                  谁来装                   示例
────────────────────────────────────────────────────────────────────
🏢 enterprise  全体专家 + 小莱           平台管理员               "企业知识库查询"
👤 personal    仅自己                   用户本人                 "个人翻译助手"
```

### 3.2 两级模型在 Claw 架构中的位置

```
┌─────────────────────────────────────────────────────────┐
│                    技能市场 (Skill Marketplace)           │
│  ┌──────────────────┐  ┌──────────────────┐              │
│  │  企业级 skill    │  │  个人 skill      │              │
│  └────────┬─────────┘  └────────┬─────────┘              │
│           │                     │                         │
└───────────┼─────────────────────┼─────────────────────────┘
            │                     │
            ▼                     ▼
┌─────────────────────────────────────────────────────────┐
│                     Claw 运行时                           │
│                                                          │
│  ┌──────────────────┐    ┌────────────────────────┐     │
│  │  小莱 (DEFAULT)  │    │  用户 A               │     │
│  │  ──────────────  │    │  ─────────────────    │     │
│  │  enterprise ①    │    │  enterprise ①         │     │
│  │  enterprise ②    │    │  personal ③ (覆盖 ①) │     │
│  └──────────────────┘    └────────────────────────┘     │
│                                                          │
│  ┌──────────────────┐                                    │
│  │  用户 B          │                                    │
│  │  ──────────────  │                                    │
│  │  enterprise ①    │                                    │
│  │  enterprise ②    │                                    │
│  └──────────────────┘                                    │
└─────────────────────────────────────────────────────────┘
```

> **技能与路由的关系**：技能绑定到"用户"而非"专家"。当用户 A 向小莱发起请求时，Claw 根据请求内容匹配技能 → 找到具备该技能的专家/专家团 → 路由分发执行。用户 A 只需要知道"我装了 PDF 解析技能"，不需要知道是哪个专家在处理。

### 3.3 各类型语义

**🏢 企业级（enterprise）**：
- 绑定到平台本身，不指向特定用户
- 所有专家（包括后续新建的）自动获得
- 小莱自动获得
- 适合：企业级基础设施类技能（知识库、审批、通知）

**👤 个人（personal）**：
- 绑定到单个用户，仅自己可见
- 优先级最高，可覆盖同名企业技能
- 适合：个人发现的有用工具、个性化配置
- 可将自装 skill 提交审核，申请升级为企业级

---

## 四、覆盖规则

### 4.1 优先级

```
personal（最高）> enterprise（最低）
```

同名 Skill（按 `skill_id` 判定）以用户自装为准：

```
示例1：个人覆盖企业
  企业装了 "PDF解析" (config: 需审批)
  用户自装了 "PDF解析" (config: 无需审批)
  → 该用户最终 config = 无需审批（个人覆盖企业）

示例2：企业兜底
  企业装了 "PDF解析" (config: 需审批)
  用户未自装
  → 该用户最终 config = 需审批（企业兜底）

示例3：企业无配置
  企业未装 "PDF解析"
  用户自装了 "PDF解析" (config: 无需审批)
  → 该用户最终 config = 无需审批（个人独立使用）
```

### 4.2 完整解析规则

```
对给定的 userId，求有效 skill 列表:

1. 收集
   enterpriseSkills = provenance=enterprise 的所有启用的 skill
   personalSkills   = provenance=personal AND user_id=userId 的 skill

2. 去重
   以 skill_id 为 key，优先级: personal > enterprise
   personal 覆盖 enterprise

3. 合并 config
   如果 personal 绑定的 config_json 为 null/empty
   → 取 enterprise 的 config 当作默认值
```

```java
public List<EffectiveSkill> getEffectiveSkills(Long userId) {
    // 1. 收集
    List<SkillBinding> enterprise = bindingMapper.selectEnterprise();
    List<SkillBinding> personal   = bindingMapper.selectPersonalByUserId(userId);

    // 2. 按 skillId 合并（从低到高遍历，后覆盖前）
    Map<Long, SkillBinding> merged = new LinkedHashMap<>();
    for (SkillBinding b : concat(enterprise, personal)) {
        merged.put(b.getSkillId(), b);
    }

    // 3. 加载 skill 详情
    return loadSkills(merged.values());
}
```

### 4.3 config_json 合并规则

`config_json` 中的字段支持**局部覆盖**（JSON Merge Patch，RFC 7386）：

```json
// enterprise config
{ "approval": "none", "rate_limit": 100, "timeout_ms": 30000 }

// personal config（只覆盖 approval）
{ "approval": "require_approval" }

// 最终效果：合并
{ "approval": "require_approval", "rate_limit": 100, "timeout_ms": 30000 }
```

---

## 五、小莱的特殊位置

### 5.1 小莱的单一角色

小莱（`ai_employee WHERE code='DEFAULT'`）在技能体系中是**接线员**：

| 角色 | 说明 | 效果 |
|------|------|------|
| **接线员/助理** | 用户所有请求先到小莱，小莱做意图识别→技能匹配→转发 | 小莱根据用户请求匹配 enterprise/personal skill，路由到对应专家接手处理 |
| **路由入口** | 企业级 skill 作为路由匹配的依据 | 小莱不自作主张完成任务，仅做分发和转交 |

### 5.2 小莱的决策逻辑

小莱只做**分发和转交**，不直接执行任何技能：

```
用户向小莱发起请求
  │
  ├→ 小莱进行意图识别，匹配技能（enterprise / personal）
  │     ├→ 匹配到 → 路由到具备该技能的专家/专家团
  │     │           专家接手对话，后续由专家直接与用户交互
  │     │           例：用户"分析这份PDF" → 匹配 pdf_parse skill
  │     │           → 路由到有该技能的文档分析专家
  │     │
  │     └→ 匹配到多个 → 根据优先级、负载等路由策略选择最合适的专家
  │
  └→ 未匹配任何 skill → 引导用户清晰描述需求，或转接人工
```

> 详细的路由策略（意图识别、专家选择、负载均衡、对话移交）见 `01-Claw智能路由架构方案.md`。

### 5.3 小莱的预装技能

小莱出厂自带以下系统 skill（不可卸载，由 `provenance=system` 标记）：

| Skill | 用途 | 来源 |
|-------|------|------|
| `system.greeting` | 问候、打招呼、闲聊 | 系统内置 |
| `system.platform_intro` | 介绍平台能力、推荐问题 | 系统内置 |
| `system.handoff` | 路由 handoff 告知生成 | 系统内置 |

这些系统 skill 不在市场中展示，也不占用安装配额。

---

## 六、数据模型

### 6.1 新表：mcp_skill_binding（替代 mcp_agent_skill）

将现有的 `mcp_agent_skill` 升级为企业/个人两级绑定表：

```sql
-- ============================================================
-- mcp_skill_binding: Skill 绑定表
-- 替代 mcp_agent_skill
-- provenance=enterprise: 企业级，所有用户 + 小莱自动获得
-- provenance=personal:   个人级，仅指定用户自己可见
-- ============================================================
CREATE TABLE IF NOT EXISTS `mcp_skill_binding` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `skill_id`        BIGINT       NOT NULL COMMENT 'FK → mcp_skill.id',
    `provenance`      VARCHAR(20)  NOT NULL COMMENT 'enterprise(企业级) / personal(个人)',
    `user_id`         BIGINT       DEFAULT NULL COMMENT '用户ID，personal 时必填，enterprise 时为 NULL',
    `config_json`     TEXT         DEFAULT NULL COMMENT '配置(JSON，支持局部覆盖)',
    `is_enabled`      TINYINT      DEFAULT 1 COMMENT '是否启用',
    `created_by`      BIGINT       DEFAULT NULL COMMENT '安装者用户ID',
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (`id`),
    -- 企业级：每个 skill 最多一条
    UNIQUE KEY `uk_enterprise_skill` (`skill_id`) WHERE provenance = 'enterprise',
    -- 个人级：每个用户每个 skill 最多一条
    UNIQUE KEY `uk_personal_skill` (`skill_id`, `user_id`) WHERE provenance = 'personal',
    KEY `idx_provenance` (`provenance`),
    KEY `idx_user` (`user_id`),
    KEY `idx_skill_id` (`skill_id`),
    CONSTRAINT `fk_binding_skill` FOREIGN KEY (`skill_id`) REFERENCES `mcp_skill`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Skill绑定表';
```

### 6.2 迁移兼容

```sql
-- 将现有 mcp_agent_skill 数据迁移到新表（存量均视为企业级）
INSERT INTO mcp_skill_binding (skill_id, provenance, user_id, config_json, is_enabled, created_at)
SELECT skill_id, 'enterprise', NULL, config_json, is_enabled, created_at
FROM mcp_agent_skill;

-- 旧表可下线
-- DROP TABLE IF EXISTS mcp_agent_skill;
```

### 6.3 mcp_skill 表新增字段

```sql
ALTER TABLE `mcp_skill`
  ADD COLUMN `global_default` TINYINT DEFAULT 0 COMMENT '是否默认安装到企业(1=新装平台时自动绑定 enterprise)',
  ADD COLUMN `install_count`  INT    DEFAULT 0 COMMENT '安装次数统计(企业+个人合计)',
  ADD INDEX `idx_global_default` (`global_default`);
```

### 6.4 Mapper 接口

```java
@Mapper
public interface McpSkillBindingMapper extends BaseMapper<McpSkillBinding> {

    /** 查询企业级绑定（所有用户共用） */
    List<McpSkillBinding> selectEnterprise();

    /** 查询用户的个人绑定 */
    List<McpSkillBinding> selectPersonalByUserId(@Param("userId") Long userId);

    /** 查询用户的所有有效绑定（企业 + 个人） */
    List<McpSkillBinding> selectEffectiveByUserId(@Param("userId") Long userId);
}
```

```xml
<!-- 企业级绑定：provenance=enterprise 且 user_id IS NULL -->
<select id="selectEnterprise" resultType="McpSkillBinding">
    SELECT * FROM mcp_skill_binding
    WHERE provenance = 'enterprise' AND is_enabled = 1
</select>

<!-- 个人绑定 -->
<select id="selectPersonalByUserId" resultType="McpSkillBinding">
    SELECT * FROM mcp_skill_binding
    WHERE provenance = 'personal' AND user_id = #{userId} AND is_enabled = 1
</select>

<!-- 有效绑定（合并用） -->
<select id="selectEffectiveByUserId" resultType="McpSkillBinding">
    SELECT * FROM mcp_skill_binding
    WHERE (provenance = 'enterprise' AND is_enabled = 1)
       OR (provenance = 'personal' AND user_id = #{userId} AND is_enabled = 1)
</select>
```

### 6.5 安装日志表（可选）

```sql
CREATE TABLE IF NOT EXISTS `mcp_skill_install_log` (
    `id`          BIGINT       NOT NULL AUTO_INCREMENT,
    `skill_id`    BIGINT       NOT NULL COMMENT 'FK → mcp_skill.id',
    `provenance`  VARCHAR(20)  NOT NULL COMMENT 'enterprise / personal',
    `user_id`     BIGINT       DEFAULT NULL COMMENT '用户ID',
    `action`      VARCHAR(20)  NOT NULL COMMENT 'install / uninstall / config_change / submit_review',
    `detail`      TEXT         DEFAULT NULL COMMENT '变更详情(JSON)',
    `operated_by` BIGINT       DEFAULT NULL COMMENT '操作人',
    `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_skill` (`skill_id`),
    KEY `idx_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Skill安装操作日志';
```

---

## 七、SkillManager 运行时合并

### 7.1 核心方法

改造 `SkillManager.listEffectiveToolsForUser(userId)`，使其不再只查单表，而是走两级合并：

```java
/**
 * 获取用户的有效工具列表（企业 + 个人合并）
 */
public List<Map<String, Object>> listEffectiveToolsForUser(Long userId) {
    List<EffectiveSkill> effectiveSkills = getEffectiveSkills(userId);
    if (effectiveSkills.isEmpty()) {
        return Collections.emptyList();
    }

    List<Map<String, Object>> result = new ArrayList<>();
    for (EffectiveSkill es : effectiveSkills) {
        // ... 现有 tool 展开逻辑 ...
    }
    return result;
}

/**
 * 两级合并：企业级 + 个人，个人覆盖企业
 */
public List<EffectiveSkill> getEffectiveSkills(Long userId) {
    // 1. 收集
    List<SkillBinding> enterprise = bindingMapper.selectEnterprise();
    List<SkillBinding> personal   = bindingMapper.selectPersonalByUserId(userId);

    // 2. 按 skillId 合并（从低到高遍历，后覆盖前）
    Map<Long, SkillBinding> merged = new LinkedHashMap<>();
    for (SkillBinding b : concat(enterprise, personal)) {
        merged.put(b.getSkillId(), b);
    }

    // 3. 加载 skill 详情
    return loadSkills(merged.values());
}
```

### 7.2 SkillToolRef

```java
public record SkillToolRef(
    Long skillId,
    Long toolId,
    boolean needApproval,
    String provenance,     // enterprise / personal
    String sourceLabel     // 展示用（"企业技能" / "个人技能"）
) {}
```

### 7.3 运行时性能

由于企业级绑定数量少（所有用户共用一份），查询非常简单，不需要额外缓存：

```java
// 企业级绑定缓存（全局，变化不频繁）
private final Cache<String, List<SkillBinding>> enterpriseCache = Caffeine.newBuilder()
    .expireAfterWrite(10, TimeUnit.SECONDS)
    .maximumSize(10)
    .build();

private List<SkillBinding> getEnterpriseSkills() {
    return enterpriseCache.get("enterprise", k -> bindingMapper.selectEnterprise());
}
```

---

## 八、API 设计

### 8.1 新增端点

#### POST /v1/skill/install — 安装技能

```json
{
  "skillId": 1,
  "provenance": "enterprise",   // enterprise(企业级) / personal(个人)
  "userId": null,               // personal 时必填
  "configJson": { "approval": "require_approval" }
}
```

响应：`Result<SkillBinding>`

#### DELETE /v1/skill/install/{bindingId} — 卸载技能

#### PUT /v1/skill/install/{bindingId}/config — 更新配置

```json
{
  "configJson": { "approval": "none" }
}
```

#### GET /v1/skill/installed — 查询安装列表

```json
{
  "provenance": "enterprise",   // 可选过滤
  "userId": 42                  // 可选过滤
}
```

响应：

```json
{
  "bindings": [
    { "id": 1, "skillId": 1, "skillName": "PDF解析", "provenance": "enterprise",
      "sourceLabel": "企业技能", "configJson": {}, "isEnabled": true },
    { "id": 2, "skillId": 2, "skillName": "翻译助手", "provenance": "personal",
      "sourceLabel": "个人技能", "configJson": {}, "isEnabled": true,
      "canSubmitForReview": true }
  ]
}
```

#### GET /v1/skill/install/effective/{userId} — 查询用户的有效技能（合并后）

返回两级合并后的最终结果：

```json
{
  "userId": 42,
  "skills": [
    { "skillId": 1, "name": "PDF解析", "provenance": "enterprise",
      "sourceLabel": "企业", "config": {}, "removable": false },
    { "skillId": 2, "name": "翻译助手", "provenance": "personal",
      "sourceLabel": "个人", "config": {}, "removable": true,
      "canSubmitForReview": true }
  ]
}
```

#### POST /v1/skill/install/submit-review — 提交个人技能审核

用户将个人 skill 提交给管理员审核，申请升级为企业级：

```json
{
  "bindingId": 123,
  "reason": "该翻译助手内置了公司专业术语库，建议推广全员使用"
}
```

审核流程：

```
用户提交 → 通知平台管理员 → 审批通过 → 新建 enterprise binding
                                       （personal 保留，用户仍有覆盖能力）
审批拒绝 → 退回原 binding，保留为 personal
```

响应：`Result<ApprovalRequest>`

### 8.2 端点变更

| 方法 | 路径 | 变更 |
|------|------|------|
| POST | `/v1/skill/{id}/agents/{agentId}` | **废弃**，改为 `/v1/skill/install` |
| DELETE | `/v1/skill/{id}/agents/{agentId}` | **废弃**，改为 `DELETE /v1/skill/install/{bindingId}` |
| GET | `/v1/skill/agent/{agentId}` | **保留兼容**，内部调用 `getEffectiveSkills()` |

### 8.3 权限

| 操作 | 谁可以 |
|------|--------|
| 安装 enterprise 级 | 平台管理员 |
| 安装 personal 级 | 用户本人（仅限自己的账号） |
| 卸载 enterprise 级 | 平台管理员 |
| 卸载 personal 级 | 用户本人 |
| 提交 personal→enterprise 审核 | 用户本人（仅限自己的个人绑定） |
| 审核 personal→enterprise 升级 | 平台管理员 |

---

## 九、前端 UI 设计

### 9.1 技能市场页面

```
┌─────────────────────────────────────────────────────────┐
│  技能市场                                    [我的技能] │
│                                                          │
│  ┌─ 搜索 ────────────────────────────────────────────┐  │
│  │  🔍 搜索技能...                              [分类 ▼] │
│  └───────────────────────────────────────────────────┘  │
│                                                          │
│  ┌─ 技能卡片 ─────────────────────────────────────────┐ │
│  │  📄 PDF解析                  ⭐ 已安装: 3 次       │ │
│  │  解析 PDF 文档内容，支持 OCR 和表格提取            │ │
│  │  分类: document             版本: v2.3             │ │
│  │                                                     │ │
│  │  [安装 ▼]                                          │ │
│  │  ├ 🏢 安装到企业（管理员可见）                     │ │
│  │  └ 👤 安装到我的工作台                             │ │
│  └────────────────────────────────────────────────────┘ │
│                                                          │
│  ┌─ 技能卡片 ─────────────────────────────────────────┐ │
│  │  ...                                               │ │
│  └────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────┘
```

### 9.2 用户工作台 — 技能管理

```
┌─ 我的工作台 ──────────────────────────────────────────┐
│                                                          │
│  ┌─ 企业技能 ────────────────────────────────────────┐ │
│  │  由管理员统一配置，全体用户可用                    │ │
│  │  ✅ PDF解析                企业           [查看]   │ │
│  │  ✅ 企业知识库查询          企业           [查看]   │ │
│  └────────────────────────────────────────────────────┘ │
│                                                          │
│  ┌─ 我的技能 ────────────────────────────────────────┐ │
│  │  个人自装，可覆盖同名企业技能                      │ │
│  │  ✅ 翻译助手    个人自装  [卸载]  [提交审核 ↑]    │ │
│  │  ⬜              [从市场安装]                      │ │
│  └────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────┘
```

---

## 十、安装流程

### 10.1 安装时序

```
User                              Marketplace                  BindingService            SkillManager
 │                                     │                            │                       │
 │  选择 skill + 类型(企业/个人)        │                            │                       │
 │────────────────────────────────────>│                            │                       │
 │                                     │                            │                       │
 │                                     │  校验权限                   │                       │
 │                                     │  校验合法性                 │                       │
 │                                     │                            │                       │
 │                                     │  需要审批？                │                       │
 │                                     │  ├─ 是 → 创建审批待办      │                       │
 │                                     │  │     等待审批完成         │                       │
 │                                     │  │                            │                       │
 │                                     │  └─ 否 → install()        │                       │
 │                                     │───────────────────────────>│                       │
 │                                     │                            │                       │
 │                                     │                            │  INSERT binding        │
 │                                     │                            │  写入安装日志          │
 │                                     │                            │                       │
 │                                     │                            │  清除缓存              │
 │                                     │                            │──────────────────────>│
 │                                     │                            │                       │
 │  ← 安装成功                         │                            │                       │
 │────────────────────────────────────>│                            │                       │
```

### 10.2 安装约束

| 类型 | 谁可安装 | 是否需要审批 | 上限 |
|------|---------|-------------|------|
| enterprise | 平台管理员 | 是 | 无 |
| personal | 用户本人 | 否 | 10/人（可配置） |

> **personal 上限独立**：用户自装与企业级各自计数，互不影响。默认 10/人。
>
> **同技能企业已装时**：用户仍可个人安装同名 skill，个人配置覆盖企业配置。若用户卸载个人绑定，企业配置自动补位。

### 10.3 卸载影响

| 卸载类型 | 影响 |
|---------|------|
| enterprise | 所有用户 + 小莱立即失去该 skill。若某用户有同名 personal 绑定，不受影响 |
| personal | 仅该用户失去。若同时有同名 enterprise 绑定，企业配置自动补位 |

### 10.4 个人技能提交审核流程

用户可将个人 skill 提交审核，申请升级为企业级供全员使用：

```
用户在"我的技能"中点击"提交审核"
  │
  ├→ 填写提交理由
  │
  ├→ 系统创建审批请求（对接审批引擎）
  │     └→ 通知平台管理员
  │
  ├→ 审批通过
  │     ├→ 新建 enterprise binding（skill + 企业级配置）
  │     ├→ 保留原有 personal binding（用户仍有覆盖能力）
  │     ├→ 写入安装日志（action = 'submit_review_approved'）
  │     └→ 通知用户："技能已升级为企业级，全员可用"
  │
  ├→ 审批拒绝
  │     ├→ binding 保持 personal
  │     ├→ 写入审核意见
  │     └→ 通知用户："审核未通过，原因：..."
  │
  └→ 用户可撤回审核申请（审核中状态）
```

---

## 十一、迁移路径

### Phase 1：数据层（1天）

| 任务 | 交付物 |
|------|--------|
| 建 `mcp_skill_binding` 表 + Entity + Mapper | SQL + Java |
| 编写迁移脚本（从 `mcp_agent_skill` 迁移，存量标记 `enterprise`） | SQL |
| `mcp_skill` 增加 `global_default` 字段 | SQL |

### Phase 2：SkillManager 改造（2天）

| 任务 | 交付物 |
|------|--------|
| 实现 `getEffectiveSkills()` 两级合并 | 代码 + 单元测试 |
| 实现 Mapper 查询 | Mapper XML |
| 升级 `listEffectiveToolsForUser()` | 代码 |
| 兼容旧端点 `GET /v1/skill/agent/{agentId}` | 代码 |

### Phase 3：API + 安装流程（1.5天）

| 任务 | 交付物 |
|------|--------|
| `POST /v1/skill/install` 安装端点 | Controller + Service |
| `DELETE /v1/skill/install/{bindingId}` 卸载端点 | Controller + Service |
| `PUT /v1/skill/install/{bindingId}/config` 配置更新 | Controller + Service |
| `GET /v1/skill/install/effective/{userId}` 有效查询 | Controller + Service |
| `POST /v1/skill/install/submit-review` 审核提交端点 | Controller + Service |
| 权限校验（管理员 / 用户） | 注解 / AOP |

### Phase 4：前端技能市场（2天）

| 任务 | 交付物 |
|------|--------|
| 技能市场页面（浏览/搜索/分类） | 页面组件 |
| 安装弹窗（选择 enterprise / personal） | Modal |
| 用户工作台 - 技能管理（企业/个人分区展示） | Tab 页 |
| 个人技能管理（"提交审核"入口和状态展示） | Tab 页组件 |
| 卸载确认流程 | Confirm Modal |

---

## 附录：关键数据流对照

| 场景 | 数据流 |
|------|--------|
| 企业安装 | `Admin → POST /v1/skill/install(provenance=enterprise) → mcp_skill_binding.insert → 清除缓存 → 所有用户 + 小莱生效` |
| 个人安装 | `User → POST /v1/skill/install(provenance=personal) → 仅自己生效，可覆盖同名企业技能` |
| 个人提交审核 | `User → POST /v1/skill/install/submit-review → 审批通过 → 新建 enterprise binding` |
| 运行时合并 | `用户请求 → SkillManager.getEffectiveSkills(用户ID) → 合并 enterprise + personal → 去重(personal 优先) → 用户具备的最终技能列表` |
| 卸载企业兜底 | `Admin 卸载 enterprise → 用户同名 personal 绑定自动生效 → 使用不受影响` |
| 卸载个人兜底 | `User 卸载 personal → 同名 enterprise 绑定自动补位 → 使用不受影响` |
| 小莱路由 | `用户"Q2分析报告" → 小莱意图识别 → 匹配到 data_analysis skill → 路由到有该技能的数据分析专家接手对话（对用户透明）` |
| 小莱转交 | `用户"翻译这份文件" → 小莱匹配 translate skill → 路由到文档翻译专家 → 专家接手后续交互` |

---

## 附录：配置项

```yaml
liteknow:
  skill:
    enabled: true
    binding:
      max-personal-per-user: 10   # 个人技能安装上限（每用户）
      cache-ttl-seconds: 10        # enterprise 缓存 TTL
    inheritance:
      config-merge-strategy: deep  # config 合并策略: deep / replace
```
