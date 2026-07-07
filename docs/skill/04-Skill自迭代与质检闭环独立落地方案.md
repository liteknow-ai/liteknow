# LiteKnow Skill 自迭代与质检闭环——独立落地方案

> 基于：`01-LiteKnow_Tool_Skill完整设计方案（参照Hermes）.md` 第五章  
> 范围：Skill 自动发现、生命周期管理（Curator）、质量评测三合一闭环  
> 依赖：Phase 0 Skill 基础数据层（mcp_skill 主表 + mcp_skill_stats 副表 + mcp_skill_tool 关联表）

---

## 目录

1. [架构总览](#一架构总览)
2. [数据模型](#二数据模型)
3. [Skill 自动发现触发器](#三skill-自动发现触发器)
4. [Skill 生命周期管理（Curator）](#四skill-生命周期管理curator)
5. [质量评测闭环](#五质量评测闭环)
6. [可观测性与监控](#六可观测性与监控)
7. [配置项](#七配置项)
8. [交付物清单与验收标准](#八交付物清单与验收标准)

---

## 一、架构总览

### 1.1 核心流程

```
┌─────────────────────────────────────────────────────────────────────┐
│                    Skill 自迭代与质检闭环                              │
│                                                                      │
│  ┌──────────────┐    ┌────────────────┐    ┌──────────────────┐     │
│  │ Agent 完成任务 │───▶│ 自动发现触发器   │───▶│ LLM 生成 Skill   │     │
│  │              │    │ (5+步/重复3次   │    │ 草案 → mcp_skill  │     │
│  │              │    │  /用户正反馈/    │    │ + mcp_skill_tool │     │
│  │              │    │  显式保存)      │    └────────┬─────────┘     │
│  └──────────────┘    └────────────────┘             │                │
│                                                      ▼                │
│  ┌──────────────┐    ┌────────────────┐    ┌──────────────────┐     │
│  │ 审批人        │◀───│ 审批通知(WS)    │◀───│ draft 待审批      │     │
│  │ 批准/拒绝     │───▶│                │    │                  │     │
│  └──────┬───────┘    └────────────────┘    └──────────────────┘     │
│         │                                                           │
│         ▼                                                           │
│  ┌──────────────────────────────────────────────────────────┐      │
│  │               published → 运行时使用                       │      │
│  │               │                                           │      │
│  │               ▼                                           │      │
│  │  ┌──────────────────┐    ┌───────────────────────────┐    │      │
│  │  │ Curator(每天3点)  │───▶│ 闲置>30d → stale          │    │      │
│  │  │                  │    │ 成功率<80% → 告警          │    │      │
│  │  │                  │    │ stale>90d → archived       │    │      │
│  │  └──────────────────┘    └───────────────────────────┘    │      │
│  └──────────────────────────────────────────────────────────┘      │
│         │                                                           │
│         ▼                                                           │
│  ┌──────────────────────────────────────────────────────────┐      │
│  │  三合一质检闭环(QualityInspectionOrchestrator)            │      │
│  │  ┌──────────┐    ┌──────────┐    ┌──────────────────┐    │      │
│  │  │ 召回测试  │───▶│ 评分<90  │───▶│ 自动调优+复测     │    │      │
│  │  │          │    │ 创建Eval │    │ improvement>15%  │    │      │
│  │  │          │    │ 更新Stats│    │ → 触发自迭代      │    │      │
│  │  └──────────┘    └──────────┘    └──────────────────┘    │      │
│  └──────────────────────────────────────────────────────────┘      │
└─────────────────────────────────────────────────────────────────────┘
```

### 1.2 模块依赖关系

```
skill-api（skill-core 模块）
├── skill/
│   ├── SkillAutoDiscoveryTrigger.java   # 自动发现触发器（Phase 6）
│   └── SkillCurator.java                # 后台守护（Phase 6）
├── eval/
│   └── QualityInspectionOrchestrator.java # 三合一质检（Phase 7）
├── controller/
│   └── MonitorController.java           # 可观测性 API（Phase 7）
└── mapper/
    ├── McpSkillAutoDiscoveryMapper.java # 自动发现 Mapper（Phase 6）
    └── McpSkillEvalMapper.java          # 评测 Mapper（Phase 7）
```

### 1.3 数据流

| 场景 | 数据流 | 涉及类 |
|------|--------|--------|
| Skill 自动发现 | `Agent 完成任务 → SkillAutoDiscoveryTrigger.afterAgentCompletion() → LLM 生成草案 → 写入 mcp_skill(主表) + mcp_skill_stats(副表) → 推送审批` | SkillAutoDiscoveryTrigger |
| Curator 维护 | `每天凌晨3点 → SkillCurator.curatorRound() → LEFT JOIN mcp_skill_stats → 闲置检测(>30d→stale) → 成功率检测(<80%→告警) → 过期归档(>90d→archive)` | SkillCurator |
| 质检闭环 | `召回测试完成 → QualityInspectionOrchestrator → 评分<90 → 调优 → 复测 → 评测对比 → 更新 mcp_skill_stats.last_eval_score` | QualityInspectionOrchestrator |

### 1.4 与 Hermes 自迭代的本质差异

Hermes Agent 的自迭代模式是「个人效率工具」——Agent 为自己创建新工具，自动注册立即使用。

LiteKnow 的自迭代是「组织效率工具」——Agent 为团队沉淀工作流，**必须经过审批才能生效**。

```
Hermes:                                   LiteKnow:
  Agent 发现缺工具                              Agent 发现重复模式
    │                                             │
    ├─ LLM 写代码创建新工具                        ├─ 记录到 mcp_skill_auto_discovery
    ├─ 注册到文件系统                               ├─ LLM 生成 Skill 草案
    └─ 同一轮 Loop 立即使用                        └─ 推送待办给管理员审批
                                                       │
                                                       ├─ 审批通过 → 发布 Skill
                                             Hermes 做  └─ 审批拒绝 → 归档草案
                                            不到的：
                                                      ✅ 版本管理（可回滚）
                                                      ✅ 权限控制（谁可以用）
                                                      ✅ 质量评测（效果可度量）
```

**设计意图**：

| 维度 | Hermes | LiteKnow |
|------|--------|---------|
| 目标用户 | 个人开发者 | 企业组织 |
| 创建方式 | Agent 自动创建 | Agent 建议 + 管理员审批 |
| 生效范围 | 当前 Agent 自己 | 所有被授权的 Agent |
| 版本管理 | Git commit | DB 版本表 + 回滚 |
| 质量保障 | 调用即用 | 审批 + 质检闭环 |
| 安全控制 | 无 | RBAC + 审批流 |

---

## 二、数据模型

### 2.1 新增表总览

| 表名 | 所属模块 | 说明 |
|------|---------|------|
| `mcp_skill_auto_discovery` | Phase 6 | Skill 自动发现日志表 |
| `mcp_skill_eval` | Phase 7 | Skill 质量评测表 |

`mcp_skill_stats` 副表中的评测相关字段（last_eval_score / last_eval_id / last_eval_at）由质检闭环写入，详见 Phase 0 建表。

### 2.2 MySQL 迁移文件

#### V034：Skill 自动发现日志表

```sql
-- ============================================================
-- V034: Skill 自动发现日志表
-- ============================================================

CREATE TABLE IF NOT EXISTS `mcp_skill_auto_discovery` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT,
    `session_id`      VARCHAR(64)  NOT NULL,
    `agent_id`        BIGINT       NOT NULL,
    `trigger_type`    VARCHAR(30)  NOT NULL
                      COMMENT 'complex_task(5+步)/repeat_pattern(重复3次)'
                      '/user_feedback(用户纠正)/explicit_save(用户要求保存)',
    `discovered_name` VARCHAR(200) DEFAULT NULL COMMENT '自动生成的Skill名称建议',
    `discovered_desc` TEXT         DEFAULT NULL COMMENT '自动生成的Skill描述',
    `tool_sequence`   JSON         NOT NULL COMMENT '使用的工具序列[{tool, order, params_summary}]',
    `execution_path`  TEXT         DEFAULT NULL COMMENT 'ReAct执行路径摘要',
    `success_metric`  DECIMAL(5,2) DEFAULT NULL COMMENT '成功率/满意度',
    `draft_generated` INT          DEFAULT 0 COMMENT '是否已生成Skill草案',
    `draft_skill_id`  BIGINT       DEFAULT NULL COMMENT '生成的Skill ID',
    `approved`        INT          DEFAULT 0 COMMENT '是否已审批',
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (`id`),
    KEY `idx_agent` (`agent_id`),
    KEY `idx_trigger` (`trigger_type`),
    KEY `idx_draft` (`draft_skill_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Skill自动发现日志表';
```

#### V035：Skill 质量评测表

```sql
-- ============================================================
-- V035: Skill 质量评测表
-- ============================================================

CREATE TABLE IF NOT EXISTS `mcp_skill_eval` (
    `id`                 BIGINT       NOT NULL AUTO_INCREMENT,
    `skill_id`           BIGINT       NOT NULL COMMENT '被评测的Skill',
    `eval_type`          VARCHAR(20)  NOT NULL COMMENT 'periodic(定时)/manual(手动)/agent(Agent触发)',
    `accuracy_score`     DECIMAL(5,2) DEFAULT NULL COMMENT '准确度(0-100)',
    `completeness_score` DECIMAL(5,2) DEFAULT NULL COMMENT '完整度(0-100)',
    `relevance_score`    DECIMAL(5,2) DEFAULT NULL COMMENT '相关度(0-100)',
    `efficiency_score`   DECIMAL(5,2) DEFAULT NULL COMMENT '效率(0-100)',
    `overall_score`      DECIMAL(5,2) DEFAULT NULL COMMENT '综合得分',
    `issues`             JSON         DEFAULT NULL COMMENT '问题列表[{type, description, severity}]',
    `suggestions`        TEXT         DEFAULT NULL COMMENT '优化建议',
    `eval_context`       TEXT         DEFAULT NULL COMMENT '评测上下文(测试用例+结果)',
    `evaluated_by`       BIGINT       DEFAULT NULL COMMENT '评测人(空=自动评测)',
    `created_at`         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (`id`),
    KEY `idx_skill` (`skill_id`),
    KEY `idx_score` (`overall_score`),
    CONSTRAINT `fk_eval_skill` FOREIGN KEY (`skill_id`) REFERENCES `mcp_skill`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Skill质量评测记录表';
```

### 2.3 SQLite 迁移文件

#### V034：Skill 自动发现日志表（SQLite）

```sql
-- ============================================================
-- V034: Skill 自动发现日志表（SQLite）
-- ============================================================

CREATE TABLE IF NOT EXISTS mcp_skill_auto_discovery (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id        TEXT    NOT NULL,
    agent_id          INTEGER NOT NULL,
    trigger_type      TEXT    NOT NULL,
    discovered_name   TEXT,
    discovered_desc   TEXT,
    tool_sequence     TEXT    NOT NULL,
    execution_path    TEXT,
    success_metric    REAL,
    draft_generated   INTEGER DEFAULT 0,
    draft_skill_id    INTEGER,
    approved          INTEGER DEFAULT 0,
    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_discovery_agent ON mcp_skill_auto_discovery(agent_id);
CREATE INDEX IF NOT EXISTS idx_discovery_trigger ON mcp_skill_auto_discovery(trigger_type);
```

#### V035：Skill 质量评测表（SQLite）

```sql
-- ============================================================
-- V035: Skill 质量评测表（SQLite）
-- ============================================================

CREATE TABLE IF NOT EXISTS mcp_skill_eval (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    skill_id           INTEGER NOT NULL,
    eval_type          TEXT    NOT NULL,
    accuracy_score     REAL,
    completeness_score REAL,
    relevance_score    REAL,
    efficiency_score   REAL,
    overall_score      REAL,
    issues             TEXT,
    suggestions        TEXT,
    eval_context       TEXT,
    evaluated_by       INTEGER,
    created_at         TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_eval_skill ON mcp_skill_eval(skill_id);
CREATE INDEX IF NOT EXISTS idx_eval_score ON mcp_skill_eval(overall_score);
```

### 2.4 Java Entity

#### McpSkillAutoDiscovery.java

```java
package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@TableName("mcp_skill_auto_discovery")
public class McpSkillAutoDiscovery {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private String sessionId;
    private Long agentId;
    private String triggerType;

    private String discoveredName;
    private String discoveredDesc;
    private String toolSequence;
    private String executionPath;
    private BigDecimal successMetric;

    private Integer draftGenerated;
    private Long draftSkillId;
    private Integer approved;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
```

#### McpSkillEval.java

```java
package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@TableName("mcp_skill_eval")
public class McpSkillEval {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private Long skillId;
    private String evalType;

    private BigDecimal accuracyScore;
    private BigDecimal completenessScore;
    private BigDecimal relevanceScore;
    private BigDecimal efficiencyScore;
    private BigDecimal overallScore;

    private String issues;
    private String suggestions;
    private String evalContext;
    private Long evaluatedBy;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
```

### 2.5 Mapper 接口

#### McpSkillAutoDiscoveryMapper.java

```java
package com.ailite.mapper;

import com.ailite.model.entity.McpSkillAutoDiscovery;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface McpSkillAutoDiscoveryMapper extends BaseMapper<McpSkillAutoDiscovery> {

    @Select("SELECT * FROM mcp_skill_auto_discovery WHERE agent_id = #{agentId} AND approved = 0 ORDER BY created_at DESC")
    List<McpSkillAutoDiscovery> selectPendingByAgent(@Param("agentId") Long agentId);

    @Select("SELECT * FROM mcp_skill_auto_discovery WHERE draft_generated = 0 AND created_at >= datetime('now', '-7 days') ORDER BY created_at ASC")
    List<McpSkillAutoDiscovery> selectUngeneratedDrafts();
}
```

#### McpSkillEvalMapper.java

```java
package com.ailite.mapper;

import com.ailite.model.entity.McpSkillEval;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface McpSkillEvalMapper extends BaseMapper<McpSkillEval> {

    @Select("SELECT * FROM mcp_skill_eval WHERE skill_id = #{skillId} ORDER BY created_at DESC LIMIT 10")
    List<McpSkillEval> selectRecentBySkill(@Param("skillId") Long skillId);

    @Select("SELECT * FROM mcp_skill_eval WHERE overall_score < #{threshold} AND created_at >= datetime('now', '-30 days') ORDER BY overall_score ASC")
    List<McpSkillEval> selectLowScoreEvals(@Param("threshold") double threshold);
}
```

### 2.6 回滚 SQL

```sql
-- rollback/V034__add_skill_auto_discovery.sql
DROP TABLE IF EXISTS mcp_skill_auto_discovery;

-- rollback/V035__create_skill_eval_table.sql
DROP TABLE IF EXISTS mcp_skill_eval;
```

---

## 三、Skill 自动发现触发器

### 3.1 功能说明

Agent 完成任务后自动检测是否可复用为 Skill。支持四种触发条件：

| 条件 | 说明 | 阈值 |
|------|------|------|
| `complex_task` | 复杂任务（多工具组合） | ≥ 5 步工具调用且全部成功 |
| `repeat_pattern` | 重复模式 | 同一工具序列重复 ≥ 3 次 |
| `user_feedback` | 用户正反馈 | 用户明确表示满意/赞赏 |
| `explicit_save` | 用户要求保存 | 用户要求"把这个保存为 skill" |

### 3.2 代码实现

```java
package com.ailite.skill;

import com.ailite.mapper.McpSkillAutoDiscoveryMapper;
import com.ailite.mapper.McpSkillMapper;
import com.ailite.mapper.McpCallLogMapper;
import com.ailite.model.entity.McpSkill;
import com.ailite.model.entity.McpCallLog;
import com.ailite.mcp.McpToolEngine;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.*;
import java.util.concurrent.CompletableFuture;

/**
 * Skill 自动发现触发器
 * <p>
 * Agent 完成任务后自动检测是否可复用为 Skill。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SkillAutoDiscoveryTrigger {

    private final McpSkillAutoDiscoveryMapper discoveryMapper;
    private final McpSkillMapper skillMapper;
    private final McpCallLogMapper callLogMapper;

    /**
     * Agent 完成任务后调用
     * session: 会话信息
     * toolCalls: 本次会话中的工具调用列表
     * userFeedback: 用户反馈（可选）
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

        if (triggers.isEmpty()) return;

        // 异步生成 Skill 草案
        CompletableFuture.runAsync(() ->
                generateSkillDraft(session, result, triggers.get(0)));
    }

    private void generateSkillDraft(AgentSession session, AgentCompletionResult result,
                                     String triggerType) {
        // 1. 记录发现日志
        McpSkillAutoDiscovery log = new McpSkillAutoDiscovery();
        log.setSessionId(session.sessionId());
        log.setAgentId(session.agentId());
        log.setTriggerType(triggerType);
        log.setToolSequence(toJson(result.getToolSequence()));
        log.setSuccessMetric(result.getSuccessRate());
        discoveryMapper.insert(log);

        // 2. 调用 LLM 生成 Skill 草案（通过 Python AI service）
        // String draftJson = aiServiceClient.generateSkillDraft(result.getToolSequence());

        // 3. 解析 LLM 返回，创建 Skill
        // McpSkill draft = parseDraft(draftJson);
        // draft.setProvenance("agent");
        // draft.setCreatedByAgentId(session.agentId());
        // draft.setState("draft");
        // skillMapper.insert(draft);

        // 4. 建立 Skill-工具关联
        // for (ToolRef ref : result.getToolSequence()) {
        //     skillToolMapper.insert(skillId, ref.toolId(), ref.sortOrder(), ...);
        // }

        // 5. 更新发现日志的 draft_skill_id
        // log.setDraftGenerated(1);
        // log.setDraftSkillId(draft.getId());
        // discoveryMapper.updateById(log);

        // 6. 推送审批通知
        // notificationService.pushApprovalNotice(
        //     "新的 Skill 草案待审批",
        //     "Agent 自动发现了一个工作流模式",
        //     "/skill/approve/" + draft.getId());
    }

    public record AgentSession(String sessionId, Long agentId, Long userId, Long tenantId) {}
    public record AgentCompletionResult(
            int toolCallCount,
            boolean allSuccess,
            int repeatPatternCount,
            boolean hasUserFeedback,
            AgentUserFeedback userFeedback,
            boolean isExplicitSaveRequest,
            float successRate,
            List<Map<String, Object>> toolSequence) {}
    public record AgentUserFeedback(boolean isPositive, String content) {}
}
```

### 3.3 触发时机

在 Agent 的 ReAct 循环结束后调用：

```java
// Agent 主循环中
public String execute(AgentSession session, String userInput) {
    // ... ReAct 迭代 ...
    AgentCompletionResult result = buildResult(toolCalls, userFeedback);

    // 触发自动发现（异步，不阻塞主流程）
    skillAutoDiscoveryTrigger.afterAgentCompletion(session, result);

    return finalResponse;
}
```

### 3.4 产出物升级：从 Skill 到专家团队模板

自动发现触发器当前的产出物是 Skill（工具分组）。在此基础上增加第二种产出物——**专家团队模板**（多 Agent 编排）：

```
检测到重复模式
    │
    ├─ LLM 评估：适合包装为 Skill 还是专家团队模板？
    │     │
    │     ├─ 简单工具组合（1-2 步，无分支）
    │     │     └─ 生成 Skill 草案（原有逻辑）
    │     │
    │     └─ 多步骤 + 有依赖分支（≥3 步，有串行/并行关系）
    │           └─ 生成专家团队模板草案（新增逻辑）
    │                 ├─ team: 子 Agent 角色定义
    │                 ├─ flow: 串行/并行阶段编排
    │                 └─ aggregation: 结果汇总策略
    │
    └─ 两种草案都推送给管理员审批
```

两种产出物的选择由 LLM 评估决定。LLM 判断依据：

```
评估 prompt 逻辑：
  - 工具调用是顺序执行、没有分支？
    → Skill（简单工具分组）
  - 工具有依赖关系、可并行、需要不同角色？
    → 专家团队模板（多 Agent 编排）
```

产出物对比：

| 维度 | Skill（工具分组） | 专家团队模板（多 Agent 编排） |
|------|-----------------|--------------------------|
| 粒度 | 单层工具分组 | 多层 Agent 编排 |
| 编排能力 | 无（LLM 自行决定调用顺序） | flow 定义串行/并行阶段 |
| 适用场景 | "搜索→分析→回答" | "解析→合规审查+风险分析→报告生成" |
| Token 消耗 | 低（无子 Agent 开销） | 中（子 Agent 独立 ReAct） |
| 确定性 | LLM 每次可能选不同工具 | 模板固定编排路径 |

自迭代发现日志表增加产出物类型字段：

```sql
ALTER TABLE mcp_skill_auto_discovery ADD COLUMN (
    output_type   VARCHAR(20) DEFAULT 'skill'
                  COMMENT '产出物类型: skill/expert_team',
    draft_team_id BIGINT DEFAULT NULL COMMENT '专家团队模板 ID(output_type=expert_team)'
);
```

---

## 四、Skill 生命周期管理（Curator）

### 4.1 状态机

```
  draft ──(审批通过)──▶ published ──(闲置>30d)──▶ stale ──(>90d)──▶ archived
   │                      │                                              │
   │                      │ (成功率<80%)                                 │
   │                      ├──▶ 告警通知                                  │
   │                      │                                              │
   └──(编辑)──▶ draft     └──(pin=1 保护)                                │
                                                                         │
   archived ──(管理员恢复)──▶ draft                                       │
```

### 4.2 代码实现

```java
package com.ailite.skill;

import com.ailite.mapper.McpSkillMapper;
import com.ailite.mapper.McpSkillStatsMapper;
import com.ailite.model.entity.McpSkill;
import com.ailite.model.entity.McpSkillStats;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;

/**
 * Skill 后台守护（Curator）
 * <p>
 * 定期检查所有已发布的 Skill，执行生命周期管理：
 * - 闲置 30 天 → stale 标记
 * - 成功率 < 80% → 告警
 * - stale 90 天 → 归档
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SkillCurator {

    private final McpSkillMapper skillMapper;
    private final McpSkillStatsMapper skillStatsMapper;

    @Scheduled(cron = "0 0 3 * * ?") // 每天凌晨3点
    public void curatorRound() {
        List<McpSkill> skills = skillMapper.selectByState("published");

        for (McpSkill skill : skills) {
            if (skill.getPinned() == 1) continue;

            McpSkillStats stats = skill.getStats();
            if (stats == null) {
                stats = skillStatsMapper.selectOne(
                        new LambdaQueryWrapper<McpSkillStats>()
                                .eq(McpSkillStats::getSkillId, skill.getId()));
                if (stats == null) continue;
                skill.setStats(stats);
            }

            // 1. 闲置检测 → stale
            if (isIdle(stats)) {
                backupSnapshot(skill);

                skill.setState("stale");
                skill.setStaleAt(LocalDateTime.now());
                skill.setChangelog("系统自动标记为过时（" + calcIdleDays(stats) + "天未使用）");
                skillMapper.updateById(skill);

                log.warn("Skill 已标记为过时: id={}, name={}, idleDays={}",
                        skill.getId(), skill.getName(), calcIdleDays(stats));
                continue;
            }

            // 2. 成功率检测
            if (isLowSuccessRate(stats)) {
                log.warn("Skill 成功率偏低: id={}, name={}, rate={}%",
                        skill.getId(), skill.getName(), stats.getSuccessRate());
            }
        }

        // 3. stale → archive
        List<McpSkill> staleSkills = skillMapper.selectByState("stale");
        for (McpSkill skill : staleSkills) {
            if (skill.getPinned() == 1) continue;
            if (isLongStale(skill)) {
                backupSnapshot(skill);
                skill.setState("archived");
                skill.setArchivedAt(LocalDateTime.now());
                skill.setArchiveReason("系统自动归档（stale超过90天）");
                skillMapper.updateById(skill);
            }
        }
    }

    private boolean isIdle(McpSkillStats stats) {
        return stats.getLastUsedAt() != null
                && calcIdleDays(stats) > 30;
    }

    private long calcIdleDays(McpSkillStats stats) {
        return Duration.between(stats.getLastUsedAt(), LocalDateTime.now()).toDays();
    }

    private boolean isLowSuccessRate(McpSkillStats stats) {
        if (stats.getUseCount() == null || stats.getUseCount() <= 10) return false;
        BigDecimal rate = stats.getSuccessRate();
        return rate != null && rate.doubleValue() < 80.0;
    }

    private boolean isLongStale(McpSkill skill) {
        return skill.getStaleAt() != null
                && Duration.between(skill.getStaleAt(), LocalDateTime.now()).toDays() > 90;
    }

    private void backupSnapshot(McpSkill skill) {
        try {
            skill.setSnapshotBackup(com.alibaba.fastjson2.JSON.toJSONString(skill));
        } catch (Exception e) {
            log.error("备份 Skill 快照失败: id={}", skill.getId(), e);
        }
    }
}
```

### 4.3 McpSkillMapper 补充方法

```java
// McpSkillMapper.java 中需要新增的查询方法
@Select("SELECT * FROM mcp_skill WHERE state = #{state}")
List<McpSkill> selectByState(@Param("state") String state);
```

```xml
<!-- McpSkillMapper.xml 中对应的 LEFT JOIN 查询 -->
<select id="selectByState" resultMap="skillWithStatsMap">
    SELECT
        s.id,
        s.name,
        s.display_name,
        s.description,
        s.category,
        s.state,
        s.pinned,
        s.stale_at,
        s.version,
        st.use_count,
        st.success_count,
        st.last_used_at,
        st.last_eval_score,
        st.last_eval_at
    FROM mcp_skill s
    LEFT JOIN mcp_skill_stats st ON st.skill_id = s.id
    WHERE s.state = #{state}
</select>
```

---

## 五、质量评测闭环

### 5.1 功能说明

三合一体质检验收闭环：召回测试发现问题 → Agent 自动调优 → 复测验证 → 效果评测 → 沉淀 Skill。

评测维度：

| 维度 | 字段 | 说明 |
|------|------|------|
| 准确度 | `accuracy_score` | 工具输出与期望结果的匹配程度 |
| 完整度 | `completeness_score` | 是否覆盖所有必要的参数和步骤 |
| 相关度 | `relevance_score` | 工具选择是否合理 |
| 效率 | `efficiency_score` | 执行效率（耗时/资源消耗） |
| 综合 | `overall_score` | 加权综合得分 |

### 5.2 代码实现

```java
package com.ailite.eval;

import com.ailite.mapper.McpSkillEvalMapper;
import com.ailite.mapper.McpSkillMapper;
import com.ailite.mapper.McpSkillStatsMapper;
import com.ailite.model.entity.McpSkill;
import com.ailite.model.entity.McpSkillEval;
import com.ailite.skill.SkillAutoDiscoveryTrigger;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.List;

/**
 * 三合一体质检验收闭环
 * <p>
 * 召回测试发现问题 → Agent 自动调优 → 复测验证 → 效果评测 → 沉淀 Skill
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class QualityInspectionOrchestrator {

    private final McpSkillEvalMapper evalMapper;
    private final McpSkillMapper skillMapper;
    private final McpSkillStatsMapper skillStatsMapper;
    private final SkillAutoDiscoveryTrigger discoveryTrigger;

    @Async
    public void onRecallTestCompleted(Long testId, RecallTestResult result) {
        if (result.getOverallAccuracy() >= 90.0) return; // 质量达标

        // 1. 创建评测记录
        McpSkillEval eval = new McpSkillEval();
        eval.setSkillId(result.getSkillId());
        eval.setEvalType("periodic");
        eval.setAccuracyScore(result.getOverallAccuracy());
        eval.setIssues(toJson(result.getIssues()));
        eval.setOverallScore(result.getOverallAccuracy());
        evalMapper.insert(eval);

        // 2. 更新副表的最新评测得分（高频写入不碰主表）
        skillStatsMapper.ensureStatsExist(result.getSkillId());
        skillStatsMapper.updateEvalScore(
            result.getSkillId(), result.getOverallAccuracy(), eval.getId());

        // 3. 如果效果显著提升，触发 Skill 自迭代
        if (result.getImprovement() != null && result.getImprovement() > 15.0) {
            // discoveryTrigger.createTuningSkill(...);
        }
    }

    /**
     * 基于关键词的简单评分（后续可替换为 embedding 语义评分）
     */
    public BigDecimal keywordScore(String input, String expected) {
        if (input == null || expected == null) return BigDecimal.ZERO;
        String[] expectedKeywords = expected.toLowerCase().split("[\\s,，、]+");
        int matchCount = 0;
        for (String kw : expectedKeywords) {
            if (kw.length() < 2) continue;
            if (input.toLowerCase().contains(kw)) matchCount++;
        }
        return BigDecimal.valueOf(matchCount * 100.0 / Math.max(expectedKeywords.length, 1));
    }

    public record RecallTestResult(
            Long skillId,
            BigDecimal overallAccuracy,
            BigDecimal improvement,
            List<RecallIssue> issues) {}

    public record RecallIssue(
            String type,
            String description,
            String severity) {}
}
```

### 5.3 McpSkillStatsMapper 补充方法

```java
// McpSkillStatsMapper.java 中质检闭环需要的方法
@Update("UPDATE mcp_skill_stats SET last_eval_score = #{score}, last_eval_id = #{evalId}, last_eval_at = NOW() WHERE skill_id = #{skillId}")
void updateEvalScore(@Param("skillId") Long skillId, @Param("score") BigDecimal score, @Param("evalId") Long evalId);

@Insert("INSERT IGNORE INTO mcp_skill_stats (skill_id, use_count, success_count) VALUES (#{skillId}, 0, 0)")
void ensureStatsExist(@Param("skillId") Long skillId);
```

---

## 六、可观测性与监控

### 6.1 MonitorController

```java
package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.mapper.McpCallLogMapper;
import com.ailite.mapper.McpSkillMapper;
import com.ailite.mcp.McpToolEngine;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;

@RestController
@RequestMapping("/v1/monitor")
@RequiredArgsConstructor
public class MonitorController {

    private final McpToolEngine mcpToolEngine;
    private final McpSkillMapper skillMapper;
    private final McpCallLogMapper callLogMapper;

    @GetMapping("/dashboard")
    public Result<DashboardVO> getDashboard() {
        DashboardVO vo = new DashboardVO();
        vo.setTodayCalls(callLogMapper.countTodayCalls());
        vo.setToolSuccessRate(callLogMapper.calcSuccessRate24h());
        vo.setActiveAgents(callLogMapper.countActiveAgents24h());
        vo.setTopTools(callLogMapper.selectTopTools(5));
        vo.setAlerts(buildAlerts());
        vo.setTopSkills(skillMapper.selectTopSkills(5));
        return Result.success(vo);
    }

    @GetMapping("/metrics/tool")
    public Result<List<McpToolStats>> getToolStats(
            @RequestParam(required = false) Long toolId,
            @RequestParam(defaultValue = "7") int days) {
        return Result.success(statsService.getToolStats(toolId, days));
    }

    private List<AlertVO> buildAlerts() {
        // 工具成功率 < 80% 告警
        // Skill 闲置 > 30 天告警
        // ...
    }

    @Data
    public static class DashboardVO {
        private long todayCalls;
        private BigDecimal toolSuccessRate;
        private int activeAgents;
        private List<?> topTools;
        private List<?> alerts;
        private List<?> topSkills;
    }

    @Data
    public static class AlertVO {
        private String type;
        private String message;
        private String severity;
        private String createdAt;
    }

    @Data
    public static class McpToolStats {
        private Long toolId;
        private String toolName;
        private long callCount;
        private BigDecimal successRate;
        private BigDecimal avgDuration;
    }
}
```

### 6.2 可观测性配置

```yaml
monitoring:
  alerts:
    tool-success-rate-threshold: 80.0   # 工具成功率告警阈值
    skill-idle-days-threshold: 30       # Skill 闲置告警天数
  dashboard:
    refresh-interval-seconds: 30        # Dashboard 自动刷新间隔
```

---

## 七、配置项

### 7.1 分层原则

| 配置 | 存储位置 | 说明 |
|------|---------|------|
| 闲置/归档阈值 | `mcp_skill` 表 `lifecycle_config` 字段 | 按 Skill 独立配置 |
| 成功率阈值 | `mcp_skill_stats` 表 | 按 Skill 统计 + 阈值告警 |
| 组件参数 | `application.yml`（下方） | 定时任务、刷新间隔等 |

### 7.2 组件参数（application.yml）

```yaml
# application.yml — SkillAutoDiscoveryTrigger / SkillCurator 组件参数
liteknow:
  skill:
    auto-discovery:
      enabled: true                         # 启用自动发现
      complex-task-min-tools: 5             # 复杂任务最少工具数
      repeat-pattern-min-count: 3           # 重复模式最小次数
      draft-llm-model: "qwen2.5-7b"         # 草案生成模型
    curator:
      enabled: true                         # 启用自动维护
      schedule: "0 0 3 * * ?"               # 每天凌晨3点
    monitoring:
      dashboard-refresh-seconds: 30         # Dashboard 刷新间隔
```

**移除说明**：
- `curator.idle-threshold-days` / `stale-archive-days`：已移至 `mcp_skill` 表的 `lifecycle_config` JSON 字段，支持按 Skill 独立配置，通过 Skill 编辑 API 管理。
- `curator.low-success-rate` / `monitoring.tool-success-threshold`：已移至 `mcp_skill_stats` 表，由质检引擎比较统计值与 Skill 级别阈值。
- 对应 V041 迁移：`mcp_skill` 表新增 `lifecycle_config` 列。

---

## 八、交付物清单与验收标准

### 8.1 交付物清单

| 交付物 | 数量 | 所属 |
|--------|------|------|
| SQL 迁移文件（MySQL） | 2 个 | Phase 6+7 |
| SQL 迁移文件（SQLite） | 2 个 | Phase 6+7 |
| Entity（McpSkillAutoDiscovery, McpSkillEval） | 2 个 | Phase 6+7 |
| Mapper（McpSkillAutoDiscoveryMapper, McpSkillEvalMapper） | 2 个 | Phase 6+7 |
| SkillAutoDiscoveryTrigger | 1 个 | Phase 6 |
| SkillCurator | 1 个 | Phase 6 |
| QualityInspectionOrchestrator | 1 个 | Phase 7 |
| MonitorController | 1 个 | Phase 7 |
| DashboardVO | 1 个 | Phase 7 |

### 8.2 集成测试要点

| 模块 | 测试类型 | 测试场景 |
|------|---------|---------|
| 自动发现 | 集成 | 触发条件判断（5+步/重复3次/正反馈/显式保存）、LLM 生成草案、写入 mcp_skill + mcp_skill_tool |
| Curator | 集成 | 闲置 30 天 → stale 标记、成功率 < 80% → 告警日志、stale 90 天 → archive |
| 质检闭环 | 集成 | 召回测试触发、评测记录创建、副表 last_eval_score 更新、improvement > 15% 自迭代触发 |
| 监控 | 集成 | Dashboard 数据聚合、告警规则正确性 |

### 8.3 性能验收标准

| 指标 | 阈值 |
|------|------|
| 自动发现检测延迟 | 异步（不阻塞主流程） |
| Curator 全量扫描耗时 | < 30s（1000 Skill 以内） |
| 评测写入延迟 | < 100ms |
| Dashboard 查询延迟 | < 500ms |

### 8.4 回滚方案

回滚 SQL 见第 2.6 节。回滚优先级：

1. 先回滚 Flyway 迁移（DROP TABLE mcp_skill_eval / mcp_skill_auto_discovery）
2. 再回退 Java 代码到上一版本
3. 最后验证数据完整性（mcp_skill 主表和 mcp_skill_stats 副表不受影响）
