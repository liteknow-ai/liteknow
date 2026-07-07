# LiteKnow Tool & Skill 系统——可开发落地方案

> 基于：`01-LiteKnow_Tool_Skill完整设计方案（参照Hermes）.md`  
> 范围：完整覆盖设计文档全部 10 个章节，映射到具体代码文件、SQL 迁移、API 端点、前端页面  
> 目标：开发团队拿到本方案可直接排期开发，每个任务有明确的交付物和验收标准

---

## 目录

1. [总体架构与模块拆分](#一总体架构与模块拆分)
2. [Phase 0：Skill 基础数据层（5天）](#二phase-0skill-基础数据层5天)
3. [Phase 1：审批流（3天）](#三phase-1审批流3天)
4. [Phase 2：权限体系升级（3天）](#四phase-2权限体系升级3天)
5. [Phase 3：工具发现与推荐（2天）](#五phase-3工具发现与推荐2天)
6. [Phase 4：Agent 任务编排（5天）](#六phase-4agent-任务编排5天)
7. [前端实现总览](#七前端实现总览)
8. [验收标准与测试策略](#八验收标准与测试策略)

---

## 一、总体架构与模块拆分

### 1.1 整体模块依赖关系

Skill + Agent 编排不拆分为独立 Maven 模块，而是在 `api` 模块中以 package 形式组织，保持与现有工程结构一致：

```
api（ailite-api，Spring Boot 单体应用）
├── controller/            # REST API 端点（薄层，仅做参数校验+响应包装）
│   ├── AgentController.java        # Agent ReAct 交互（精简：仅 HTTP/SSE 入口）
│   ├── McpSkillController.java     # Skill CRUD + 版本管理
│   └── ExpertTeamController.java   # 专家团队模板编排入口（新增）
│
├── service/               # 业务逻辑
│   ├── IMcpSkillService.java / McpSkillServiceImpl.java
│   └── IExpertTeamService.java / ExpertTeamServiceImpl.java （新增）
│
├── mapper/                # MyBatis-Plus 数据访问
│   ├── McpSkillMapper.java (+ XML)
│   ├── McpSkillToolMapper.java
│   ├── McpAgentSkillMapper.java
│   ├── McpSkillVersionMapper.java
│   ├── McpSkillStatsMapper.java
│   └── ExpertTeamTemplateMapper.java （新增）
│
├── model/entity/          # 实体
│   ├── McpSkill.java, McpSkillStats.java, McpSkillTool.java ...
│   └── ExpertTeamTemplate.java, ExpertTeamExecLog.java （新增）
│
├── mcp/                   # MCP 引擎（已有，修改）
│   ├── McpToolEngine.java           # 修改：增加 Skill 前缀解析 + 审批拦截
│   ├── McpApprovalEngine.java       # 审批引擎
│   └── DynamicToolRegistry.java     # 工具注册中心
│
├── skill/                 # Skill 运行时核心（新增 package）
│   ├── SkillManager.java            # Skill 注入与分组输出
│   ├── SkillMarkdownRenderer.java   # SKILL.md 渲染/解析
│   ├── ToolRecommender.java         # 语义工具推荐
│   ├── loader/
│   │   └── SkillLoader.java         # 从 DB/文件加载 Skill 定义
│   └── script/
│       ├── SkillScriptRunner.java   # ProcessBuilder 执行脚本（python/node/shell）
│       └── ScriptInput.java         # 脚本标准输入数据模型
│
└── orchestration/         # Agent 编排引擎（新增 package）
    ├── ReActLoopExecutor.java       # ReAct 循环主引擎（从 AgentController 剥离）
    ├── SubAgentExecutor.java        # 工具化 sub_agent 执行器
    ├── TemplateExecutor.java        # 专家团队模板执行器（内部含串行/并行逻辑）
    └── TeamIntentMatcher.java       # 意图分类 → 匹配预置模板
```

**三层依赖关系**：

```
Controller（薄层）
    ↓ 调用
Orchestration（编排层：ReAct / 模板 / sub_agent）
    ↓ 调用
Skill（Skill 管理） + MCP（工具执行）
    ↓
Spring Bean / DB / LLM
```

**关键原则**：
- Controller 只做 HTTP 协议适配，不包含业务逻辑
- Orchestration 负责 Agent 决策循环（ReAct）、模板匹配、sub_agent 调度
- Skill 层负责工具分组注入、脚本执行、推荐
- MCP 层负责具体工具注册与调用、审批拦截

### 1.2 新增/修改数据库表总览

| 表名 | 操作 | 所属 Phase | 说明 |
|------|------|-----------|------|
| `mcp_skill` | 新增 | Phase 0 | Skill 定义主表（名称/描述/分类/执行规则等） |
| `mcp_skill_stats` | 新增 | Phase 0 | Skill 使用统计副表（use_count/success_rate/avg_duration 等热数据） |
| `mcp_skill_tool` | 新增 | Phase 0 | Skill-工具关联表 |
| `mcp_agent_skill` | 新增 | Phase 0 | Agent-Skill 绑定表 |
| `mcp_skill_version` | 新增 | Phase 0 | Skill 版本历史表 |
| `mcp_approval` | 新增 | Phase 1 | 审批待办表 |
| `sys_role` | 新增 | Phase 2 | 角色表 |
| `sys_user_role` | 新增 | Phase 2 | 用户-角色关联表 |
| `sys_role_permission` | 新增 | Phase 2 | 角色-权限关联表 |
| `mcp_tool_stats` | 新增 | Phase 3 | 工具使用统计表 |
| `agent_task_graph` | 新增 | Phase 4 | 任务编排表 |
| `mcp_agent_binding` | 不修改 | - | 保持现有结构，通过 Skill 层承载新能力 |

### 1.3 Flyway 迁移编号规划

| 迁移文件 | 对应 Phase |
|----------|-----------|
| `V028__create_skill_tables.sql` | Phase 0 |
| `V029__create_approval_table.sql` | Phase 1 |
| `V030__create_role_permission_tables.sql` | Phase 2 |
| `V031__create_tool_stats_table.sql` | Phase 3 |
| `V032__create_task_graph_table.sql` | Phase 4 |

> 实际编号以项目中最新迁移文件为准递增。每个迁移文件需同时提供 `mysql/` 和 `sqlite/` 两个版本。

---

## 二、Phase 0：Skill 基础数据层（5天）

### 2.1 目标

建立 Skill 分层的数据基础设施：Skill 定义 → Skill-工具关联 → Agent-Skill 绑定 → 运行时注入 LLM。

### 2.2 SQL 迁移文件

#### 文件 1：`V028__create_skill_tables.sql`（MySQL 版）

```sql
-- ============================================================
-- V028: 新增 Skill 层相关表
-- 1. mcp_skill         — Skill 定义（含自迭代统计字段）
-- 2. mcp_skill_tool    — Skill-工具关联
-- 3. mcp_agent_skill   — Agent-Skill 绑定（替代旧的 mcp_agent_binding 的部分职责）
-- 4. mcp_skill_version — Skill 版本历史
-- ============================================================

-- ① mcp_skill: Skill 定义主表（仅存放低频变动的定义字段）
CREATE TABLE IF NOT EXISTS `mcp_skill` (
    `id`               BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `name`             VARCHAR(100) NOT NULL COMMENT 'Skill名称，如 document_processor',
    `display_name`     VARCHAR(200) DEFAULT NULL COMMENT '展示名，如 文档处理',
    `description`      TEXT         DEFAULT NULL COMMENT '详细描述（给LLM看的，影响工具选择）',
    `category`         VARCHAR(50)  DEFAULT NULL COMMENT '分类：document/knowledge/communication/export/...',
    `icon`             VARCHAR(50)  DEFAULT NULL COMMENT '前端图标',
    `prompt_hint`      TEXT         DEFAULT NULL COMMENT 'LLM提示：在什么场景下使用此Skill',
    `execution_rules`  JSON         DEFAULT NULL COMMENT '执行规则(审批级别/限流/超时等)',
    `category_path`    VARCHAR(200) DEFAULT NULL COMMENT '分类路径(如 document/export)',
    `tags`             JSON         DEFAULT NULL COMMENT '标签数组(用于检索匹配)',

    -- 来源溯源
    `provenance`       VARCHAR(20)  DEFAULT 'manual' COMMENT '来源: manual/agent/import/system',
    `created_by_agent_id` BIGINT   DEFAULT NULL COMMENT '创建此Skill的Agent ID(provenance=agent时)',
    `state`            VARCHAR(20)  DEFAULT 'draft' COMMENT 'draft(草稿)/published(已发布)/stale(过时)/archived(归档)',
    `approved_by`      BIGINT       DEFAULT NULL COMMENT '审批人ID',
    `approved_at`      DATETIME     DEFAULT NULL COMMENT '审批时间',

    -- 生命周期控制
    `pinned`           TINYINT      DEFAULT 0 COMMENT '是否置顶(1=不受自动归档影响)',
    `stale_at`         DATETIME     DEFAULT NULL COMMENT '标记为过时的时间',
    `archived_at`      DATETIME     DEFAULT NULL COMMENT '归档时间',
    `archive_reason`   VARCHAR(500) DEFAULT NULL COMMENT '归档原因',

    -- 元信息
    `version`          INT          DEFAULT 1 COMMENT '当前版本号',
    `changelog`        TEXT         DEFAULT NULL COMMENT '版本变更说明',
    `snapshot_backup`  TEXT         DEFAULT NULL COMMENT '变更前的完整快照(JSON格式备份)',

    `owner_id`         BIGINT       DEFAULT NULL COMMENT '创建者用户ID',
    `created_at`       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at`       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (`id`),
    KEY `idx_category` (`category`),
    KEY `idx_state` (`state`),
    KEY `idx_name` (`name`),
    KEY `idx_owner` (`owner_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Skill定义主表';


-- ①-b mcp_skill_stats: Skill 使用统计副表（高频写入的热数据，与主表 1:1 分离）
CREATE TABLE IF NOT EXISTS `mcp_skill_stats` (
    `id`               BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `skill_id`         BIGINT       NOT NULL COMMENT 'FK → mcp_skill.id',

    -- 使用统计
    `use_count`        INT          DEFAULT 0 COMMENT '累计使用次数',
    `success_count`    INT          DEFAULT 0 COMMENT '累计成功次数',
    `avg_duration_ms`  INT          DEFAULT NULL COMMENT '平均执行耗时(ms)',
    `last_used_at`     DATETIME     DEFAULT NULL COMMENT '最后使用时间',

    -- 质量评测
    `last_eval_score`  DECIMAL(5,2) DEFAULT NULL COMMENT '最近一次质量评测得分(0-100)',
    `last_eval_id`     BIGINT       DEFAULT NULL COMMENT 'FK → mcp_skill_eval.id',
    `last_eval_at`     DATETIME     DEFAULT NULL COMMENT '最近评测时间',

    `created_at`       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at`       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_skill_id` (`skill_id`),
    CONSTRAINT `fk_skill_stats_skill` FOREIGN KEY (`skill_id`) REFERENCES `mcp_skill`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Skill使用统计副表';

-- 插入已有 Skill 时自动创建对应的 stats 记录（由应用层负责，此处仅为表结构）


-- ② mcp_skill_tool: Skill-工具关联表
CREATE TABLE IF NOT EXISTS `mcp_skill_tool` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `skill_id`        BIGINT       NOT NULL COMMENT 'FK → mcp_skill.id',
    `tool_id`         BIGINT       NOT NULL COMMENT 'FK → mcp_my_tool.id',
    `sort_order`      INT          DEFAULT 0 COMMENT '排序/调用顺序',
    `is_required`     TINYINT      DEFAULT 0 COMMENT '是否必需(1=flow中必须包含此工具)',
    `usage_hint`      VARCHAR(500) DEFAULT NULL COMMENT '在Skill上下文中如何使用此工具的提示',
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_skill_tool` (`skill_id`, `tool_id`),
    KEY `idx_tool_id` (`tool_id`),
    CONSTRAINT `fk_skill_tool_skill` FOREIGN KEY (`skill_id`) REFERENCES `mcp_skill`(`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_skill_tool_tool` FOREIGN KEY (`tool_id`) REFERENCES `mcp_my_tool`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Skill-工具关联表';


-- ③ mcp_agent_skill: Agent-Skill 绑定表
CREATE TABLE IF NOT EXISTS `mcp_agent_skill` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `agent_id`        BIGINT       NOT NULL COMMENT 'FK → ai_agent.id',
    `skill_id`        BIGINT       NOT NULL COMMENT 'FK → mcp_skill.id',
    `config_json`     TEXT         DEFAULT NULL COMMENT 'Skill在Agent中的定制配置(JSON，如审批规则覆盖)',
    `is_enabled`      TINYINT      DEFAULT 1 COMMENT '是否启用',
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_agent_skill` (`agent_id`, `skill_id`),
    KEY `idx_skill_id` (`skill_id`),
    CONSTRAINT `fk_agent_skill_skill` FOREIGN KEY (`skill_id`) REFERENCES `mcp_skill`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Agent-Skill绑定表';


-- ④ mcp_skill_version: Skill 版本历史表
CREATE TABLE IF NOT EXISTS `mcp_skill_version` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `skill_id`        BIGINT       NOT NULL COMMENT 'FK → mcp_skill.id',
    `version`         INT          NOT NULL COMMENT '版本号',
    `snapshot_json`   JSON         NOT NULL COMMENT '该版本的完整快照',
    `changelog`       TEXT         DEFAULT NULL COMMENT '变更说明',
    `created_by`      BIGINT       DEFAULT NULL COMMENT '操作人',
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_skill_version` (`skill_id`, `version`),
    KEY `idx_skill_id` (`skill_id`),
    CONSTRAINT `fk_skill_version_skill` FOREIGN KEY (`skill_id`) REFERENCES `mcp_skill`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Skill版本历史表';
```

#### 文件 1 对应 SQLite 版本：`V028__create_skill_tables.sql`

```sql
-- ============================================================
-- V028: 新增 Skill 层相关表（SQLite 版）
-- ============================================================

CREATE TABLE IF NOT EXISTS mcp_skill (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    name                TEXT    NOT NULL,
    display_name        TEXT,
    description         TEXT,
    category            TEXT,
    icon                TEXT,
    prompt_hint         TEXT,
    execution_rules     TEXT,
    category_path       TEXT,
    tags                TEXT,

    provenance          TEXT    DEFAULT 'manual',
    created_by_agent_id INTEGER,
    state               TEXT    DEFAULT 'draft',
    approved_by         INTEGER,
    approved_at         TEXT,

    pinned              INTEGER DEFAULT 0,
    stale_at            TEXT,
    archived_at         TEXT,
    archive_reason      TEXT,

    version             INTEGER DEFAULT 1,
    changelog           TEXT,
    snapshot_backup     TEXT,

    owner_id            INTEGER,
    created_at          TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at          TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_skill_category ON mcp_skill(category);
CREATE INDEX IF NOT EXISTS idx_skill_state ON mcp_skill(state);
CREATE INDEX IF NOT EXISTS idx_skill_name ON mcp_skill(name);

-- mcp_skill_stats: 使用统计副表（主表 1:1）
CREATE TABLE IF NOT EXISTS mcp_skill_stats (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    skill_id          INTEGER NOT NULL UNIQUE,

    use_count         INTEGER DEFAULT 0,
    success_count     INTEGER DEFAULT 0,
    avg_duration_ms   INTEGER,
    last_used_at      TEXT,

    last_eval_score   REAL,
    last_eval_id      INTEGER,
    last_eval_at      TEXT,

    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_skill_stats_skill ON mcp_skill_stats(skill_id);

CREATE TABLE IF NOT EXISTS mcp_skill_tool (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    skill_id    INTEGER NOT NULL,
    tool_id     INTEGER NOT NULL,
    sort_order  INTEGER DEFAULT 0,
    is_required INTEGER DEFAULT 0,
    usage_hint  TEXT,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    UNIQUE(skill_id, tool_id)
);

CREATE INDEX IF NOT EXISTS idx_skill_tool_tool_id ON mcp_skill_tool(tool_id);

CREATE TABLE IF NOT EXISTS mcp_agent_skill (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id    INTEGER NOT NULL,
    skill_id    INTEGER NOT NULL,
    config_json TEXT,
    is_enabled  INTEGER DEFAULT 1,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    UNIQUE(agent_id, skill_id)
);

CREATE INDEX IF NOT EXISTS idx_agent_skill_skill_id ON mcp_agent_skill(skill_id);

CREATE TABLE IF NOT EXISTS mcp_skill_version (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    skill_id      INTEGER NOT NULL,
    version       INTEGER NOT NULL,
    snapshot_json TEXT    NOT NULL,
    changelog     TEXT,
    created_by    INTEGER,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    UNIQUE(skill_id, version)
);
```

### 2.3 Java Entity 类

#### McpSkill.java

```java
package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@TableName("mcp_skill")
public class McpSkill {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private String name;
    private String displayName;
    private String description;
    private String category;
    private String icon;
    private String promptHint;
    private String executionRules;   // JSON
    private String categoryPath;
    private String tags;             // JSON

    // 来源溯源
    private String provenance;       // manual/agent/import/system
    private Long createdByAgentId;
    private String state;            // draft/published/stale/archived
    private Long approvedBy;
    private LocalDateTime approvedAt;

    // 生命周期
    private Integer pinned;
    private LocalDateTime staleAt;
    private LocalDateTime archivedAt;
    private String archiveReason;

    // 元信息
    private Integer version;
    private String changelog;
    private String snapshotBackup;

    private Long ownerId;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;

    // ========== 非持久化字段 ==========

    /** 统计副表数据（关联查询时填充） */
    @TableField(exist = false)
    private McpSkillStats stats;

    /** 快捷获取成功率（由 stats 副表计算） */
    @TableField(exist = false)
    public BigDecimal getSuccessRate() {
        return stats != null ? stats.getSuccessRate() : null;
    }
}
```

#### McpSkillTool.java

```java
package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("mcp_skill_tool")
public class McpSkillTool {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private Long skillId;
    private Long toolId;
    private Integer sortOrder;
    private Integer isRequired;      // 0/1
    private String usageHint;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
```

#### McpAgentSkill.java

```java
package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("mcp_agent_skill")
public class McpAgentSkill {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private Long agentId;
    private Long skillId;
    private String configJson;       // JSON，可覆盖审批规则等
    private Integer isEnabled;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
```

#### McpSkillStats.java（新增）

```java
package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * Skill 使用统计副表
 * <p>
 * 与 mcp_skill 1:1 关系，存放高频写入的热数据。
 * 分离后主表 update 不产生行锁竞争。
 */
@Data
@TableName("mcp_skill_stats")
public class McpSkillStats {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private Long skillId;

    // 使用统计
    private Integer useCount;
    private Integer successCount;
    private Integer avgDurationMs;
    private LocalDateTime lastUsedAt;

    // 质量评测
    private BigDecimal lastEvalScore;
    private Long lastEvalId;
    private LocalDateTime lastEvalAt;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;

    /** 成功率（Java 计算字段，非持久化） */
    @TableField(exist = false)
    public BigDecimal getSuccessRate() {
        if (useCount != null && useCount > 0 && successCount != null) {
            return BigDecimal.valueOf(successCount * 100.0 / useCount);
        }
        return null;
    }
}
```

#### McpSkill.md —— Skill 的 Markdown 文本视图

传统 Skill 体系中（Claude Code SKILL.md、Hermes 的 Tool 定义），一个 Skill 就是一份可读的 Markdown 文件。

LiteKnow 虽以 DB 为事实源，但每个 Skill 都应能渲染/导出一份**结构化的 Markdown 文本视图**，用作：

- **人工审查**：审批人、管理员无需进 DB 就能理解 Skill 的行为
- **导出共享**：跨租户/跨环境迁移 Skill
- **版本对比**：通过文本 diff 直观看到两个版本的差异
- **LLM 注入**：markdown 格式天然适合拼入 system prompt

##### SKILL.md 规范格式

```markdown
---
name: document_exporter
display_name: 文档导出
category: export
version: 3
state: published
pinned: false
provenance: agent
created_at: 2026-06-10
tags:
  - export
  - docx
  - pdf
  - approval
---

## Description

将标书/合同导出为 Word 或 PDF 格式。导出的文档将作为正式交付件，
需确保所有章节已通过审核。

## Prompt Hint

当用户需要将标书/合同内容保存为文件时，使用此 Skill 中的导出工具。
导出前应确认用户已审查完所有章节。

## Execution Rules

- requires_approval: true
- approval_reason: 导出文档将生成正式交付件，请确认内容无误
- max_calls_per_session: 5
- timeout_ms: 120000

## Tools

| Tool | Required | Sort Order | Usage Hint |
|------|----------|------------|------------|
| export_docx | true | 1 | 将内容导出为 Word 格式，支持模板选择 |
| export_pdf | false | 2 | 将内容导出为 PDF 格式 |

## Usage Stats

- Use Count: 234
- Success Rate: 95.3%
- Avg Duration: 1,234ms
- Last Used: 2026-06-11 15:30:22
- Last Eval Score: 87.5

## Bindings

Bound to Agents: 标书助手, 售前助手 (2 agents)
```

##### 实现方案：SkillMarkdownRenderer

```java
package com.ailite.skill;

import com.ailite.mapper.McpAgentSkillMapper;
import com.ailite.mapper.McpMyToolMapper;
import com.ailite.mapper.McpSkillToolMapper;
import com.ailite.model.entity.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Skill Markdown 渲染器
 * <p>
 * 将 DB 中的 Skill 定义渲染为结构化的 SKILL.md 文本，
 * 用于导出、审查、版本对比。
 */
@Component
@RequiredArgsConstructor
public class SkillMarkdownRenderer {

    private final McpSkillToolMapper skillToolMapper;
    private final McpMyToolMapper myToolMapper;
    private final McpAgentSkillMapper agentSkillMapper;

    /**
     * 渲染单个 Skill 为 SKILL.md 格式
     */
    public String render(McpSkill skill) {
        StringBuilder md = new StringBuilder();

        // YAML frontmatter
        md.append("---\n");
        md.append("name: ").append(skill.getName()).append("\n");
        md.append("display_name: ").append(skill.getDisplayName()).append("\n");
        md.append("category: ").append(skill.getCategory()).append("\n");
        md.append("version: ").append(skill.getVersion()).append("\n");
        md.append("state: ").append(skill.getState()).append("\n");
        md.append("pinned: ").append(skill.getPinned() != null && skill.getPinned() == 1).append("\n");
        md.append("provenance: ").append(skill.getProvenance()).append("\n");
        md.append("created_at: ").append(skill.getCreatedAt()).append("\n");
        md.append("tags:\n");
        if (skill.getTags() != null) {
            com.alibaba.fastjson2.JSONArray tags = com.alibaba.fastjson2.JSON.parseArray(skill.getTags());
            for (int i = 0; i < tags.size(); i++) {
                md.append("  - ").append(tags.getString(i)).append("\n");
            }
        }
        md.append("---\n\n");

        // Description
        md.append("## Description\n\n");
        md.append(skill.getDescription()).append("\n\n");

        // Prompt Hint
        if (skill.getPromptHint() != null) {
            md.append("## Prompt Hint\n\n");
            md.append(skill.getPromptHint()).append("\n\n");
        }

        // Execution Rules
        md.append("## Execution Rules\n\n");
        if (skill.getExecutionRules() != null) {
            com.alibaba.fastjson2.JSONObject rules = com.alibaba.fastjson2.JSON.parseObject(skill.getExecutionRules());
            for (String key : rules.keySet()) {
                md.append("- ").append(key).append(": ").append(rules.get(key)).append("\n");
            }
        }
        md.append("\n");

        // Tools
        md.append("## Tools\n\n");
        md.append("| Tool | Required | Sort Order | Usage Hint |\n");
        md.append("|------|----------|------------|------------|\n");
        List<McpSkillTool> bindings = skillToolMapper.selectList(
                new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<McpSkillTool>()
                        .eq(McpSkillTool::getSkillId, skill.getId())
                        .orderByAsc(McpSkillTool::getSortOrder));
        for (McpSkillTool bt : bindings) {
            McpMyTool tool = myToolMapper.selectById(bt.getToolId());
            String toolName = tool != null ? tool.getName() : "unknown";
            md.append("| ").append(toolName)
              .append(" | ").append(bt.getIsRequired() == 1 ? "true" : "false")
              .append(" | ").append(bt.getSortOrder())
              .append(" | ").append(bt.getUsageHint() != null ? bt.getUsageHint() : "")
              .append(" |\n");
        }
        md.append("\n");

        // Usage Stats
        McpSkillStats stats = skill.getStats();
        if (stats != null) {
            md.append("## Usage Stats\n\n");
            md.append("- Use Count: ").append(stats.getUseCount()).append("\n");
            md.append("- Success Rate: ").append(stats.getSuccessRate()).append("%\n");
            md.append("- Avg Duration: ").append(stats.getAvgDurationMs()).append("ms\n");
            md.append("- Last Used: ").append(stats.getLastUsedAt()).append("\n");
            md.append("- Last Eval Score: ").append(stats.getLastEvalScore()).append("\n\n");
        }

        // Bindings
        long agentCount = agentSkillMapper.selectCount(
                new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<McpAgentSkill>()
                        .eq(McpAgentSkill::getSkillId, skill.getId())
                        .eq(McpAgentSkill::getIsEnabled, 1));
        if (agentCount > 0) {
            md.append("## Bindings\n\n");
            md.append("Bound to ").append(agentCount).append(" agent(s)\n");
        }

        return md.toString();
    }

    /**
     * 解析 SKILL.md frontmatter + body 为 Skill 对象
     * 用于从 Markdown 导入恢复 Skill 定义
     */
    public McpSkill parse(String markdown) {
        // 1. 提取 YAML frontmatter
        // 2. 提取 body 各段落
        // 3. 组装 McpSkill 对象
        // 可用 SnakeYAML + 正则解析
        throw new UnsupportedOperationException("Not yet implemented");
    }
}
```

##### 与现有字段的映射关系

```
mcp_skill 表字段       →  SKILL.md 中的位置
─────────────────────────────────────────────
name                   →  frontmatter.name
display_name           →  frontmatter.display_name
category               →  frontmatter.category
version                →  frontmatter.version
state                  →  frontmatter.state
tags                   →  frontmatter.tags
description            →  ## Description 段落
prompt_hint            →  ## Prompt Hint 段落
execution_rules        →  ## Execution Rules 段落
mcp_skill_tool 关联表  →  ## Tools 表格
mcp_skill_stats 副表   →  ## Usage Stats 段落（只导出/只读）
mcp_agent_skill 关联表 →  ## Bindings 段落（只导出/只读）
```

> **要点**：`## Usage Stats` 和 `## Bindings` 在导出时包含，但在**导入时忽略**（统计数据和绑定关系由系统运行时重新计算）。导入只读 `frontmatter + Description + Prompt Hint + Execution Rules + Tools`。

##### Controller 扩展：导出/导入端点

在 `McpSkillController` 中增加：

```java

@Autowired
private SkillMarkdownRenderer markdownRenderer;
@Autowired
private McpSkillStatsMapper skillStatsMapper;

@GetMapping("/{id}/export")
public Result<String> exportSkill(@PathVariable Long id) {
    McpSkill skill = skillService.getSkill(id);
    if (skill == null) {
        return Result.error("Skill不存在");
    }
    // 注入 stats
    McpSkillStats stats = skillStatsMapper.selectOne(
        new LambdaQueryWrapper<McpSkillStats>()
            .eq(McpSkillStats::getSkillId, id));
    skill.setStats(stats);

    String markdown = markdownRenderer.render(skill);
    return Result.success(markdown);
}

@PostMapping("/import")
@OperationLog("导入Skill")
public Result<McpSkill> importSkill(@RequestBody String markdown) {
    McpSkill skill = markdownRenderer.parse(markdown);
    if (skill == null) {
        return Result.error("SKILL.md 格式解析失败");
    }
    Long userId = getCurrentUserId();
    return Result.success(skillService.createSkill(skill, userId));
}
```

##### 验收项

- [ ] 调用导出接口返回标准 SKILL.md 格式文本，包含完整的 frontmatter + 所有段落
- [ ] 导入接口能从 SKILL.md 恢复 Skill 定义（描述、提示、规则、工具绑定）
- [ ] 导入时忽略 Usage Stats 和 Bindings 段（由系统重新生成）
- [ ] 前端 Skill 详情页提供"导出 Markdown"按钮，下载为 `.skill.md` 文件

---

```java
package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("mcp_skill_version")
public class McpSkillVersion {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private Long skillId;
    private Integer version;
    private String snapshotJson;     // JSON 完整快照
    private String changelog;
    private Long createdBy;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
```

### 2.4 Mapper 接口

```java
// McpSkillMapper.java
package com.ailite.mapper;

import com.ailite.model.entity.McpSkill;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface McpSkillMapper extends BaseMapper<McpSkill> {

    /** 根据 Agent ID 查询绑定的 Skill 列表（含统计数据） */
    List<McpSkill> selectByAgentId(@Param("agentId") Long agentId);

    /** 根据分类查询已发布的 Skill */
    List<McpSkill> selectPublishedByCategory(@Param("category") String category);

    /** 查询 Top N 活跃 Skill */
    List<McpSkill> selectTopSkills(@Param("limit") int limit);

    /** 查询处于某状态的 Skill 列表 */
    List<McpSkill> selectByState(@Param("state") String state);
}
```

SQL 映射文件 `McpSkillMapper.xml`：

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE mapper PUBLIC "-//mybatis.org//DTD Mapper 3.0//EN"
        "http://mybatis.org/dtd/mybatis-3-mapper.dtd">
<mapper namespace="com.ailite.mapper.McpSkillMapper">

    <!-- 扩展 ResultMap：主表 + 副表 LEFT JOIN -->
    <resultMap id="skillWithStatsMap" type="com.ailite.model.entity.McpSkill">
        <id column="id" property="id"/>
        <!-- 主表字段自动映射 -->
        <result column="id" property="id"/>
        <!-- 副表数据嵌入 stats 属性 -->
        <association property="stats" javaType="com.ailite.model.entity.McpSkillStats">
            <id column="stats_id" property="id"/>
            <result column="use_count" property="useCount"/>
            <result column="success_count" property="successCount"/>
            <result column="avg_duration_ms" property="avgDurationMs"/>
            <result column="last_used_at" property="lastUsedAt"/>
            <result column="last_eval_score" property="lastEvalScore"/>
            <result column="last_eval_at" property="lastEvalAt"/>
        </association>
    </resultMap>

    <!-- 基础列：主表全部字段 + 副表统计字段 -->
    <sql id="skillWithStatsColumns">
        s.*,
        st.id AS stats_id,
        st.use_count,
        st.success_count,
        st.avg_duration_ms,
        st.last_used_at,
        st.last_eval_score,
        st.last_eval_at
    </sql>

    <select id="selectByAgentId" resultMap="skillWithStatsMap">
        SELECT <include refid="skillWithStatsColumns"/>
        FROM mcp_skill s
        INNER JOIN mcp_agent_skill sk ON s.id = sk.skill_id
        LEFT JOIN mcp_skill_stats st ON s.id = st.skill_id
        WHERE sk.agent_id = #{agentId}
          AND sk.is_enabled = 1
          AND s.state = 'published'
        ORDER BY s.pinned DESC, COALESCE(st.use_count, 0) DESC
    </select>

    <select id="selectPublishedByCategory" resultMap="skillWithStatsMap">
        SELECT <include refid="skillWithStatsColumns"/>
        FROM mcp_skill s
        LEFT JOIN mcp_skill_stats st ON s.id = st.skill_id
        WHERE s.category = #{category} AND s.state = 'published'
        ORDER BY COALESCE(st.use_count, 0) DESC
    </select>

    <select id="selectTopSkills" resultMap="skillWithStatsMap">
        SELECT <include refid="skillWithStatsColumns"/>
        FROM mcp_skill s
        LEFT JOIN mcp_skill_stats st ON s.id = st.skill_id
        WHERE s.state = 'published'
        ORDER BY COALESCE(st.use_count, 0) DESC
        LIMIT #{limit}
    </select>

    <select id="selectByState" resultMap="skillWithStatsMap">
        SELECT <include refid="skillWithStatsColumns"/>
        FROM mcp_skill s
        LEFT JOIN mcp_skill_stats st ON s.id = st.skill_id
        WHERE s.state = #{state}
    </select>

</mapper>
```

其他 Mapper（McpSkillToolMapper, McpAgentSkillMapper, McpSkillVersionMapper）均为标准 BaseMapper，无需自定义 XML：

```java
@Mapper
public interface McpSkillToolMapper extends BaseMapper<McpSkillTool> {}

@Mapper
public interface McpAgentSkillMapper extends BaseMapper<McpAgentSkill> {}

@Mapper
public interface McpSkillVersionMapper extends BaseMapper<McpSkillVersion> {}

@Mapper
public interface McpSkillStatsMapper extends BaseMapper<McpSkillStats> {

    /** 原子增加使用计数（无锁更新） */
    @Update("UPDATE mcp_skill_stats SET use_count = use_count + 1, last_used_at = NOW() WHERE skill_id = #{skillId}")
    void incrementUseCount(@Param("skillId") Long skillId);

    /** 原子增加成功计数 */
    @Update("UPDATE mcp_skill_stats SET success_count = success_count + 1 WHERE skill_id = #{skillId}")
    void incrementSuccessCount(@Param("skillId") Long skillId);

    /** 更新评测得分 */
    @Update("UPDATE mcp_skill_stats SET last_eval_score = #{score}, last_eval_id = #{evalId}, last_eval_at = NOW() WHERE skill_id = #{skillId}")
    void updateEvalScore(@Param("skillId") Long skillId, @Param("score") BigDecimal score, @Param("evalId") Long evalId);

    /** 确保 stats 记录存在（首次使用时自动创建） */
    @Insert("INSERT IGNORE INTO mcp_skill_stats (skill_id, use_count, success_count) VALUES (#{skillId}, 0, 0)")
    void ensureStatsExist(@Param("skillId") Long skillId);
}
```

### 2.5 Service 层

#### IMcpSkillService.java（接口）

```java
package com.ailite.service;

import com.ailite.model.entity.McpSkill;
import com.ailite.model.entity.McpSkillTool;
import com.ailite.model.entity.McpAgentSkill;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;

import java.util.List;

public interface IMcpSkillService {

    // === Skill CRUD ===
    McpSkill createSkill(McpSkill skill, Long userId);
    McpSkill updateSkill(Long id, McpSkill skill, Long userId);
    void deleteSkill(Long id);
    McpSkill getSkill(Long id);
    Page<McpSkill> listSkills(String keyword, String category, String state, int page, int size);

    // === 状态管理 ===
    void publishSkill(Long id, Long approvedBy);
    void archiveSkill(Long id, String reason);
    void rollbackSkill(Long skillId, Integer targetVersion);

    // === Skill-工具关联 ===
    void bindTools(Long skillId, List<McpSkillTool> toolBindings);
    void unbindTool(Long skillId, Long toolId);
    List<McpSkillTool> getSkillTools(Long skillId);

    // === Agent 绑定 ===
    void bindToAgent(Long agentId, Long skillId, String configJson);
    void unbindFromAgent(Long agentId, Long skillId);
    List<McpAgentSkill> getAgentSkills(Long agentId);
    List<McpSkill> getSkillsByAgent(Long agentId);

    // === 运行时 ===
    List<McpSkill> getPublishedSkills();
    void recordSkillExecution(Long skillId, boolean success, int durationMs);
}
```

#### McpSkillServiceImpl.java（关键方法实现）

```java
package com.ailite.service.impl;

import com.ailite.mapper.*;
import com.ailite.model.entity.*;
import com.ailite.service.IMcpSkillService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
public class McpSkillServiceImpl extends ServiceImpl<McpSkillMapper, McpSkill>
        implements IMcpSkillService {

    private final McpSkillMapper skillMapper;
    private final McpSkillToolMapper skillToolMapper;
    private final McpAgentSkillMapper agentSkillMapper;
    private final McpSkillVersionMapper skillVersionMapper;
    private final McpSkillStatsMapper skillStatsMapper;

    @Override
    @Transactional
    public McpSkill createSkill(McpSkill skill, Long userId) {
        skill.setVersion(1);
        skill.setState("draft");
        skill.setOwnerId(userId);
        skillMapper.insert(skill);

        // 同步创建 stats 记录（初始值全 0）
        McpSkillStats stats = new McpSkillStats();
        stats.setSkillId(skill.getId());
        stats.setUseCount(0);
        stats.setSuccessCount(0);
        skillStatsMapper.insert(stats);

        return skill;
    }

    @Override
    @Transactional
    public void publishSkill(Long id, Long approvedBy) {
        McpSkill skill = skillMapper.selectById(id);
        if (skill == null) throw new RuntimeException("Skill不存在");

        // 创建版本快照
        McpSkillVersion version = new McpSkillVersion();
        version.setSkillId(id);
        version.setVersion(skill.getVersion());
        version.setSnapshotJson(toJson(skill));
        version.setChangelog("发布版本 v" + skill.getVersion());
        version.setCreatedBy(approvedBy);
        skillVersionMapper.insert(version);

        // 更新状态
        skill.setState("published");
        skill.setApprovedBy(approvedBy);
        skill.setApprovedAt(LocalDateTime.now());
        skillMapper.updateById(skill);
    }

    @Override
    @Transactional
    public void rollbackSkill(Long skillId, Integer targetVersion) {
        // 查询目标版本快照
        McpSkillVersion version = skillVersionMapper.selectOne(
                new LambdaQueryWrapper<McpSkillVersion>()
                        .eq(McpSkillVersion::getSkillId, skillId)
                        .eq(McpSkillVersion::getVersion, targetVersion));
        if (version == null) throw new RuntimeException("版本不存在");

        // 备份当前版本
        McpSkill current = skillMapper.selectById(skillId);
        McpSkillVersion backup = new McpSkillVersion();
        backup.setSkillId(skillId);
        backup.setVersion(current.getVersion() + 1);
        backup.setSnapshotJson(toJson(current));
        backup.setChangelog("回滚前备份 v" + current.getVersion());
        skillVersionMapper.insert(backup);

        // 恢复快照
        McpSkill snapshot = fromJson(version.getSnapshotJson(), McpSkill.class);
        snapshot.setId(skillId);
        snapshot.setVersion(current.getVersion() + 1);
        snapshot.setUpdatedAt(LocalDateTime.now());
        snapshot.setChangelog("回滚至 v" + targetVersion);
        skillMapper.updateById(snapshot);
    }

    @Override
    @Transactional
    public void recordSkillExecution(Long skillId, boolean success, int durationMs) {
        // 确保 stats 记录存在（兜底：历史数据可能缺失）
        skillStatsMapper.ensureStatsExist(skillId);

        // 更新副表：原子 +1，无锁竞争
        skillStatsMapper.incrementUseCount(skillId);
        if (success) {
            skillStatsMapper.incrementSuccessCount(skillId);
        }
    }

    // 省略其他 CRUD 方法的实现，均为标准 MyBatis-Plus 操作
}
```

### 2.6 SkillManager：运行时注入 LLM 的核心类

这是整个 Phase 0 最关键的部分——改造 `McpToolEngine.listAvailableToolsAsOpenAiFormat()` 使其按 Skill 分组输出。

```java
package com.ailite.skill;

import com.ailite.mapper.McpSkillMapper;
import com.ailite.mapper.McpSkillToolMapper;
import com.ailite.mapper.McpAgentSkillMapper;
import com.ailite.mapper.McpMyToolMapper;
import com.ailite.model.entity.McpSkill;
import com.ailite.model.entity.McpSkillTool;
import com.ailite.model.entity.McpMyTool;
import com.ailite.mcp.McpToolEngine;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.*;
import java.util.stream.Collectors;

/**
 * Skill 运行时管理器
 * <p>
 * 职责：
 * 1. 将 Agent 绑定的工具按 Skill 分组输出
 * 2. 为工具名称添加 Skill 分类前缀
 * 3. 为工具描述添加 [分类] 分组标识
 * 4. 标记需要审批的工具
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SkillManager {

    private final McpSkillMapper skillMapper;
    private final McpSkillToolMapper skillToolMapper;
    private final McpAgentSkillMapper agentSkillMapper;
    private final McpMyToolMapper myToolMapper;

    // 缓存 Skill 的执行规则（approval_level 等），定期刷新
    private volatile Map<Long, McpSkill> skillCache = Collections.emptyMap();

    /**
     * 获取 Agent 可用的工具列表（按 Skill 分组，添加分类前缀）
     *
     * @return 每个 Map 包含工具定义，name 格式为 "{category}__{tool_name}"，
     *         description 格式为 "[分类名] 工具描述"
     */
    public List<Map<String, Object>> listAgentToolsWithSkill(Long agentId) {
        // 1. 获取 Agent 绑定的 Skill 列表
        List<McpSkill> skills = skillMapper.selectByAgentId(agentId);
        if (skills.isEmpty()) {
            return Collections.emptyList();
        }

        // 2. 为每个 Skill 展开其绑定的工具
        List<Map<String, Object>> result = new ArrayList<>();
        for (McpSkill skill : skills) {
            List<McpSkillTool> bindings = skillToolMapper.selectList(
                    new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<McpSkillTool>()
                            .eq(McpSkillTool::getSkillId, skill.getId()));
            if (bindings.isEmpty()) continue;

            // 批量查询工具详情
            Set<Long> toolIds = bindings.stream()
                    .map(McpSkillTool::getToolId)
                    .collect(Collectors.toSet());
            List<McpMyTool> tools = myToolMapper.selectBatchIds(toolIds);

            for (McpMyTool tool : tools) {
                // 命名前缀：{category}__{tool_name}
                String prefixedName = skill.getCategory() + "__" + tool.getName();
                // 描述前缀：[展示名] 工具描述
                String prefixedDesc = "[" + skill.getDisplayName() + "] " + tool.getDescription();

                // 检查是否需要审批
                String execRules = skill.getExecutionRules();
                boolean needApproval = execRules != null && execRules.contains("\"requires_approval\":true");
                if (needApproval) {
                    prefixedName = "need_approval__" + prefixedName;
                }

                Map<String, Object> function = new LinkedHashMap<>();
                function.put("name", prefixedName);
                function.put("description", prefixedDesc);

                // 解析 inputSchema
                Map<String, Object> parameters = parseSchemaToMap(tool.getInputSchema());
                if (parameters == null) {
                    parameters = new LinkedHashMap<>();
                    parameters.put("type", "object");
                    parameters.put("properties", new LinkedHashMap<>());
                }
                function.put("parameters", parameters);

                Map<String, Object> entry = new LinkedHashMap<>();
                entry.put("type", "function");
                entry.put("function", function);
                result.add(entry);
            }
        }

        return result;
    }

    /**
     * 根据带前缀的工具名解析出原始 toolId 和 skillId
     * 用于 McpToolEngine 在执行前查找执行规则
     */
    public SkillToolRef resolvePrefixedToolName(String prefixedName) {
        // 格式: [need_approval__]{category}__{tool_name}
        boolean needApproval = prefixedName.startsWith("need_approval__");
        String remain = needApproval ? prefixedName.substring("need_approval__".length()) : prefixedName;

        int sep = remain.indexOf("__");
        if (sep <= 0) return null;

        String category = remain.substring(0, sep);
        String toolName = remain.substring(sep + 2);

        // 查找对应 Skill
        List<McpSkill> skills = skillMapper.selectList(
                new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<McpSkill>()
                        .eq(McpSkill::getCategory, category));
        if (skills.isEmpty()) return null;

        // 查找对应工具
        McpMyTool tool = myToolMapper.selectOne(
                new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<McpMyTool>()
                        .eq(McpMyTool::getName, toolName)
                        .last("LIMIT 1"));
        if (tool == null) return null;

        return new SkillToolRef(skills.get(0).getId(), tool.getId(), needApproval);
    }

    /** 解析 input_schema JSON */
    private Map<String, Object> parseSchemaToMap(String inputSchema) {
        if (inputSchema == null || inputSchema.isBlank()) return null;
        try {
            return com.alibaba.fastjson2.JSON.parseObject(inputSchema, LinkedHashMap.class);
        } catch (Exception e) {
            log.warn("解析 input_schema 失败: {}", e.getMessage());
            return null;
        }
    }

    public record SkillToolRef(Long skillId, Long toolId, boolean needApproval) {}
}
```

### 2.7 修改 McpToolEngine

修改 `McpToolEngine.listAvailableToolsAsOpenAiFormat()` 方法，在 Skill 系统启用时使用分组输出：

```java
// 在 McpToolEngine 中注入 SkillManager
private final SkillManager skillManager;

/**
 * 获取 Agent 可用工具列表（优先使用 Skill 分组格式）
 */
public List<Map<String, Object>> listAvailableToolsAsOpenAiFormat(Long agentId) {
    // 优先尝试 Skill 分组模式
    List<Map<String, Object>> skillTools = skillManager.listAgentToolsWithSkill(agentId);
    if (!skillTools.isEmpty()) {
        return skillTools;
    }

    // 降级：使用原有平铺模式（兼容未配置 Skill 的 Agent）
    return listAvailableToolsAsOpenAiFormatLegacy(agentId);
}

// 原方法重命名为 legacy
private List<Map<String, Object>> listAvailableToolsAsOpenAiFormatLegacy(Long agentId) {
    // ... 原有实现保持不变 ...
}
```

同时修改 `callTool()` 方法在处理带 `need_approval__` 前缀的工具名时，转发到审批流程（Phase 1 补充）：

```java
// 在 callTool() 的权限校验阶段增加：
public McpCallResult callTool(McpCallRequest request) {
    // ... 原有逻辑 ...

    // 新增：检查是否为 Skill 前缀的工具名
    if (request.toolName().startsWith("need_approval__")) {
        SkillManager.SkillToolRef ref = skillManager.resolvePrefixedToolName(request.toolName());
        if (ref != null && ref.needApproval()) {
            // 替换为不带 need_approval__ 前缀的名称，交给审批逻辑
            String realToolName = request.toolName().substring("need_approval__".length());
            request = new McpCallRequest(
                request.serverId(), realToolName, request.arguments(),
                request.callerType(), request.callerId(), request.callerName());

            // 返回待审批状态（Phase 1 完善）
            return McpCallResult.pendingApproval(ref.skillId(), ref.toolId(), request);
        }
    }

    // ... 继续原有逻辑 ...
}
```

### 2.8 Controller 层

```java
package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.model.entity.McpSkill;
import com.ailite.model.entity.McpSkillTool;
import com.ailite.service.IMcpSkillService;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Skill 管理控制器
 * <p>
 * 路径前缀：/api/v1/skill
 */
@Slf4j
@RestController
@RequestMapping("/v1/skill")
@RequiredArgsConstructor
public class McpSkillController {

    private final IMcpSkillService skillService;

    // ==================== Skill CRUD ====================

    @PostMapping
    @OperationLog("创建Skill")
    public Result<McpSkill> createSkill(@RequestBody McpSkill skill) {
        Long userId = getCurrentUserId();
        return Result.success(skillService.createSkill(skill, userId));
    }

    @PutMapping("/{id}")
    @OperationLog("更新Skill")
    public Result<McpSkill> updateSkill(@PathVariable Long id, @RequestBody McpSkill skill) {
        Long userId = getCurrentUserId();
        return Result.success(skillService.updateSkill(id, skill, userId));
    }

    @DeleteMapping("/{id}")
    @OperationLog("删除Skill")
    public Result<Void> deleteSkill(@PathVariable Long id) {
        skillService.deleteSkill(id);
        return Result.success();
    }

    @GetMapping("/{id}")
    public Result<McpSkill> getSkill(@PathVariable Long id) {
        return Result.success(skillService.getSkill(id));
    }

    @GetMapping
    public Result<Page<McpSkill>> listSkills(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String state,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size) {
        return Result.success(skillService.listSkills(keyword, category, state, page, size));
    }

    // ==================== 状态管理 ====================

    @PostMapping("/{id}/publish")
    @OperationLog("发布Skill")
    public Result<Void> publishSkill(@PathVariable Long id) {
        skillService.publishSkill(id, getCurrentUserId());
        return Result.success();
    }

    @PostMapping("/{id}/archive")
    @OperationLog("归档Skill")
    public Result<Void> archiveSkill(@PathVariable Long id, @RequestParam String reason) {
        skillService.archiveSkill(id, reason);
        return Result.success();
    }

    @PostMapping("/{id}/rollback")
    @OperationLog("回滚Skill")
    public Result<Void> rollbackSkill(@PathVariable Long id, @RequestParam Integer version) {
        skillService.rollbackSkill(id, version);
        return Result.success();
    }

    // ==================== 工具关联 ====================

    @PostMapping("/{id}/tools")
    @OperationLog("绑定工具到Skill")
    public Result<Void> bindTools(@PathVariable Long id, @RequestBody List<McpSkillTool> tools) {
        skillService.bindTools(id, tools);
        return Result.success();
    }

    @DeleteMapping("/{id}/tools/{toolId}")
    @OperationLog("解绑工具")
    public Result<Void> unbindTool(@PathVariable Long id, @PathVariable Long toolId) {
        skillService.unbindTool(id, toolId);
        return Result.success();
    }

    @GetMapping("/{id}/tools")
    public Result<List<McpSkillTool>> getSkillTools(@PathVariable Long id) {
        return Result.success(skillService.getSkillTools(id));
    }

    // ==================== Agent 绑定 ====================

    @PostMapping("/{id}/agents/{agentId}")
    @OperationLog("绑定Skill到Agent")
    public Result<Void> bindToAgent(
            @PathVariable Long id,
            @PathVariable Long agentId,
            @RequestBody(required = false) String configJson) {
        skillService.bindToAgent(agentId, id, configJson);
        return Result.success();
    }

    @DeleteMapping("/{id}/agents/{agentId}")
    @OperationLog("解绑Agent的Skill")
    public Result<Void> unbindFromAgent(@PathVariable Long id, @PathVariable Long agentId) {
        skillService.unbindFromAgent(agentId, id);
        return Result.success();
    }

    @GetMapping("/agent/{agentId}")
    public Result<List<McpSkill>> getSkillsByAgent(@PathVariable Long agentId) {
        return Result.success(skillService.getSkillsByAgent(agentId));
    }

    // ==================== 工具方法 ====================

    private Long getCurrentUserId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof com.ailite.model.entity.User) {
            return ((com.ailite.model.entity.User) auth.getPrincipal()).getId();
        }
        return 0L;
    }
}
```

### 2.9 Phase 0 交付物清单

| 交付物 | 数量 | 说明 |
|--------|------|------|
| SQL 迁移文件 | 2 个 | MySQL + SQLite 各 1 个 |
| Java Entity | 5 个 | McpSkill, McpSkillStats, McpSkillTool, McpAgentSkill, McpSkillVersion |
| Mapper | 5 个 | +1 个 XML 映射文件（含 LEFT JOIN 统计）|
| Service Interface | 1 个 | IMcpSkillService |
| Service Impl | 1 个 | McpSkillServiceImpl |
| Skill 运行时核心 | 2 个 | SkillManager（注入分组）+ SkillMarkdownRenderer（渲染/解析）|
| Controller | 1 个 | McpSkillController |
| 修改现有类 | 1 个 | McpToolEngine（listAvailableToolsAsOpenAiFormat + callTool 改造）|

### 2.10 Phase 0 验收标准

- [ ] `mcp_skill` 主表可正常 CRUD，支持 draft/published/stale/archived 状态流转
- [ ] 创建 Skill 时自动同步创建 `mcp_skill_stats` 副表记录（1:1 关系）
- [ ] 主表定义字段和副表统计字段物理分离，修改定义不产生 stats 行锁
- [ ] `McpSkillMapper` 的 JOIN 查询能正确返回 `McpSkill.stats` 嵌套对象
- [ ] `McpSkillStats.getSuccessRate()` Java 计算逻辑正确
- [ ] `mcp_skill_tool` 支持绑定/解绑工具，一个工具可属于多个 Skill
- [ ] `mcp_agent_skill` 支持 Agent 绑定 Skill
- [ ] SkillManager 输出的工具列表按 `{category}__{tool_name}` 格式命名
- [ ] 无 Skill 配置的 Agent 自动降级为原有平铺模式
- [ ] LLM 调用时工具名带 `need_approval__` 前缀可被正确识别
- [ ] 版本回滚功能正常

---

## 三、Phase 1：审批流（3天）

### 3.1 目标

在 McpToolEngine 中增加审批拦截点，支持 NONE/NOTIFY/APPROVE 三级。关键操作需审批后才能执行。

### 3.2 SQL 迁移文件

```sql
-- ============================================================
-- V029: 审批待办表
-- ============================================================

CREATE TABLE IF NOT EXISTS `mcp_approval` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `agent_id`        BIGINT       NOT NULL COMMENT '发起 Agent ID',
    `requester_id`    BIGINT       NOT NULL COMMENT '发起人用户 ID',
    `approver_id`     BIGINT       DEFAULT NULL COMMENT '审批人用户 ID（空=全部审批人可见）',
    `tool_call_id`    VARCHAR(64)  NOT NULL COMMENT '对应 mcp_call_log 的 traceId',
    `skill_id`        BIGINT       DEFAULT NULL COMMENT '所属 Skill ID',
    `tool_name`       VARCHAR(100) NOT NULL COMMENT '工具名称',
    `params_json`     TEXT         NOT NULL COMMENT '调用参数 JSON',
    `reason`          TEXT         DEFAULT NULL COMMENT '调用理由（LLM 生成）',
    `status`          VARCHAR(20)  DEFAULT 'pending' COMMENT 'pending/approved/rejected',
    `reviewed_at`     DATETIME     DEFAULT NULL COMMENT '审批时间',
    `review_comment`  TEXT         DEFAULT NULL COMMENT '审批意见',
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (`id`),
    KEY `idx_requester` (`requester_id`),
    KEY `idx_status` (`status`),
    KEY `idx_tool_call` (`tool_call_id`),
    KEY `idx_skill` (`skill_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='MCP审批待办表';
```

### 3.3 审批引擎

```java
package com.ailite.mcp;

import com.ailite.mapper.McpApprovalMapper;
import com.ailite.mapper.McpSkillMapper;
import com.ailite.model.entity.McpApproval;
import com.ailite.model.entity.McpSkill;
import com.ailite.skill.SkillManager;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.List;

/**
 * MCP 审批引擎
 * <p>
 * 在 McpToolEngine.callTool() 调用链中插入审批拦截。
 * 审批级别由 Skill 的 execution_rules 中的 requires_approval 控制。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class McpApprovalEngine {

    private final McpApprovalMapper approvalMapper;
    private final McpSkillMapper skillMapper;

    /**
     * 检查是否需要审批
     * @return true=需要审批，已写入待办表；false=无需审批可直接执行
     */
    public boolean requireApproval(McpToolEngine.McpCallRequest request,
                                    SkillManager.SkillToolRef ref) {
        if (ref == null || !ref.needApproval()) {
            return false;
        }

        // 检查 Skill 配置的审批级别
        McpSkill skill = skillMapper.selectById(ref.skillId());
        if (skill == null) return false;

        String execRules = skill.getExecutionRules();
        // 默认需要审批（已经 need_approval__ 前缀标注的）
        return true;
    }

    /**
     * 创建审批待办
     * @return 审批记录 ID
     */
    public Long createApproval(Long agentId, Long requesterId, String toolCallId,
                                Long skillId, String toolName, String paramsJson, String reason) {
        McpApproval approval = new McpApproval();
        approval.setAgentId(agentId);
        approval.setRequesterId(requesterId);
        approval.setToolCallId(toolCallId);
        approval.setSkillId(skillId);
        approval.setToolName(toolName);
        approval.setParamsJson(paramsJson);
        approval.setReason(reason);
        approval.setStatus("pending");
        approvalMapper.insert(approval);
        return approval.getId();
    }

    /**
     * 审批通过
     */
    public void approve(Long approvalId, Long approverId, String comment) {
        McpApproval approval = approvalMapper.selectById(approvalId);
        if (approval == null) throw new RuntimeException("审批记录不存在");
        approval.setStatus("approved");
        approval.setApproverId(approverId);
        approval.setReviewComment(comment);
        approval.setReviewedAt(LocalDateTime.now());
        approvalMapper.updateById(approval);

        // TODO: 通知 McpToolEngine 继续执行
        // 通过事件总线或 WebSocket 推送
    }

    /**
     * 审批拒绝
     */
    public void reject(Long approvalId, Long approverId, String comment) {
        McpApproval approval = approvalMapper.selectById(approvalId);
        if (approval == null) throw new RuntimeException("审批记录不存在");
        approval.setStatus("rejected");
        approval.setApproverId(approverId);
        approval.setReviewComment(comment);
        approval.setReviewedAt(LocalDateTime.now());
        approvalMapper.updateById(approval);
    }

    /**
     * 获取待审批列表
     */
    public List<McpApproval> getPendingApprovals(Long approverId) {
        // approverId 为空返回全部待办
        if (approverId == null) {
            return approvalMapper.selectList(
                    new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<McpApproval>()
                            .eq(McpApproval::getStatus, "pending")
                            .orderByDesc(McpApproval::getCreatedAt));
        }
        return approvalMapper.selectList(
                new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<McpApproval>()
                    .eq(McpApproval::getStatus, "pending")
                    .and(w -> w.eq(McpApproval::getApproverId, approverId)
                               .or().isNull(McpApproval::getApproverId))
                    .orderByDesc(McpApproval::getCreatedAt));
    }
}
```

### 3.4 修改 McpToolEngine 添加审批拦截

```java
// 注入审批引擎
private final McpApprovalEngine approvalEngine;
private final SkillManager skillManager;

// 在 callTool() 的权限校验后、限流检查前插入审批检查
private McpCallResult checkApproval(McpCallRequest request) {
    // 解析 Skill 前缀
    if (request.toolName().startsWith("need_approval__")) {
        SkillManager.SkillToolRef ref = skillManager.resolvePrefixedToolName(request.toolName());
        if (ref != null && ref.needApproval()) {
            // 创建审批记录
            String traceId = java.util.UUID.randomUUID().toString();
            String paramsJson = request.arguments() != null ?
                    com.alibaba.fastjson2.JSON.toJSONString(request.arguments()) : "{}";

            Long approvalId = approvalEngine.createApproval(
                    parseAgentId(request.callerId()),
                    parseUserId(request),
                    traceId,
                    ref.skillId(),
                    request.toolName(),
                    paramsJson,
                    "LLM 发起的工具调用，需要审批");

            // WebSocket 推送通知
            webSocketService.pushApprovalEvent(approvalId);

            // 返回待审批状态
            return new McpCallResult(false, "PENDING_APPROVAL:" + approvalId,
                    "{\"approval_id\":" + approvalId + ",\"status\":\"pending\"}", 0);
        }
    }
    return null; // 无需审批
}
```

### 3.5 Controller 审批相关接口

```java
// 在 McpServerController 或单独 McpApprovalController 中

@GetMapping("/approval/pending")
public Result<List<McpApproval>> getPendingApprovals() {
    Long userId = getCurrentUserId();
    return Result.success(approvalEngine.getPendingApprovals(userId));
}

@PostMapping("/approval/{id}/approve")
@OperationLog("审批通过")
public Result<Void> approve(@PathVariable Long id,
                             @RequestParam(required = false) String comment) {
    approvalEngine.approve(id, getCurrentUserId(), comment);
    return Result.success();
}

@PostMapping("/approval/{id}/reject")
@OperationLog("审批拒绝")
public Result<Void> reject(@PathVariable Long id,
                            @RequestParam(required = false) String comment) {
    approvalEngine.reject(id, getCurrentUserId(), comment);
    return Result.success();
}
```

### 3.6 WebSocket 推送

```java
// web/ 前端中已有的 WebSocket 连接上增加审批事件
// 后端伪代码：
@Component
public class ApprovalWebSocketHandler {

    private final SimpMessagingTemplate messagingTemplate;

    public void pushApprovalEvent(Long approvalId) {
        // 向所有审批人推送
        messagingTemplate.convertAndSend("/topic/approvals", Map.of(
            "type", "NEW_APPROVAL",
            "approvalId", approvalId,
            "timestamp", System.currentTimeMillis()
        ));
    }
}
```

前端 WebSocket 接收事件后，在右上角显示审批通知气泡，点击跳转到审批面板。

### 3.7 Phase 1 交付物清单

| 交付物 | 数量 | 说明 |
|--------|------|------|
| SQL 迁移文件 | 2 个 | MySQL + SQLite |
| Entity | 1 个 | McpApproval |
| Mapper | 1 个 | McpApprovalMapper |
| 审批引擎 | 1 个 | McpApprovalEngine |
| WebSocket 推送 | 1 个 | ApprovalWebSocketHandler（或集成现有 WebSocket） |
| Controller 接口 | 3 个 | 待办列表 / 批准 / 拒绝 |
| 修改 McpToolEngine | 1 处 | 插入审批拦截点 |

---

## 四、Phase 2：权限体系升级（3天）

### 4.1 目标

在现有 Agent 级绑定的基础上，增加用户 + 角色 + Skill 三级权限体系。

### 4.2 SQL 迁移文件

```sql
-- ============================================================
-- V030: 权限体系升级
-- 1. sys_role            — 角色表
-- 2. sys_user_role       — 用户-角色关联
-- 3. sys_role_permission — 角色-权限关联
-- ============================================================

CREATE TABLE IF NOT EXISTS `sys_role` (
    `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `name`        VARCHAR(100) NOT NULL COMMENT '角色名称',
    `code`        VARCHAR(100) NOT NULL COMMENT '角色编码',
    `description` TEXT         DEFAULT NULL COMMENT '角色描述',
    `tenant_id`   BIGINT       DEFAULT NULL COMMENT '租户ID',
    `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_code` (`code`, `tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='角色表';

CREATE TABLE IF NOT EXISTS `sys_user_role` (
    `id`         BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
    `user_id`    BIGINT NOT NULL COMMENT '用户ID',
    `role_id`    BIGINT NOT NULL COMMENT '角色ID',
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_user_role` (`user_id`, `role_id`),
    KEY `idx_role_id` (`role_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户-角色关联表';

CREATE TABLE IF NOT EXISTS `sys_role_permission` (
    `id`            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `role_id`       BIGINT       NOT NULL COMMENT '角色ID',
    `resource_type` VARCHAR(20)  NOT NULL COMMENT '资源类型: skill/tool/agent/kb',
    `resource_id`   BIGINT       DEFAULT NULL COMMENT '资源ID（NULL=全部）',
    `action`        VARCHAR(20)  NOT NULL COMMENT '操作: read/execute/approve/admin',
    `created_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_role_resource` (`role_id`, `resource_type`, `resource_id`, `action`),
    KEY `idx_resource` (`resource_type`, `resource_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='角色-权限关联表';
```

### 4.3 权限校验集成到 McpToolEngine

```java
// 在 McpToolEngine 中新增用户级权限校验
private void checkUserToolPermission(Long userId, String toolName, String callerType) {
    if (!"agent".equals(callerType)) return;

    // 1. 获取用户的角色
    List<SysUserRole> userRoles = userRoleMapper.selectList(
            new LambdaQueryWrapper<SysUserRole>()
                    .eq(SysUserRole::getUserId, userId));
    if (userRoles.isEmpty()) {
        throw new SecurityException("用户未分配角色，无权限调用工具");
    }

    // 2. 获取工具所属的 Skill
    List<McpSkill> skills = skillMapper.selectByToolName(toolName);
    if (skills.isEmpty()) return; // 未绑定 Skill 的工具不做用户级校验

    Set<Long> roleIds = userRoles.stream()
            .map(SysUserRole::getRoleId)
            .collect(Collectors.toSet());

    // 3. 检查是否有任一角色有 execute 权限
    boolean permitted = rolePermissionMapper.existsPermission(
            roleIds, "skill", skills.get(0).getId(), "execute");

    if (!permitted) {
        throw new SecurityException("用户无权限执行此工具");
    }
}

// 在 callTool() 流程中，获取当前用户 ID 后调用
```

### 4.4 Phase 2 交付物清单

| 交付物 | 数量 |
|--------|------|
| SQL 迁移文件 | 2 个 |
| Entity | 3 个（SysRole, SysUserRole, SysRolePermission） |
| Mapper | 3 个（+1 个自定义查询 XML） |
| Service | 1 个 IRoleService |
| Controller | 1 个 RoleController |
| 修改 McpToolEngine | 1 处（增加用户级权限校验） |

---

## 五、Phase 3：工具发现与推荐（2天）

### 5.1 目标

实现 ToolRecommender 语义匹配 + 高频优先推荐，以及 mcp_tool_stats 使用统计表。

### 5.2 SQL 迁移文件

```sql
-- ============================================================
-- V031: 工具使用统计表
-- ============================================================

CREATE TABLE IF NOT EXISTS `mcp_tool_stats` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT,
    `tool_id`         BIGINT       NOT NULL COMMENT 'FK → mcp_my_tool.id',
    `call_count`      INT          DEFAULT 0 COMMENT '调用次数',
    `success_count`   INT          DEFAULT 0 COMMENT '成功次数',
    `avg_duration_ms` INT          DEFAULT 0 COMMENT '平均耗时',
    `last_called_at`  DATETIME     DEFAULT NULL COMMENT '最后调用时间',
    `called_by_users` JSON         DEFAULT NULL COMMENT '使用过的用户ID列表',
    `date`            DATE         NOT NULL COMMENT '统计日期',
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_tool_date` (`tool_id`, `date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='工具使用统计表';
```

### 5.3 ToolRecommender

```java
package com.ailite.skill;

import com.ailite.mapper.McpMyToolMapper;
import com.ailite.mapper.McpSkillMapper;
import com.ailite.mapper.McpCallLogMapper;
import com.ailite.model.entity.McpMyTool;
import com.ailite.model.entity.McpCallLog;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.*;
import java.util.stream.Collectors;

/**
 * 工具推荐器
 * <p>
 * 当 Agent 绑定了大量工具时(>20)，基于用户输入与工具描述的语义相似度
 * 推荐最相关的 top-k 个工具，降低 LLM 选择难度。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ToolRecommender {

    private final McpMyToolMapper myToolMapper;
    private final McpCallLogMapper callLogMapper;

    /**
     * 从 Agent 绑定的工具列表中推荐最相关的 top-k 个
     */
    public List<McpMyTool> recommend(Long agentId, String userMessage,
                                      List<McpMyTool> allTools, int topK) {
        if (allTools == null || allTools.isEmpty()) return Collections.emptyList();
        if (allTools.size() <= topK) return allTools; // 工具少时全部返回

        // 1. 关键词匹配评分
        List<ScoredTool> scored = allTools.stream()
                .map(tool -> new ScoredTool(tool, scoreByKeyword(tool, userMessage)))
                .sorted((a, b) -> Double.compare(b.score, a.score))
                .collect(Collectors.toList());

        // 2. 取 topK
        Set<Long> selectedIds = new HashSet<>();
        List<McpMyTool> result = new ArrayList<>();

        for (ScoredTool st : scored) {
            if (result.size() >= topK) break;
            if (st.score > 0 || result.size() < topK / 2) {
                result.add(st.tool);
                selectedIds.add(st.tool.getId());
            }
        }

        // 3. 如果还不够，补高频工具
        if (result.size() < topK) {
            List<McpMyTool> highFreq = getMostUsedTools(agentId, topK - result.size());
            for (McpMyTool t : highFreq) {
                if (!selectedIds.contains(t.getId())) {
                    result.add(t);
                    selectedIds.add(t.getId());
                }
            }
        }

        return result;
    }

    /**
     * 基于关键词的简单评分（后续可替换为 embedding 语义评分）
     */
    private double scoreByKeyword(McpMyTool tool, String userMessage) {
        if (userMessage == null || userMessage.isBlank()) return 0;

        String query = userMessage.toLowerCase();
        String toolText = (tool.getName() + " " + tool.getDescription()).toLowerCase();

        double score = 0;
        // 工具名称完全匹配加分
        if (toolText.contains(query)) score += 3;
        // 拆分关键词匹配
        String[] keywords = query.split("\\s+");
        for (String kw : keywords) {
            if (kw.length() < 2) continue;
            if (toolText.contains(kw)) score += 1;
        }
        return score;
    }

    /**
     * 获取 Agent 最常用的工具
     */
    private List<McpMyTool> getMostUsedTools(Long agentId, int limit) {
        // 从 call_log 统计该 Agent 最常调用的工具
        List<McpCallLog> logs = callLogMapper.selectList(
                new LambdaQueryWrapper<McpCallLog>()
                        .eq(McpCallLog::getCallerId, String.valueOf(agentId))
                        .orderByDesc(McpCallLog::getCreatedAt)
                        .last("LIMIT 100"));

        Map<String, Long> toolFreq = logs.stream()
                .collect(Collectors.groupingBy(McpCallLog::getToolName, Collectors.counting()));

        List<String> topTools = toolFreq.entrySet().stream()
                .sorted(Map.Entry.<String, Long>comparingByValue().reversed())
                .limit(limit)
                .map(Map.Entry::getKey)
                .collect(Collectors.toList());

        return myToolMapper.selectList(
                new LambdaQueryWrapper<McpMyTool>()
                        .in(McpMyTool::getName, topTools));
    }

    private record ScoredTool(McpMyTool tool, double score) {}
}
```

### 5.4 使用统计定时任务

```java
@Component
@Slf4j
@RequiredArgsConstructor
public class ToolStatsCollector {

    private final McpCallLogMapper callLogMapper;
    private final McpToolStatsMapper statsMapper;

    @Scheduled(cron = "0 0 2 * * ?") // 每天凌晨2点
    @Transactional
    public void collectDailyStats() {
        LocalDate yesterday = LocalDate.now().minusDays(1);
        LocalDateTime start = yesterday.atStartOfDay();
        LocalDateTime end = yesterday.atTime(23, 59, 59);

        // 按工具分组统计
        List<Map<String, Object>> stats = callLogMapper.selectStatsGroupByTool(start, end);

        for (Map<String, Object> row : stats) {
            McpToolStats stat = new McpToolStats();
            stat.setToolId((Long) row.get("tool_id"));
            stat.setCallCount(((Number) row.get("cnt")).intValue());
            stat.setSuccessCount(((Number) row.get("success_cnt")).intValue());
            stat.setAvgDurationMs(((Number) row.get("avg_dur")).intValue());
            stat.setDate(yesterday);
            statsMapper.insertOrUpdate(stat);
        }
    }
}
```

### 5.5 Phase 3 交付物清单

| 交付物 | 数量 |
|--------|------|
| SQL 迁移文件 | 2 个 |
| ToolRecommender | 1 个 |
| ToolStatsCollector | 1 个（定时任务）|
| McpToolStats Entity + Mapper | 1 套 |

---

## 六、Phase 4：Agent 任务编排（5天）

### 6.1 目标

实现两种编排模式：串行(Serial)、并行(Parallel)。将复杂任务拆解为子 Agent 根据模板编排执行。
DAG(有向无环图) 在 TemplateExecutor 内部通过 `depends_on` 表达，不需要独立的执行器。

### 6.2 迁移文件

```sql
-- ============================================================
-- V032: Agent 任务编排表
-- ============================================================

CREATE TABLE IF NOT EXISTS `agent_task_graph` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT,
    `root_session_id` VARCHAR(64)  NOT NULL COMMENT '根会话ID',
    `parent_task_id`  BIGINT       DEFAULT NULL COMMENT '父任务ID(支持嵌套)',
    `agent_id`        BIGINT       NOT NULL COMMENT '执行Agent',
    `user_id`         BIGINT       NOT NULL,
    `tenant_id`       BIGINT       NOT NULL,

    `goal`            TEXT         NOT NULL COMMENT '子任务目标',
    `input_context`   TEXT         DEFAULT NULL COMMENT '入参上下文',
    `expected_output` VARCHAR(500) DEFAULT NULL COMMENT '期望输出描述',

    `depends_on`      JSON         DEFAULT NULL COMMENT '依赖的任务ID列表(空=无依赖)',
    `sort_order`      INT          DEFAULT 0 COMMENT '同一层级的执行顺序',
    `execution_mode`  VARCHAR(20)  DEFAULT 'auto' COMMENT 'auto(自动)/manual(需确认)',

    `status`          VARCHAR(20)  DEFAULT 'pending'
                      COMMENT 'pending/waiting/running/completed/failed/skipped',
    `progress`        INT          DEFAULT 0 COMMENT '进度 0-100',
    `output_summary`  TEXT         DEFAULT NULL COMMENT '结果摘要',
    `error_message`   TEXT         DEFAULT NULL,
    `retry_count`     INT          DEFAULT 0,
    `max_retries`     INT          DEFAULT 3,

    `started_at`      DATETIME     DEFAULT NULL,
    `completed_at`    DATETIME     DEFAULT NULL,
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (`id`),
    KEY `idx_root` (`root_session_id`),
    KEY `idx_parent` (`parent_task_id`),
    KEY `idx_status` (`status`),
    KEY `idx_agent_status` (`agent_id`, `status`),
    CONSTRAINT `fk_task_parent` FOREIGN KEY (`parent_task_id`) REFERENCES `agent_task_graph`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Agent任务编排表';
```

### 6.3 AgentOrchestrator 主引擎

```java
package com.ailite.orchestration;

import com.ailite.mapper.AgentTaskGraphMapper;
import com.ailite.model.entity.AgentTaskGraph;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.CompletableFuture;

/**
 * Agent 任务编排引擎
 * <p>
 * 支持两种模式：
 * - FAN_OUT: 并行执行，汇总归并
 * - PIPELINE: 链式执行，前输出=后输入
 * 条件依赖通过 TemplateExecutor 的 depends_on 机制处理，不设独立 DAG 执行器。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AgentOrchestrator {

    private final AgentTaskGraphMapper taskGraphMapper;
    private final SubAgentExecutor subAgentExecutor;

    /**
     * 拆解用户请求，执行编排
     *
     * @param sessionId 会话ID
     * @param agentId   执行Agent
     * @param userId    用户ID
     * @param tenantId  租户ID
     * @param goal      用户原始请求
     * @param mode      编排模式: FAN_OUT / PIPELINE
     */
    public OrchestrationResult execute(String sessionId, Long agentId, Long userId,
                                        Long tenantId, String goal, String mode) {
        // 1. 调用 LLM 拆解任务（通过 AI service）
        List<TaskDecomposition> tasks = decomposeByLLM(goal, mode);

        if (tasks.isEmpty()) {
            // 如果 LLM 认为不需要拆解，直接返回
            return new OrchestrationResult(false, "无需编排", null);
        }

        // 2. 创建根任务记录
        AgentTaskGraph rootTask = new AgentTaskGraph();
        rootTask.setRootSessionId(sessionId);
        rootTask.setAgentId(agentId);
        rootTask.setUserId(userId);
        rootTask.setTenantId(tenantId);
        rootTask.setGoal(goal);
        rootTask.setStatus("running");
        rootTask.setCreatedAt(LocalDateTime.now());
        rootTask.setStartedAt(LocalDateTime.now());
        taskGraphMapper.insert(rootTask);

        // 3. 根据模式执行
        return switch (mode.toUpperCase()) {
            case "FAN_OUT" -> fanOutExecutor.execute(rootTask.getId(), tasks);
            case "PIPELINE" -> pipelineExecutor.execute(rootTask.getId(), tasks);
            default -> throw new IllegalArgumentException("Unknown mode: " + mode);
        };
    }

    /**
     * 调用 LLM 将用户请求拆解为子任务
     */
    private List<TaskDecomposition> decomposeByLLM(String goal, String mode) {
        // 调用 Python AI service 或 Spring AI 做任务拆解
        // 返回子任务列表
        // TODO: 实际实现时调用 AiServiceClient
        return Collections.emptyList();
    }

    public record TaskDecomposition(
            String goal,
            String inputContext,
            String expectedOutput,
            List<Long> dependsOn,   // 依赖的任务索引
            int sortOrder,
            String executionMode) {}

    public record OrchestrationResult(
            boolean success,
            String summary,
            List<Map<String, Object>> taskResults) {}
}
```

### 6.4 扇出执行器

```java
package com.ailite.orchestration;

import com.ailite.mapper.AgentTaskGraphMapper;
import com.ailite.model.entity.AgentTaskGraph;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Collectors;

/**
 * FanOutExecutor 功能已合并到 TemplateExecutor
 * 并行执行通过 TemplateExecutor.executeParallel() 实现
 */
// @Component  // 已废弃 - 功能合并到 TemplateExecutor
// public class FanOutExecutor {

    private final AgentTaskGraphMapper taskGraphMapper;
    private final ThreadPoolTaskExecutor taskExecutor;

    public AgentOrchestrator.OrchestrationResult execute(
            Long rootTaskId,
            List<AgentOrchestrator.TaskDecomposition> tasks) {

        List<AgentTaskGraph> taskRecords = new ArrayList<>();

        // 1. 创建子任务记录
        for (int i = 0; i < tasks.size(); i++) {
            var td = tasks.get(i);
            AgentTaskGraph task = new AgentTaskGraph();
            task.setRootSessionId(getRootSessionId(rootTaskId));
            task.setParentTaskId(rootTaskId);
            task.setGoal(td.goal());
            task.setInputContext(td.inputContext());
            task.setExpectedOutput(td.expectedOutput());
            task.setStatus("pending");
            task.setSortOrder(td.sortOrder());
            task.setCreatedAt(LocalDateTime.now());
            taskGraphMapper.insert(task);
            taskRecords.add(task);
        }

        // 2. 并行执行无依赖的子任务
        List<CompletableFuture<Void>> futures = taskRecords.stream()
                .filter(t -> !hasDependencies(t))
                .map(task -> CompletableFuture.runAsync(() -> executeTask(task), taskExecutor))
                .collect(Collectors.toList());

        // 3. 等待所有完成
        CompletableFuture.allOf(futures.toArray(new CompletableFuture[0])).join();

        // 4. 汇总
        List<AgentTaskGraph> completed = taskGraphMapper.selectList(
                new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<AgentTaskGraph>()
                        .eq(AgentTaskGraph::getParentTaskId, rootTaskId));

        // 5. 更新根任务状态
        AgentTaskGraph root = taskGraphMapper.selectById(rootTaskId);
        root.setStatus("completed");
        root.setCompletedAt(LocalDateTime.now());
        root.setOutputSummary(buildSummary(completed));
        taskGraphMapper.updateById(root);

        return new AgentOrchestrator.OrchestrationResult(true,
                root.getOutputSummary(),
                completed.stream().map(this::toMap).collect(Collectors.toList()));
    }

    private void executeTask(AgentTaskGraph task) {
        try {
            task.setStatus("running");
            task.setStartedAt(LocalDateTime.now());
            taskGraphMapper.updateById(task);

            // 实际执行：调用 Agent 的 LLM 处理
            // String result = aiServiceClient.chat(task.getAgentId(), task.getGoal(), task.getInputContext());

            task.setStatus("completed");
            task.setProgress(100);
            task.setCompletedAt(LocalDateTime.now());
            //task.setOutputSummary(result);
            taskGraphMapper.updateById(task);
        } catch (Exception e) {
            log.error("子任务执行失败: {}", task.getGoal(), e);
            task.setStatus("failed");
            task.setErrorMessage(e.getMessage());
            taskGraphMapper.updateById(task);
        }
    }
}
```

### 6.5 Phase 4 交付物清单

| 交付物 | 数量 |
|--------|------|
| SQL 迁移文件 | 2 个 |
| Entity | 1 个（AgentTaskGraph）|
| Mapper | 1 个 |
| 编排引擎 | 4 个（Orchestrator + 3 种执行器）|

## 十、前端实现总览

### 10.1 新增页面/组件

| 页面 | 路由 | 所属 Phase | 说明 |
|------|------|-----------|------|
| Skill 管理列表 | `/skill` | Phase 0 | Skill 的 CRUD、搜索、分类筛选 |
| Skill 详情/编辑 | `/skill/:id` | Phase 0 | 编辑 Skill 定义、绑定工具、导出 SKILL.md |
| Skill 版本历史 | `/skill/:id/versions` | Phase 0 | 版本列表、回滚操作 |
| Agent-Skill 绑定 | `/agent/:id/skills` | Phase 0 | 为 Agent 分配 Skill |
| 审批面板 | `/approval` | Phase 1 | 待审批列表、参数预览、批准/拒绝 |
| 角色管理 | `/admin/roles` | Phase 2 | 角色 CRUD、权限分配 |
| 工具用量 Dashboard | `/dashboard/tools` | Phase 3 | 调用量、成功率、耗时趋势 |
| 编排监控 | `/monitor/orchestration` | Phase 4 | 任务执行可视化、进度跟踪 |

### 10.2 前端 API 对接

```typescript
// 参考路径：web/src/api/skill.ts

export const skillApi = {
  // Phase 0
  list: (params: SkillQueryParams) => GET('/v1/skill', params),
  create: (data: SkillDTO) => POST('/v1/skill', data),
  update: (id: number, data: SkillDTO) => PUT(`/v1/skill/${id}`, data),
  delete: (id: number) => DELETE(`/v1/skill/${id}`),
  publish: (id: number) => POST(`/v1/skill/${id}/publish`),
  archive: (id: number, reason: string) => POST(`/v1/skill/${id}/archive`, { reason }),
  rollback: (id: number, version: number) => POST(`/v1/skill/${id}/rollback`, { version }),

  // 工具关联
  bindTools: (id: number, tools: ToolBinding[]) => POST(`/v1/skill/${id}/tools`, tools),
  getTools: (id: number) => GET(`/v1/skill/${id}/tools`),

  // Agent 绑定
  bindToAgent: (skillId: number, agentId: number) =>
    POST(`/v1/skill/${skillId}/agents/${agentId}`),
  getAgentSkills: (agentId: number) => GET(`/v1/skill/agent/${agentId}`),

  // SKILL.md 导出/导入
  exportSkill: (id: number) => GET(`/v1/skill/${id}/export`),
  importSkill: (markdown: string) => POST(`/v1/skill/import`, markdown, {
    headers: { 'Content-Type': 'text/plain' }
  }),

  // Phase 1
  getPendingApprovals: () => GET('/v1/mcp/approval/pending'),
  approve: (id: number, comment?: string) =>
    POST(`/v1/mcp/approval/${id}/approve`, { comment }),
  reject: (id: number, comment?: string) =>
    POST(`/v1/mcp/approval/${id}/reject`, { comment }),

};
```

### 10.3 审批面板 UI 规范

```
┌──────────────────────────────────────────────────┐
│  审批面板                      🔔 3 条待审批      │
├──────────────────────────────────────────────────┤
│                                                   │
│  ┌─ 审批项 ────────────────────────────────────┐  │
│  │  工具: export_docx                          │  │
│  │  Skill: 文档导出                            │  │
│  │  发起人: 张三 (2026-06-12 14:30)            │  │
│  │  参数: {"content":"...","template":"T001"}  │  │
│  │  理由: 用户要求导出标书为Word格式            │  │
│  │                                              │  │
│  │  [查看详情]    [批准]    [拒绝]              │  │
│  └──────────────────────────────────────────────┘  │
│                                                   │
│  ┌─ 审批项 ────────────────────────────────────┐  │
│  │  ...                                        │  │
│  └──────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────┘
```

---

## 十一、验收标准与测试策略

### 11.1 各 Phase 集成测试要点

| Phase | 测试类型 | 测试场景 |
|-------|---------|---------|
| Phase 0 | 单元 + 集成 | Skill CRUD、工具绑定/解绑、Agent 绑定、SkillManager 输出格式 |
| Phase 1 | 集成 + E2E | 审批拦截、待办创建、WebSocket 推送、批准/拒绝流程 |
| Phase 2 | 集成 | 角色权限 CRUD、McpToolEngine 用户级权限校验、越权拦截 |
| Phase 3 | 单元 + 集成 | ToolRecommender 推荐准确率、统计定时任务正确性 |
| Phase 4 | 集成 | 两种编排模式的子任务创建、并行执行、状态更新、depends_on 依赖解析 |

### 11.2 性能验收标准

| 指标 | 阈值 |
|------|------|
| SkillManager 注入延迟 | < 50ms (缓存命中) |
| ToolRecommender 推荐延迟 | < 200ms (50 工具以内) |
| 审批写入延迟 | < 100ms |
| 子 Agent 扇出延迟 | < 2s (3 个子任务以内) |

### 11.3 总体实施时间线

| Phase | 时间 | 人天 | 里程碑 |
|-------|------|------|--------|
| Phase 0 | 第 1 周 | 5 天 | Skill 分组注入 LLM，工具列表清晰可读 |
| Phase 1 | 第 2 周 | 3 天 | 敏感操作审批拦截上线 |
| Phase 2 | 第 2 周 | 3 天 | 用户级权限可配置 |
| Phase 3 | 第 3 周 | 2 天 | 智能工具推荐 + 统计分析 |
| Phase 4 | 第 3-4 周 | 5 天 | Agent 可拆解并行执行复杂任务 |
| **合计** | **4 周** | **22 人天** | |

> 注：各 Phase 之间存在依赖关系。Phase 0 是其他所有 Phase 的基础，建议优先完成。Phase 2（权限）可在 Phase 1 之后并行开发。

### 11.4 回滚方案

每个 Phase 的 Flyway 迁移文件必须提供回滚 SQL，放置在 `db/rollback/` 目录：

```sql
-- rollback/V028__create_skill_tables.sql
DROP TABLE IF EXISTS mcp_skill_stats;
DROP TABLE IF EXISTS mcp_skill_version;
DROP TABLE IF EXISTS mcp_agent_skill;
DROP TABLE IF EXISTS mcp_skill_tool;
DROP TABLE IF EXISTS mcp_skill;
```

回滚优先级：
1. 先回滚 Flyway 迁移
2. 再回退 Java 代码到上一版本
3. 最后验证数据完整性

---

## 附录 A：文件修改清单总表

| 文件路径 | 操作 | 所属 Phase |
|---------|------|-----------|
| `api/src/main/resources/db/migration/mysql/V028__create_skill_tables.sql` | 新增 | Phase 0 |
| `api/src/main/resources/db/migration/sqlite/V028__create_skill_tables.sql` | 新增 | Phase 0 |
| `api/.../entity/McpSkill.java` | 新增 | Phase 0 |
| `api/.../entity/McpSkillTool.java` | 新增 | Phase 0 |
| `api/.../entity/McpAgentSkill.java` | 新增 | Phase 0 |
| `api/.../entity/McpSkillVersion.java` | 新增 | Phase 0 |
| `api/.../entity/McpSkillStats.java` | 新增 | Phase 0 |
| `api/.../mapper/McpSkillMapper.java` | 新增 | Phase 0 |
| `api/.../mapper/McpSkillMapper.xml` | 新增 | Phase 0 |
| `api/.../mapper/McpSkillToolMapper.java` | 新增 | Phase 0 |
| `api/.../mapper/McpAgentSkillMapper.java` | 新增 | Phase 0 |
| `api/.../mapper/McpSkillVersionMapper.java` | 新增 | Phase 0 |
| `api/.../mapper/McpSkillStatsMapper.java` | 新增 | Phase 0 |
| `api/.../service/IMcpSkillService.java` | 新增 | Phase 0 |
| `api/.../service/impl/McpSkillServiceImpl.java` | 新增 | Phase 0 |
| `api/.../skill/SkillManager.java` | 新增 | Phase 0 |
| `api/.../skill/loader/SkillLoader.java` | 新增 | Phase 0 |
| `api/.../skill/script/SkillScriptRunner.java` | 新增 | Phase 0 |
| `api/.../skill/script/ScriptInput.java` | 新增 | Phase 0 |
| `api/.../controller/McpSkillController.java` | 新增 | Phase 0 |
| `api/.../mcp/McpToolEngine.java` | 修改 | Phase 0 |
| `api/.../mcp/McpApprovalEngine.java` | 新增 | Phase 1 |
| `api/.../entity/McpApproval.java` | 新增 | Phase 1 |
| `api/.../mapper/McpApprovalMapper.java` | 新增 | Phase 1 |
| `api/.../entity/SysRole.java` | 新增 | Phase 2 |
| `api/.../entity/SysUserRole.java` | 新增 | Phase 2 |
| `api/.../entity/SysRolePermission.java` | 新增 | Phase 2 |
| `api/.../service/IRoleService.java` | 新增 | Phase 2 |
| `api/.../controller/RoleController.java` | 新增 | Phase 2 |
| `api/.../skill/ToolRecommender.java` | 新增 | Phase 3 |
| `api/.../entity/McpToolStats.java` | 新增 | Phase 3 |
| `api/.../mapper/McpToolStatsMapper.java` | 新增 | Phase 3 |
| `api/.../mcp/ToolStatsCollector.java` | 新增 | Phase 3 |
| `api/.../entity/AgentTaskGraph.java` | 新增 | Phase 4 |
| `api/.../mapper/AgentTaskGraphMapper.java` | 新增 | Phase 4 |
| `api/.../orchestration/ReActLoopExecutor.java` | 新增 | Phase 0 |
| `api/.../orchestration/SubAgentExecutor.java` | 新增 | Phase 0 |
| `api/.../orchestration/TeamIntentMatcher.java` | 新增 | Phase 0 |
| `api/.../orchestration/TemplateExecutor.java` | 新增 | Phase 0 |
| `api/.../controller/ExpertTeamController.java` | 新增 | Phase 0 |
| `api/.../service/IExpertTeamService.java` | 新增 | Phase 0 |
| `api/.../service/impl/ExpertTeamServiceImpl.java` | 新增 | Phase 0 |
| `api/.../entity/ExpertTeamTemplate.java` | 新增 | Phase 0 |
| `api/.../entity/ExpertTeamExecLog.java` | 新增 | Phase 0 |
| `api/.../mapper/ExpertTeamTemplateMapper.java` | 新增 | Phase 0 |

统计：共新增 **53 个文件**，修改 **1 个核心文件**（McpToolEngine.java）。

## 附录 B：关键数据流对照

| 场景 | 数据流 | 涉及类 |
|------|--------|--------|
| 用户提问 → Agent 选择工具 | `用户输入 → Agent(ReAct) → SkillManager.listAgentToolsWithSkill() → LLM → 工具名(带前缀) → McpToolEngine.callTool()` | SkillManager, McpToolEngine |
| 敏感操作需审批 | `callTool() → need_approval__ 前缀检测 → McpApprovalEngine.createApproval() → WebSocket 推送 → 审批人批准 → 继续执行` | McpApprovalEngine, ApprovalWebSocketHandler |
| 专家团队模板编排 | `用户请求 → TeamIntentMatcher.match() → TemplateExecutor.execute() → 多阶段子Agent并行/串行执行 → 汇总报告` | TeamIntentMatcher, TemplateExecutor, SubAgentExecutor |
| 自由 ReAct 编排 | `用户复杂请求 → ReActLoopExecutor.execute() → LLM自主拆解 → 逐次调用SubAgentExecutor → 汇总结果` | ReActLoopExecutor, SubAgentExecutor |
| 模板并行编排 | `模板中 parallel=true → TemplateExecutor 内部 CompletableFuture.allOf → 汇总` | TemplateExecutor |

## 附录 C：配置项总览

```yaml
# application.yml — 组件参数
liteknow:
  skill:
    enabled: true                         # 启用 Skill 系统
    orchestration:
      max-concurrent-children: 3
      child-timeout-ms: 120000
      max-depth: 3
    approval:
      enabled: true
      websocket-topic: "/topic/approvals"
```

**说明**：Skill 编排和审批的**工具定义**（而非组件参数）存储在 `mcp_skill` / `mcp_approval` 表中。
