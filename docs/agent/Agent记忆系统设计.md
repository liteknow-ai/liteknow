# LiteKnow Agent 记忆系统——独立落地方案

> 基于：`01-LiteKnow_Tool_Skill完整设计方案（参照Hermes）.md` 第四章  
> 范围：三层记忆架构（短期/长期/Session搜索）的完整实现  
> 依赖：Phase 0 Skill 基础数据层（依赖 McpToolEngine 调用链，但不阻塞其他 Phase）

---

## 目录

1. [架构总览](#一架构总览)
2. [数据模型](#二数据模型)
3. [短期记忆（L1）](#三短期记忆l1)
4. [长期记忆（L2）](#四长期记忆l2)
5. [Session 搜索（L3）](#五session-搜索l3)
6. [MemoryInjector：组装与注入](#六memoryinjector组装与注入)
7. [API 端点](#七api-端点)
8. [集成到 Agent 调用链](#八集成到-agent-调用链)
9. [配置项](#九配置项)
10. [交付物清单与验收标准](#十交付物清单与验收标准)

---

## 一、架构总览

### 1.1 三层记忆架构

```
┌─────────────────────────────────────────────────────────────────┐
│                    LiteKnow Agent 记忆系统                        │
│                                                                  │
│  L1: 短期记忆（会话内）                                          │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │  存储: Redis (key=memory:{tenant}:{agent}:{user}:{session})  │    │
│  │  容量: 最后 N 轮对话（默认 20 轮 ≈ 4K tokens）             │    │
│  │  TTL: 会话超时（默认 1 小时，活跃续期）                     │    │
│  │  注入: 直接拼入 system prompt                                │    │
│  │  淘汰: Token 超限 → 自动摘要压缩 → bookend 模式             │    │
│  └─────────────────────────────────────────────────────────┘    │
│                           │                                      │
│                           v                                      │
│  L2: 长期记忆（跨会话持久化）                                    │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │  存储: MySQL (agent_long_term_memory 表)                    │    │
│  │         + Milvus (embedding 向量索引，可选)                 │    │
│  │  类型: 偏好/preference | 事实/fact | 实体/entity           │    │
│  │         | 业务规则/business_rule | 流程/workflow            │    │
│  │  分级: 重要性 1-10（≥8 常驻注入 prompt；<8 按需检索）       │    │
│  │  淘汰: TTL 过期 | 置信度衰减 | 访问频率冷数据               │    │
│  └─────────────────────────────────────────────────────────┘    │
│                           │                                      │
│                           v                                      │
│  L3: Session 搜索（历史对话检索）                                │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │  存储: MySQL (agent_conversation_memory 表全文检索)         │    │
│  │         或 ES (对话摘要索引，可选)                          │    │
│  │  场景: "我上次问的那个质检标准是什么" → 搜索历史会话       │    │
│  │  实现: 关键词 LIKE 或 ES match 查询                        │    │
│  │  接口: 注册为 session_search 工具，Agent 可直接调用        │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

### 1.2 三种记忆的对比

| 维度 | L1 短期记忆 | L2 长期记忆 | L3 Session 搜索 |
|------|------------|------------|----------------|
| **存储** | Redis（内存） | MySQL + 可选 Milvus | MySQL / 可选 ES |
| **作用域** | 单次会话内 | 跨会话、跨用户 | 跨会话 |
| **容量** | ~20 轮对话 | ~1000 条/用户 | ~10000 会话/租户 |
| **写入频率** | 每轮对话写入 | 会话结束或触发时写入 | 每轮对话写入 |
| **读取频率** | 每轮对话读取 | 每轮对话读取（≈3-5 条） | 按需（Agent 触发） |
| **数据结构** | 原始消息列表 | 结构化 JSON + 摘要 | 对话摘要 + bookend |
| **TTL** | 1 小时（活跃续期） | 按配置（默认 30 天） | 永久 |
| **注入 prompt** | 直接拼接（压缩后） | 重要性 ≥8 常驻 + top-3 检索 | 不直接注入，Agent 调用 |
| **依赖** | Redis 服务 | MySQL + 可选 Milvus | MySQL / ES |

### 1.3 数据流

```
用户输入
  │
  ▼
Agent 准备 system prompt ───→ MemoryInjector.buildMemoryContext()
  │                                │
  │                         ┌──────┴──────┐
  │                         │             │
  │                    L2 常驻记忆    L2 语义匹配
  │                    (重要性≥8)    (top-3 关键词)
  │                         │             │
  │                         └──────┬──────┘
  │                                │
  │                         ┌──────┘
  │                         ▼
  │                    L1 短期摘要 ───→ Redis GET
  │                         │
  │                         ▼
  │                    拼入 prompt
  │
  ▼
Agent ReAct Loop ──→ 工具调用 ──→ L1 短期写入 Redis（消息追加）
  │                                      │
  │                                      │ 超过 20 轮
  │                                      ▼
  │                                 压缩 → bookend_start/end
  │                                      │
  │                                      │ 会话结束
  │                                      ▼
  │                                 L2 长期记忆提取
  │                                 (LLM 提取关键事实)
  │                                      │
  │                                      ▼
  │                                写入 MySQL + Milvus
  │
  ▼
用户："上次那个质检标准在哪？"
  │
  ▼
Agent 调用 session_search 工具 → 搜索 MySQL 对话摘要 → 返回匹配会话
```

### 1.4 模块结构

```
com.ailite.memory/
├── MemoryInjector.java              # 记忆组装与注入（入口）
├── ShortTermMemoryManager.java      # 短期记忆：Redis 读写 + 压缩
├── LongTermMemoryManager.java       # 长期记忆：CRUD + 分级 + 向量检索
├── SessionSearchManager.java        # Session 搜索：全文检索
├── MemoryCompressor.java            # 记忆压缩：LLM 摘要 + bookend
└── MemoryExtractor.java             # 记忆提取：从会话中抽取长期记忆

com.ailite.model.entity/
├── AgentConversationMemory.java     # 对话记忆实体
└── AgentLongTermMemory.java         # 长期记忆实体

com.ailite.mapper/
├── AgentConversationMemoryMapper.java
└── AgentLongTermMemoryMapper.java

com.ailite.controller/
└── MemoryController.java            # 记忆管理 REST API
```

---

## 二、数据模型

### 2.1 Flyway 迁移文件

#### MySQL 版：`V033__create_memory_tables.sql`

```sql
-- ============================================================
-- V033: Agent 记忆系统相关表
-- 1. agent_conversation_memory — 对话记忆（L1 持久化 + L3 搜索）
-- 2. agent_long_term_memory    — 长期持久记忆（L2）
-- ============================================================

-- ① agent_conversation_memory: 对话记忆表
-- 用途：
--   L1 短期：会话结束后持久化到 MySQL，供 L3 搜索
--   L3 搜索：记录对话摘要，支持关键词检索历史会话
CREATE TABLE IF NOT EXISTS `agent_conversation_memory` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
    `session_id`      VARCHAR(64)  NOT NULL COMMENT '会话唯一ID',
    `agent_id`        BIGINT       NOT NULL COMMENT '智能体ID',
    `tenant_id`       BIGINT       NOT NULL COMMENT '租户ID',
    `user_id`         BIGINT       NOT NULL COMMENT '用户ID',

    -- Hermes bookend 模式：存首尾摘要，中间压缩
    `bookend_start`   TEXT         DEFAULT NULL COMMENT '会话开头摘要(前3轮)',
    `bookend_end`     TEXT         DEFAULT NULL COMMENT '会话结尾摘要(最后3轮)',
    `compressed_body` TEXT         DEFAULT NULL COMMENT '压缩后的中间对话内容',

    -- 对话统计
    `turn_count`      INT          DEFAULT 0 COMMENT '对话轮次',
    `token_count`     INT          DEFAULT 0 COMMENT 'Token消耗',
    `tool_call_count` INT          DEFAULT 0 COMMENT '工具调用次数',

    -- 关键信息摘要（用于搜索匹配）
    `summary`         VARCHAR(500) DEFAULT NULL COMMENT '会话摘要(供搜索匹配)',
    `keywords`        JSON         DEFAULT NULL COMMENT '关键词列表(供搜索匹配)',

    -- 时间线
    `started_at`      DATETIME     NOT NULL COMMENT '会话开始时间',
    `last_active_at`  DATETIME     DEFAULT NULL COMMENT '最后活跃时间',
    `ended_at`        DATETIME     DEFAULT NULL COMMENT '会话结束时间(空=活跃中)',
    `status`          VARCHAR(20)  DEFAULT 'active' COMMENT 'active(活跃中)/compressed(已压缩)/archived(已归档)',

    PRIMARY KEY (`id`),
    KEY `idx_session` (`session_id`),
    KEY `idx_user_agent` (`user_id`, `agent_id`),
    KEY `idx_tenant_time` (`tenant_id`, `last_active_at`),
    KEY `idx_status_time` (`status`, `last_active_at`),
    -- 全文检索索引（L3 搜索用）
    FULLTEXT KEY `ft_search` (`summary`, `compressed_body`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Agent对话记忆表';


-- ② agent_long_term_memory: 长期记忆表
-- 用途：
--   L2 长期：持久化跨会话的重要信息，分级注入 prompt
CREATE TABLE IF NOT EXISTS `agent_long_term_memory` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT,
    `tenant_id`       BIGINT       NOT NULL COMMENT '租户ID',
    `user_id`         BIGINT       NOT NULL COMMENT '所属用户(0=全局记忆)',
    `agent_id`        BIGINT       DEFAULT NULL COMMENT '所属Agent(NULL=全局记忆，所有Agent可见)',

    `memory_type`     VARCHAR(30)  NOT NULL
                      COMMENT '类型: preference(偏好)/fact(事实)'
                      '/entity(实体)/business_rule(规则)/workflow(流程)',
    `content`         JSON         NOT NULL COMMENT '记忆内容(结构化JSON)',
    `summary`         VARCHAR(500) DEFAULT NULL COMMENT '摘要(用于快速匹配)',

    -- 向量检索（可选，启用 Milvus 时使用）
    `embedding_id`    VARCHAR(64)  DEFAULT NULL COMMENT '向量ID(关联向量数据库)',

    -- 优先级控制
    `importance`      INT          DEFAULT 5 COMMENT '重要性 1-10 (≥8 常驻注入 prompt)',
    `confidence`      DECIMAL(3,2) DEFAULT 0.80 COMMENT '置信度 0-1',

    -- 有效期
    `ttl_seconds`     INT          DEFAULT NULL COMMENT '有效期秒数(NULL=永久)',
    `expires_at`      DATETIME     DEFAULT NULL COMMENT '过期时间',
    `last_accessed_at` DATETIME    DEFAULT NULL COMMENT '最后访问时间',
    `access_count`    INT          DEFAULT 0 COMMENT '访问次数',

    -- 溯源
    `source_session`  VARCHAR(64)  DEFAULT NULL COMMENT '来源会话ID',
    `extracted_by`    VARCHAR(50)  DEFAULT 'auto' COMMENT '提取方式: auto/manual',
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (`id`),
    KEY `idx_user_type` (`user_id`, `memory_type`),
    KEY `idx_importance` (`importance`),
    KEY `idx_expires` (`expires_at`),
    KEY `idx_agent` (`agent_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Agent长期记忆表';
```

#### SQLite 版：`V033__create_memory_tables.sql`

```sql
-- SQLite 不支持 FULLTEXT，L3 搜索改用 LIKE

CREATE TABLE IF NOT EXISTS agent_conversation_memory (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id        TEXT    NOT NULL,
    agent_id          INTEGER NOT NULL,
    tenant_id         INTEGER NOT NULL,
    user_id           INTEGER NOT NULL,

    bookend_start     TEXT,
    bookend_end       TEXT,
    compressed_body   TEXT,

    turn_count        INTEGER DEFAULT 0,
    token_count       INTEGER DEFAULT 0,
    tool_call_count   INTEGER DEFAULT 0,

    summary           TEXT,
    keywords          TEXT,

    started_at        TEXT    NOT NULL,
    last_active_at    TEXT,
    ended_at          TEXT,
    status            TEXT    DEFAULT 'active',

    UNIQUE(session_id)
);

CREATE INDEX IF NOT EXISTS idx_conv_user_agent ON agent_conversation_memory(user_id, agent_id);
CREATE INDEX IF NOT EXISTS idx_conv_tenant_time ON agent_conversation_memory(tenant_id, last_active_at);
CREATE INDEX IF NOT EXISTS idx_conv_status_time ON agent_conversation_memory(status, last_active_at);

CREATE TABLE IF NOT EXISTS agent_long_term_memory (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id         INTEGER NOT NULL,
    user_id           INTEGER NOT NULL,
    agent_id          INTEGER,

    memory_type       TEXT    NOT NULL,
    content           TEXT    NOT NULL,
    summary           TEXT,

    embedding_id      TEXT,
    importance        INTEGER DEFAULT 5,
    confidence        REAL    DEFAULT 0.80,

    ttl_seconds       INTEGER,
    expires_at        TEXT,
    last_accessed_at  TEXT,
    access_count      INTEGER DEFAULT 0,

    source_session    TEXT,
    extracted_by      TEXT    DEFAULT 'auto',
    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_ltm_user_type ON agent_long_term_memory(user_id, memory_type);
CREATE INDEX IF NOT EXISTS idx_ltm_importance ON agent_long_term_memory(importance);
CREATE INDEX IF NOT EXISTS idx_ltm_expires ON agent_long_term_memory(expires_at);
CREATE INDEX IF NOT EXISTS idx_ltm_agent ON agent_long_term_memory(agent_id);
```

### 2.2 Java Entity 类

#### AgentConversationMemory.java

```java
package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 对话记忆实体
 * <p>
 * 用途双向：
 * - L1 短期记忆：会话结束后持久化快照，含 bookend 压缩
 * - L3 搜索：记录对话摘要，支撑 "我上次问的 XX 是什么"
 */
@Data
@TableName("agent_conversation_memory")
public class AgentConversationMemory {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /** 会话唯一 ID（UUID） */
    private String sessionId;

    /** 智能体 ID */
    private Long agentId;

    /** 租户 ID */
    private Long tenantId;

    /** 用户 ID */
    private Long userId;

    // === Hermes bookend 模式 ===

    /** 会话开头摘要（前 3 轮） */
    private String bookendStart;

    /** 会话结尾摘要（最后 3 轮） */
    private String bookendEnd;

    /** 压缩后的中间对话内容 */
    private String compressedBody;

    // === 对话统计 ===

    private Integer turnCount;
    private Integer tokenCount;
    private Integer toolCallCount;

    // === 搜索 ===

    /** 会话摘要（供 L3 搜索匹配） */
    private String summary;

    /** 关键词列表（JSON 数组，供搜索匹配） */
    private String keywords;

    // === 时间线 ===

    private LocalDateTime startedAt;
    private LocalDateTime lastActiveAt;
    private LocalDateTime endedAt;

    /** active(活跃中)/compressed(已压缩)/archived(已归档) */
    private String status;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
```

#### AgentLongTermMemory.java

```java
package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * 长期记忆实体
 * <p>
 * 存储跨会话持久化的重要信息，支持重要性分级注入。
 * 重要性 ≥ 8 的条目自动注入每轮 prompt，< 8 的按关键词/向量检索。
 */
@Data
@TableName("agent_long_term_memory")
public class AgentLongTermMemory {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private Long tenantId;
    private Long userId;

    /** 所属 Agent（NULL = 全局记忆，所有 Agent 可见） */
    private Long agentId;

    /** 记忆类型：preference/fact/entity/business_rule/workflow */
    private String memoryType;

    /** 记忆内容（结构化 JSON） */
    private String content;

    /** 摘要（用于快速匹配） */
    private String summary;

    /** 向量 ID（关联 Milvus，可选） */
    private String embeddingId;

    /** 重要性 1-10（≥ 8 常驻注入 prompt） */
    private Integer importance;

    /** 置信度 0-1 */
    private BigDecimal confidence;

    /** 有效期秒数（NULL = 永久） */
    private Integer ttlSeconds;

    private LocalDateTime expiresAt;
    private LocalDateTime lastAccessedAt;
    private Integer accessCount;

    /** 来源会话 ID */
    private String sourceSession;

    /** 提取方式：auto/manual */
    private String extractedBy;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;

    // ========== 非持久化辅助字段 ==========

    /** 是否已过期 */
    @TableField(exist = false)
    public boolean isExpired() {
        return expiresAt != null && LocalDateTime.now().isAfter(expiresAt);
    }
}
```

### 2.3 Mapper 接口

```java
@Mapper
public interface AgentConversationMemoryMapper extends BaseMapper<AgentConversationMemory> {

    /** 按 session_id 查询 */
    AgentConversationMemory selectBySessionId(@Param("sessionId") String sessionId);

    /** 搜索历史会话（L3 核心查询） */
    List<AgentConversationMemory> searchConversation(
            @Param("userId") Long userId,
            @Param("agentId") Long agentId,
            @Param("keyword") String keyword,
            @Param("limit") int limit);

    /** 获取用户最近的活跃会话 */
    List<AgentConversationMemory> selectRecentActive(
            @Param("userId") Long userId,
            @Param("agentId") Long agentId,
            @Param("limit") int limit);
}
```

XML 映射文件 `AgentConversationMemoryMapper.xml`：

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE mapper PUBLIC "-//mybatis.org//DTD Mapper 3.0//EN"
        "http://mybatis.org/dtd/mybatis-3-mapper.dtd">
<mapper namespace="com.ailite.mapper.AgentConversationMemoryMapper">

    <select id="selectBySessionId" resultType="AgentConversationMemory">
        SELECT * FROM agent_conversation_memory
        WHERE session_id = #{sessionId}
        LIMIT 1
    </select>

    <!-- L3 搜索：MySQL FULLTEXT 优先，降级为 LIKE -->
    <select id="searchConversation" resultType="AgentConversationMemory">
        SELECT * FROM agent_conversation_memory
        WHERE user_id = #{userId}
          AND agent_id = #{agentId}
          AND status != 'archived'
          AND (
               MATCH(summary, compressed_body) AGAINST(#{keyword} IN BOOLEAN MODE)
               OR summary LIKE CONCAT('%', #{keyword}, '%')
               OR compressed_body LIKE CONCAT('%', #{keyword}, '%')
          )
        ORDER BY last_active_at DESC
        LIMIT #{limit}
    </select>

    <select id="selectRecentActive" resultType="AgentConversationMemory">
        SELECT * FROM agent_conversation_memory
        WHERE user_id = #{userId}
          AND agent_id = #{agentId}
          AND status = 'active'
        ORDER BY last_active_at DESC
        LIMIT #{limit}
    </select>

</mapper>
```

```java
@Mapper
public interface AgentLongTermMemoryMapper extends BaseMapper<AgentLongTermMemory> {

    /** 查询高重要性常驻记忆（importance ≥ 8） */
    List<AgentLongTermMemory> selectHighImportance(
            @Param("userId") Long userId,
            @Param("agentId") Long agentId);

    /** 关键词搜索记忆 */
    List<AgentLongTermMemory> searchByKeyword(
            @Param("userId") Long userId,
            @Param("agentId") Long agentId,
            @Param("keyword") String keyword,
            @Param("limit") int limit);

    /** 清理过期记忆 */
    @Update("UPDATE agent_long_term_memory SET confidence = confidence * 0.9 " +
            "WHERE expires_at IS NOT NULL AND expires_at < NOW()")
    int decayExpired();

    /** 增加访问计数 */
    @Update("UPDATE agent_long_term_memory SET access_count = access_count + 1, " +
            "last_accessed_at = NOW() WHERE id = #{id}")
    void incrementAccessCount(@Param("id") Long id);

    /** 按重要性降序查询用户记忆 */
    List<AgentLongTermMemory> selectByUserOrderByImportance(
            @Param("userId") Long userId,
            @Param("agentId") Long agentId,
            @Param("limit") int limit);
}
```

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE mapper PUBLIC "-//mybatis.org//DTD Mapper 3.0//EN"
        "http://mybatis.org/dtd/mybatis-3-mapper.dtd">
<mapper namespace="com.ailite.mapper.AgentLongTermMemoryMapper">

    <select id="selectHighImportance" resultType="AgentLongTermMemory">
        SELECT * FROM agent_long_term_memory
        WHERE user_id = #{userId}
          AND (agent_id = #{agentId} OR agent_id IS NULL)
          AND importance >= 8
          AND (expires_at IS NULL OR expires_at > NOW())
        ORDER BY importance DESC
    </select>

    <select id="searchByKeyword" resultType="AgentLongTermMemory">
        SELECT * FROM agent_long_term_memory
        WHERE user_id = #{userId}
          AND (agent_id = #{agentId} OR agent_id IS NULL)
          AND (expires_at IS NULL OR expires_at > NOW())
          AND (summary LIKE CONCAT('%', #{keyword}, '%')
               OR content LIKE CONCAT('%', #{keyword}, '%'))
        ORDER BY importance DESC, access_count DESC
        LIMIT #{limit}
    </select>

    <select id="selectByUserOrderByImportance" resultType="AgentLongTermMemory">
        SELECT * FROM agent_long_term_memory
        WHERE user_id = #{userId}
          AND (agent_id = #{agentId} OR agent_id IS NULL)
          AND (expires_at IS NULL OR expires_at > NOW())
        ORDER BY importance DESC, last_accessed_at DESC
        LIMIT #{limit}
    </select>

</mapper>
```

---

## 三、短期记忆（L1）

### 3.1 ShortTermMemoryManager

短期记忆以 Redis 为核心存储，MySQL 表仅用作会话结束后的持久化快照。

```java
package com.ailite.memory;

import com.ailite.mapper.AgentConversationMemoryMapper;
import com.ailite.model.entity.AgentConversationMemory;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.TimeUnit;

/**
 * 短期记忆管理器（L1）
 * <p>
 * 基于 Redis 实现：
 * - 每轮对话追加消息
 * - Token 超限时自动压缩（bookend 模式）
 * - 会话结束或超时时持久化到 MySQL + 提取长期记忆
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ShortTermMemoryManager {

    private final RedisTemplate<String, Object> redisTemplate;
    private final AgentConversationMemoryMapper conversationMemoryMapper;
    private final ObjectMapper objectMapper;

    /** Redis key 前缀 */
    private static final String KEY_PREFIX = "memory:short:";
    /** 默认 TTL：1 小时 */
    private static final long DEFAULT_TTL_SECONDS = 3600;
    /** 压缩阈值：超过此轮数触发压缩 */
    private static final int MAX_TURNS_BEFORE_COMPRESS = 20;

    /**
     * 追加一轮对话到短期记忆
     *
     * @param sessionId 会话 ID
     * @param role      角色（user/assistant/tool）
     * @param content   消息内容
     * @param tokens    本次消息的 Token 数
     */
    public void appendTurn(String sessionId, String role, String content, int tokens) {
        String key = buildKey(sessionId);

        // 1. 构建消息体
        Map<String, Object> turn = new LinkedHashMap<>();
        turn.put("role", role);
        turn.put("content", content);
        turn.put("tokens", tokens);
        turn.put("timestamp", System.currentTimeMillis());

        // 2. 追加到 Redis List
        redisTemplate.opsForList().rightPush(key, turn);

        // 3. 更新会话统计
        redisTemplate.opsForHash().increment(key + ":meta", "turnCount", 1);
        redisTemplate.opsForHash().increment(key + ":meta", "tokenCount", tokens);

        // 4. 续期 TTL
        redisTemplate.expire(key, DEFAULT_TTL_SECONDS, TimeUnit.SECONDS);
        redisTemplate.expire(key + ":meta", DEFAULT_TTL_SECONDS, TimeUnit.SECONDS);

        // 5. 检查是否需要压缩
        Integer turnCount = getMetaInt(sessionId, "turnCount");
        if (turnCount != null && turnCount > MAX_TURNS_BEFORE_COMPRESS) {
            // 异步触发压缩
            compressAsync(sessionId);
        }
    }

    /**
     * 获取短期记忆内容（用于注入 prompt）
     */
    public String getRecentContext(String sessionId, int maxTokens) {
        String key = buildKey(sessionId);

        // 从右向左取最近的消息
        List<Object> turns = redisTemplate.opsForList().range(key, -maxTokens, -1);
        if (turns == null || turns.isEmpty()) return "";

        StringBuilder sb = new StringBuilder();
        int totalTokens = 0;
        for (Object obj : turns) {
            @SuppressWarnings("unchecked")
            Map<String, Object> turn = (Map<String, Object>) obj;
            int tokens = (int) turn.getOrDefault("tokens", 0);
            if (totalTokens + tokens > maxTokens) break;

            sb.append(turn.get("role")).append(": ").append(turn.get("content")).append("\n");
            totalTokens += tokens;
        }
        return sb.toString();
    }

    /**
     * 获取当前会话元信息
     */
    public Map<String, Object> getSessionMeta(String sessionId) {
        String metaKey = buildKey(sessionId) + ":meta";
        Map<Object, Object> entries = redisTemplate.opsForHash().entries(metaKey);
        Map<String, Object> result = new HashMap<>();
        entries.forEach((k, v) -> result.put((String) k, v));
        return result;
    }

    /**
     * 会话结束时持久化到 MySQL + 清理 Redis
     */
    public void endSession(String sessionId, Long agentId, Long tenantId, Long userId) {
        // 1. 从 Redis 获取完整对话
        String key = buildKey(sessionId);
        List<Object> turns = redisTemplate.opsForList().range(key, 0, -1);
        if (turns == null || turns.isEmpty()) return;

        Map<String, Object> meta = getSessionMeta(sessionId);

        // 2. 构建持久化记录
        AgentConversationMemory record = new AgentConversationMemory();
        record.setSessionId(sessionId);
        record.setAgentId(agentId);
        record.setTenantId(tenantId);
        record.setUserId(userId);
        record.setTurnCount((Integer) meta.getOrDefault("turnCount", 0));
        record.setTokenCount((Integer) meta.getOrDefault("tokenCount", 0));
        record.setStartedAt((LocalDateTime) meta.get("startedAt"));
        record.setLastActiveAt(LocalDateTime.now());
        record.setEndedAt(LocalDateTime.now());
        record.setStatus("compressed");

        // 3. 生成 bookend
        record.setBookendStart(formatTurns(turns.subList(0, Math.min(3, turns.size()))));
        record.setBookendEnd(formatTurns(turns.subList(Math.max(0, turns.size() - 3), turns.size())));

        // 4. 生成摘要（调用 LLM 或取首轮用户问题）
        record.setSummary(extractSummary(turns));

        // 5. 写入 MySQL
        conversationMemoryMapper.insert(record);

        // 6. 清理 Redis
        redisTemplate.delete(key);
        redisTemplate.delete(key + ":meta");
    }

    // ==================== 私有方法 ====================

    private String buildKey(String sessionId) {
        return KEY_PREFIX + sessionId;
    }

    private Integer getMetaInt(String sessionId, String field) {
        Object val = redisTemplate.opsForHash().get(buildKey(sessionId) + ":meta", field);
        return val instanceof Number ? ((Number) val).intValue() : null;
    }

    private void compressAsync(String sessionId) {
        // 异步调用 MemoryCompressor 执行压缩
        // 由 MemoryCompressor 负责：提取首尾 → 压缩中间 → 更新 Redis
        MemoryCompressor.compressAsync(sessionId, redisTemplate);
    }

    private String formatTurns(List<Object> turns) {
        StringBuilder sb = new StringBuilder();
        for (Object obj : turns) {
            @SuppressWarnings("unchecked")
            Map<String, Object> turn = (Map<String, Object>) obj;
            sb.append(turn.get("role")).append(": ")
              .append(turn.get("content")).append("\n");
        }
        return sb.toString();
    }

    private String extractSummary(List<Object> turns) {
        // 简化实现：取首条用户消息作为摘要
        for (Object obj : turns) {
            @SuppressWarnings("unchecked")
            Map<String, Object> turn = (Map<String, Object>) obj;
            if ("user".equals(turn.get("role"))) {
                String content = (String) turn.get("content");
                return content.length() > 200 ? content.substring(0, 200) + "..." : content;
            }
        }
        return "";
    }
}
```

### 3.2 MemoryCompressor

```java
package com.ailite.memory;

import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

/**
 * 记忆压缩器
 * <p>
 * 当短期记忆超过阈值时，采用 Hermes bookend 模式压缩：
 * - 保留开头 3 轮（bookend_start）
 * - 保留结尾 3 轮（bookend_end）
 * - 中间内容 → LLM 生成摘要（compressed_body）
 */
@Slf4j
@Component
public class MemoryCompressor {

    private static final int BOOKEND_SIZE = 3;

    /**
     * 异步执行压缩
     */
    @Async
    public static CompletableFuture<Void> compressAsync(
            String sessionId, RedisTemplate<String, Object> redisTemplate) {
        return CompletableFuture.runAsync(() -> {
            try {
                String key = "memory:short:" + sessionId;
                List<Object> turns = redisTemplate.opsForList().range(key, 0, -1);
                if (turns == null || turns.size() <= BOOKEND_SIZE * 2 + 1) return;

                // 1. 提取 bookend
                List<Object> start = turns.subList(0, BOOKEND_SIZE);
                List<Object> end = turns.subList(turns.size() - BOOKEND_SIZE, turns.size());
                List<Object> middle = turns.subList(BOOKEND_SIZE, turns.size() - BOOKEND_SIZE);

                // 2. 调用 LLM 压缩中间内容（实际实现需调用 AI service）
                String compressedBody = compressWithLLM(middle);

                // 3. 将压缩结果写回 Redis meta
                String metaKey = key + ":meta";
                redisTemplate.opsForHash().put(metaKey, "bookend_start", formatTurns(start));
                redisTemplate.opsForHash().put(metaKey, "bookend_end", formatTurns(end));
                redisTemplate.opsForHash().put(metaKey, "compressed_body", compressedBody);

                // 4. 截断 Redis List，只保留 bookend
                redisTemplate.opsForList().trim(key, 0, turns.size() - 1);
                // 替换为压缩后的表示
                redisTemplate.delete(key);
                for (Object t : start) redisTemplate.opsForList().rightPush(key, t);
                redisTemplate.opsForList().rightPush(key, Map.of(
                        "role", "compressed",
                        "content", compressedBody,
                        "tokens", 200
                ));
                for (Object t : end) redisTemplate.opsForList().rightPush(key, t);

                log.info("短期记忆压缩完成: sessionId={}", sessionId);
            } catch (Exception e) {
                log.error("短期记忆压缩失败: sessionId={}", sessionId, e);
            }
        });
    }

    /**
     * 调用 LLM 压缩中间对话（简化实现）
     */
    private static String compressWithLLM(List<Object> middle) {
        // TODO: 调用 Python AI service 的摘要接口
        // POST /ai/summarize { "conversation": middle, "max_tokens": 500 }
        int turnCount = middle.size();
        return "[中间 " + turnCount + " 轮对话已被压缩摘要]";
    }

    private static String formatTurns(List<Object> turns) {
        StringBuilder sb = new StringBuilder();
        for (Object obj : turns) {
            @SuppressWarnings("unchecked")
            Map<String, Object> turn = (Map<String, Object>) obj;
            sb.append(turn.get("role")).append(": ").append(turn.get("content")).append("\n");
        }
        return sb.toString();
    }
}
```

---

## 四、长期记忆（L2）

### 4.1 LongTermMemoryManager

```java
package com.ailite.memory;

import com.ailite.mapper.AgentLongTermMemoryMapper;
import com.ailite.model.entity.AgentLongTermMemory;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Collections;
import java.util.List;
import java.util.stream.Collectors;

/**
 * 长期记忆管理器（L2）
 * <p>
 * 管理跨会话持久记忆的 CRUD、分级注入、过期清理。
 * 记忆按重要性分为两级：
 * - 重要性 ≥ 8：常驻注入每轮 prompt
 * - 重要性 < 8：按关键词/向量检索 top-3 注入
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class LongTermMemoryManager {

    private final AgentLongTermMemoryMapper longTermMapper;

    // ==================== 读取（注入用） ====================

    /**
     * 获取常驻记忆（重要性 ≥ 8）
     */
    public List<AgentLongTermMemory> getHighImportanceMemories(Long userId, Long agentId) {
        return longTermMapper.selectHighImportance(userId, agentId);
    }

    /**
     * 按关键词搜索相关记忆（重要性 < 8，top-3）
     */
    public List<AgentLongTermMemory> searchRelevantMemories(
            Long userId, Long agentId, String query, int limit) {
        if (query == null || query.isBlank()) {
            return Collections.emptyList();
        }
        return longTermMapper.searchByKeyword(userId, agentId, query, limit);
    }

    // ==================== 写入 ====================

    /**
     * 添加一条长期记忆
     */
    public AgentLongTermMemory addMemory(
            Long userId, Long agentId, Long tenantId,
            String memoryType, String content, String summary,
            int importance, String sourceSession) {

        AgentLongTermMemory memory = new AgentLongTermMemory();
        memory.setUserId(userId);
        memory.setAgentId(agentId);
        memory.setTenantId(tenantId);
        memory.setMemoryType(memoryType);
        memory.setContent(content);
        memory.setSummary(summary);
        memory.setImportance(importance);
        memory.setConfidence(BigDecimal.valueOf(0.80));
        memory.setSourceSession(sourceSession);
        memory.setExtractedBy("auto");
        memory.setLastAccessedAt(LocalDateTime.now());
        memory.setAccessCount(1);

        // 设置 TTL：重要记忆永久保存
        if (importance < 5) {
            memory.setTtlSeconds(30 * 24 * 3600); // 30 天
            memory.setExpiresAt(LocalDateTime.now().plusDays(30));
        }

        longTermMapper.insert(memory);
        return memory;
    }

    /**
     * 更新记忆置信度（用户确认/纠正后调用）
     */
    public void confirmMemory(Long memoryId, boolean isConfirmed) {
        AgentLongTermMemory memory = longTermMapper.selectById(memoryId);
        if (memory == null) return;

        if (isConfirmed) {
            // 用户确认：提升置信度 + 重要性
            memory.setConfidence(
                    memory.getConfidence().add(BigDecimal.valueOf(0.10)).min(BigDecimal.valueOf(1.0)));
            memory.setImportance(Math.min(10, memory.getImportance() + 1));
        } else {
            // 用户纠正：降低置信度
            memory.setConfidence(
                    memory.getConfidence().subtract(BigDecimal.valueOf(0.20)).max(BigDecimal.valueOf(0)));
            if (memory.getConfidence().doubleValue() <= 0) {
                longTermMapper.deleteById(memoryId);
                return;
            }
        }
        longTermMapper.updateById(memory);
    }

    // ==================== 维护 ====================

    /**
     * 衰减过期记忆的置信度（定时任务调用）
     */
    public void decayExpiredMemories() {
        int affected = longTermMapper.decayExpired();
        if (affected > 0) {
            log.info("长期记忆衰减完成: {} 条置信度降低", affected);
        }
    }

    /**
     * 清理低置信度记忆（定时任务调用）
     */
    public void cleanLowConfidenceMemories() {
        List<AgentLongTermMemory> lowConf = longTermMapper.selectList(
                new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<AgentLongTermMemory>()
                        .le(AgentLongTermMemory::getConfidence, BigDecimal.valueOf(0.1)));
        for (AgentLongTermMemory m : lowConf) {
            longTermMapper.deleteById(m.getId());
        }
        if (!lowConf.isEmpty()) {
            log.info("长期记忆清理完成: {} 条低置信度记录已删除", lowConf.size());
        }
    }
}
```

### 4.2 MemoryExtractor（会话→长期记忆提取）

```java
package com.ailite.memory;

import com.ailite.mapper.AgentLongTermMemoryMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;

/**
 * 记忆提取器
 * <p>
 * 在会话结束时，从完整对话中提取关键信息，写入长期记忆。
 * 提取策略：
 * 1. 用户显式表达的偏好（"我喜欢 X"、"我不喜欢 Y"）
 * 2. 重复出现的实体和关系
 * 3. 用户确认的业务规则
 * 4. 用户明确要求记住的信息（"记住这个配置"）
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class MemoryExtractor {

    private final LongTermMemoryManager longTermManager;

    /**
     * 从会话中提取长期记忆
     *
     * @param userId        用户 ID
     * @param agentId       Agent ID
     * @param tenantId      租户 ID
     * @param sessionId     会话 ID
     * @param conversation  完整对话（消息列表）
     */
    public void extractFromConversation(
            Long userId, Long agentId, Long tenantId,
            String sessionId, List<Map<String, Object>> conversation) {

        // 1. 调用 LLM 从对话中提取关键信息
        //    调用 Python AI service: POST /ai/memory/extract
        //    { "conversation": conversation, "existing_memories": [...] }
        //
        //    返回格式:
        //    [
        //      { "type": "preference", "content": {...}, "summary": "用户偏好X", "importance": 7 },
        //      { "type": "fact", "content": {...}, "summary": "客户公司规模100人", "importance": 6 },
        //      ...
        //    ]

        // 简化实现：扫描对话中的显式记忆指令
        for (Map<String, Object> turn : conversation) {
            String role = (String) turn.get("role");
            String content = (String) turn.get("content");
            if (content == null) continue;

            // 用户说的"记住..."、"我喜欢..."等模式
            if ("user".equals(role) && content.contains("记住")) {
                longTermManager.addMemory(
                        userId, agentId, tenantId,
                        "fact", "{\"note\":\"" + content + "\"}",
                        content, 6, sessionId);
            }
        }
    }
}
```

---

## 五、Session 搜索（L3）

### 5.1 设计说明

L3 Session 搜索允许 Agent 在运行中搜索历史对话，回答"我上次问过的 XX"这类问题。

实现方式：注册为一个**普通 MCP 工具** `session_search` 给 Agent 调用。  

工具定义：

```json
{
  "name": "session_search",
  "description": "搜索当前用户的历史对话记录，用于回答'上次提到的 XX 是什么'这类问题",
  "parameters": {
    "type": "object",
    "properties": {
      "query": {
        "type": "string",
        "description": "搜索关键词（必填）"
      },
      "limit": {
        "type": "integer",
        "description": "返回条数（默认 5）"
      }
    },
    "required": ["query"]
  }
}
```

### 5.2 SessionSearchManager

```java
package com.ailite.memory;

import com.ailite.mapper.AgentConversationMemoryMapper;
import com.ailite.model.entity.AgentConversationMemory;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Session 搜索管理器（L3）
 * <p>
 * 提供历史对话搜索能力，注册为 session_search 工具供 Agent 调用。
 * 搜索范围：当前用户的已结束会话。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SessionSearchManager {

    private final AgentConversationMemoryMapper conversationMapper;

    /**
     * 搜索历史会话
     *
     * @param userId  当前用户 ID（工具从上下文获取）
     * @param agentId 当前 Agent ID
     * @param query   搜索关键词
     * @param limit   返回条数
     * @return 搜索结果列表，每项含 sessionId、摘要、匹配片段、时间
     */
    public List<Map<String, Object>> search(
            Long userId, Long agentId, String query, int limit) {

        List<AgentConversationMemory> results =
                conversationMapper.searchConversation(userId, agentId, query, limit);

        return results.stream().map(conv -> {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("session_id", conv.getSessionId());
            item.put("summary", conv.getSummary());
            item.put("bookend_start", conv.getBookendStart());
            item.put("timestamp", conv.getLastActiveAt());
            item.put("turn_count", conv.getTurnCount());
            // 高亮匹配片段
            item.put("match_snippet", highlightMatch(conv, query));
            return item;
        }).collect(Collectors.toList());
    }

    /**
     * 提取匹配片段
     */
    private String highlightMatch(AgentConversationMemory conv, String query) {
        if (conv.getSummary() != null
                && conv.getSummary().toLowerCase().contains(query.toLowerCase())) {
            return conv.getSummary();
        }
        if (conv.getBookendStart() != null
                && conv.getBookendStart().toLowerCase().contains(query.toLowerCase())) {
            return truncate(conv.getBookendStart(), 150);
        }
        if (conv.getCompressedBody() != null
                && conv.getCompressedBody().toLowerCase().contains(query.toLowerCase())) {
            return truncate(conv.getCompressedBody(), 150);
        }
        return conv.getSummary() != null ? conv.getSummary() : "";
    }

    private String truncate(String text, int maxLen) {
        if (text == null) return "";
        return text.length() <= maxLen ? text : text.substring(0, maxLen) + "...";
    }
}
```

### 5.3 注册为 MCP 工具

Session 搜索通过 V041 迁移注册为 `mcp_my_tool` 记录，再通过内置 Skill `system.memory` 绑定到 Agent。

工具注册过程见 [§9.2 工具注册（DB 层）](#92-工具注册db-层)。

在 `McpToolEngine` 中，通过 `listAvailableToolsAsOpenAiFormat()` 从 `mcp_my_tool` 表加载工具定义（与所有 MCP 工具一致），无需特殊路由：

```java
// McpToolEngine.callTool() — 统一工具路由
// 所有 mcp_my_tool 工具通过 MCP 客户端或本地 Handler 执行
// 不设特殊分支，与插件工具走同一调用链

private McpCallResult handleMemoryTool(McpCallRequest request) {
    return switch (request.toolName()) {
        case "memory_read" -> {
            try {
                var results = sessionSearchManager.search(
                    resolveUserId(request),
                    Long.parseLong(request.callerId()),
                    (String) request.arguments().get("query"),
                    request.arguments().containsKey("limit")
                        ? ((Number) request.arguments().get("limit")).intValue() : 5);
                yield new McpCallResult(true, null, JSON.toJSONString(results), 0);
            } catch (Exception e) {
                yield new McpCallResult(false, e.getMessage(), null, 0);
            }
        }
        // memory_write / session_search 同理
        default -> throw new IllegalArgumentException("未知记忆工具: " + request.toolName());
    };
}
```

---

## 六、MemoryInjector：组装与注入

### 6.1 完整实现

```java
package com.ailite.memory;

import com.ailite.model.entity.AgentLongTermMemory;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.stream.Collectors;

/**
 * 记忆注入器（全局入口）
 * <p>
 * 组装 L1 + L2 记忆上下文，拼接为字符串注入 Agent system prompt。
 * 调用时机：每轮对话开始前，Agent 构建 prompt 时。
 *
 * 注入格式：
 * ┌─────────────────────────────────────────────┐
 * │ [记忆上下文开始]                              │
 * │                                              │
 * │ 📌 [常驻记忆] 用户偏好使用 Markdown 格式       │
 * │ 📌 [常驻记忆] 用户公司为 XX 科技有限公司        │
 * │                                              │
 * │ 📎 [相关记忆] 上次讨论过关于 XX 的需求          │
 * │                                              │
 * │ 💬 [本轮对话历史] <压缩后的历史对话>             │
 * │                                              │
 * │ [记忆上下文结束]                              │
 * └─────────────────────────────────────────────┘
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class MemoryInjector {

    private final LongTermMemoryManager longTermManager;
    private final ShortTermMemoryManager shortTermManager;

    /** 每轮最多注入的长期记忆条数 */
    private static final int MAX_RELEVANT_MEMORIES = 3;

    /**
     * 组装完整记忆上下文
     *
     * @param userId       用户 ID
     * @param agentId      Agent ID
     * @param sessionId    当前会话 ID
     * @param currentQuery 用户本轮输入（用于语义匹配）
     * @return 格式化后的记忆上下文字符串，空串表示无记忆
     */
    public String buildMemoryContext(Long userId, Long agentId,
                                      String sessionId, String currentQuery) {
        StringBuilder ctx = new StringBuilder();
        boolean hasMemory = false;

        // 1. 长期记忆：高重要性常驻（≥ 8）
        List<AgentLongTermMemory> highImportance = longTermManager.getHighImportanceMemories(
                userId, agentId);
        for (AgentLongTermMemory m : highImportance) {
            ctx.append("📌 [常驻记忆] ").append(m.getSummary())
               .append(" (").append(m.getMemoryType()).append(")\n");
            hasMemory = true;
        }

        // 2. 长期记忆：语义匹配 top-3（关键词搜索）
        if (currentQuery != null && !currentQuery.isBlank()) {
            List<AgentLongTermMemory> matched = longTermManager.searchRelevantMemories(
                    userId, agentId, currentQuery, MAX_RELEVANT_MEMORIES);
            for (AgentLongTermMemory m : matched) {
                // 跳过已包含在常驻记忆中的条目
                if (highImportance.stream().anyMatch(h -> h.getId().equals(m.getId()))) {
                    continue;
                }
                ctx.append("📎 [相关记忆] ").append(m.getSummary())
                   .append(" (").append(m.getMemoryType()).append(")\n");
                hasMemory = true;
            }
        }

        // 3. 短期记忆：当前会话历史
        String recentContext = shortTermManager.getRecentContext(sessionId, 2000);
        if (!recentContext.isBlank()) {
            ctx.append("💬 [本轮对话历史]\n").append(recentContext).append("\n");
            hasMemory = true;
        }

        if (!hasMemory) {
            return "";
        }

        return "[记忆上下文开始]\n" + ctx.toString() + "[记忆上下文结束]\n";
    }
}
```

### 6.2 在 Agent 调用链中的集成点

```java
// 在 Agent ReAct Loop 的 prompt 组装处（改造现有 AgentService）

@Service
public class AgentService {

    @Autowired
    private MemoryInjector memoryInjector;

    public String buildSystemPrompt(Long userId, Long agentId,
                                     String sessionId, String userMessage) {
        // 原有 prompt
        String basePrompt = agentMapper.selectById(agentId).getPromptTemplate();

        // 注入记忆上下文
        String memoryContext = memoryInjector.buildMemoryContext(
                userId, agentId, sessionId, userMessage);

        if (!memoryContext.isBlank()) {
            basePrompt = basePrompt + "\n\n" + memoryContext;
        }

        return basePrompt;
    }
}
```

### 6.3 会话生命周期管理

```java
// 在 AgentService 中管理会话生命周期

@Service
public class AgentService {

    @Autowired
    private ShortTermMemoryManager shortTermManager;
    @Autowired
    private MemoryExtractor memoryExtractor;

    /**
     * 创建新会话
     */
    public String createSession(Long userId, Long agentId, Long tenantId) {
        String sessionId = java.util.UUID.randomUUID().toString();

        // 记录会话开始到 Redis
        shortTermManager.initSession(sessionId, agentId, tenantId, userId);

        return sessionId;
    }

    /**
     * 结束会话（当用户主动结束或超时）
     */
    public void endSession(String sessionId, Long userId, Long agentId,
                            Long tenantId, List<Map<String, Object>> conversation) {

        // 1. 持久化短期记忆到 MySQL
        shortTermManager.endSession(sessionId, agentId, tenantId, userId);

        // 2. 提取长期记忆
        memoryExtractor.extractFromConversation(
                userId, agentId, tenantId, sessionId, conversation);

        log.info("会话结束并持久化: sessionId={}, agentId={}, userId={}",
                sessionId, agentId, userId);
    }
}
```

---

## 七、API 端点

### 7.1 MemoryController

```java
package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.memory.LongTermMemoryManager;
import com.ailite.memory.SessionSearchManager;
import com.ailite.mapper.AgentLongTermMemoryMapper;
import com.ailite.model.entity.AgentLongTermMemory;
import com.ailite.service.AgentConversationMemoryService;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * Agent 记忆管理控制器
 * <p>
 * 路径前缀：/api/v1/memory
 */
@Slf4j
@RestController
@RequestMapping("/v1/memory")
@RequiredArgsConstructor
public class MemoryController {

    private final LongTermMemoryManager longTermManager;
    private final SessionSearchManager sessionSearchManager;
    private final AgentLongTermMemoryMapper longTermMapper;
    private final AgentConversationMemoryService conversationService;

    // ==================== 长期记忆管理 ====================

    /**
     * 查询用户的长期记忆列表
     */
    @GetMapping("/long-term")
    public Result<List<AgentLongTermMemory>> listLongTermMemories(
            @RequestParam Long agentId,
            @RequestParam(required = false) String memoryType,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        Long userId = getCurrentUserId();
        // 分页查询
        Page<AgentLongTermMemory> pageResult = longTermMapper.selectPage(
                new Page<>(page, size),
                new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<AgentLongTermMemory>()
                        .eq(AgentLongTermMemory::getUserId, userId)
                        .eq(agentId != null, AgentLongTermMemory::getAgentId, agentId)
                        .eq(memoryType != null, AgentLongTermMemory::getMemoryType, memoryType)
                        .orderByDesc(AgentLongTermMemory::getImportance));
        return Result.success(pageResult.getRecords());
    }

    /**
     * 手动添加长期记忆
     */
    @PostMapping("/long-term")
    public Result<AgentLongTermMemory> addMemory(@RequestBody AddMemoryRequest request) {
        Long userId = getCurrentUserId();
        AgentLongTermMemory memory = longTermManager.addMemory(
                userId, request.getAgentId(), getCurrentTenantId(),
                request.getMemoryType(), request.getContent(),
                request.getSummary(), request.getImportance(), null);
        return Result.success(memory);
    }

    /**
     * 删除长期记忆
     */
    @DeleteMapping("/long-term/{id}")
    public Result<Void> deleteMemory(@PathVariable Long id) {
        longTermMapper.deleteById(id);
        return Result.success();
    }

    /**
     * 用户确认/纠正记忆
     */
    @PostMapping("/long-term/{id}/confirm")
    public Result<Void> confirmMemory(
            @PathVariable Long id,
            @RequestParam boolean isConfirmed) {
        longTermManager.confirmMemory(id, isConfirmed);
        return Result.success();
    }

    // ==================== 对话记录查询 ====================

    /**
     * 查询历史会话记录
     */
    @GetMapping("/conversations")
    public Result<List<AgentConversationMemory>> listConversations(
            @RequestParam Long agentId,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size) {
        Long userId = getCurrentUserId();
        if (keyword != null && !keyword.isBlank()) {
            // 带关键词搜索
            return Result.success(conversationService.search(userId, agentId, keyword, size));
        }
        // 分页查询最近会话
        Page<AgentConversationMemory> pageResult = conversationService.page(
                new Page<>(page, size),
                new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<AgentConversationMemory>()
                        .eq(AgentConversationMemory::getUserId, userId)
                        .eq(AgentConversationMemory::getAgentId, agentId)
                        .orderByDesc(AgentConversationMemory::getLastActiveAt));
        return Result.success(pageResult.getRecords());
    }

    // ==================== 内部方法 ====================

    private Long getCurrentUserId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof com.ailite.model.entity.User) {
            return ((com.ailite.model.entity.User) auth.getPrincipal()).getId();
        }
        return 0L;
    }

    private Long getCurrentTenantId() {
        // 从当前用户上下文获取租户 ID
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof com.ailite.model.entity.User) {
            return ((com.ailite.model.entity.User) auth.getPrincipal()).getTenantId();
        }
        return 0L;
    }
}
```

### 7.2 REST API 汇总

| 方法 | 路径 | 说明 | L# |
|------|------|------|-----|
| `GET` | `/v1/memory/long-term` | 查询用户长期记忆列表 | L2 |
| `POST` | `/v1/memory/long-term` | 手动添加长期记忆 | L2 |
| `DELETE` | `/v1/memory/long-term/{id}` | 删除一条长期记忆 | L2 |
| `POST` | `/v1/memory/long-term/{id}/confirm` | 确认/纠正记忆 | L2 |
| `GET` | `/v1/memory/conversations` | 查询历史会话记录（带关键词搜索）| L3 |

### 7.3 前端页面

| 页面 | 路由 | 说明 |
|------|------|------|
| 记忆管理 | `/agent/:id/memory` | 查看/编辑/删除长期记忆 |
| 对话历史 | `/agent/:id/history` | 查看历史会话列表，点击展开详情 |

---

## 八、集成到 Agent 调用链

### 8.1 集成时序

```
Agent ReAct Loop (每轮)
  │
  ├── ① buildSystemPrompt()
  │      └── MemoryInjector.buildMemoryContext()
  │             ├── L2: longTermManager.getHighImportanceMemories()    ← MySQL
  │             ├── L2: longTermManager.searchRelevantMemories()      ← MySQL LIKE
  │             └── L1: shortTermManager.getRecentContext()           ← Redis
  │
  ├── ② LLM 响应（生成工具调用）
  │
  ├── ③ McpToolEngine.callTool()
  │      └── 统一 mcp_my_tool 路由 → SessionSearchManager.search()  ← MySQL FULLTEXT
  │
  └── ④ shortTermManager.appendTurn()                                ← Redis
         └── 超过 20 轮 → MemoryCompressor.compressAsync()

Agent 会话结束
  │
  ├── shortTermManager.endSession()                                   ← Redis → MySQL
  └── memoryExtractor.extractFromConversation()                       ← 写入 L2
```

### 8.2 补充模式：Memory as a Tool（借鉴 Hermes）

上述集成方式（MemoryInjector 在 Java 端自动注入）保留为**基础策略**。在此基础上，增加「记忆即工具」的选配模式：

```
记忆注入策略（双层）:

L0 — 被动注入（自动，无需 LLM 选择）
    ├─ 当前会话的最近 N 轮对话历史
    ├─ 重要性 ≥ 8 的长期记忆（用户偏好 / 全局规则）
    └─ 由 MemoryInjector 在 ReAct Loop 开始前自动拼入 system prompt

L1 — 主动检索（通过 tool calling，LLM 自主选择）
    ├─ memory_read  → 按需搜索历史记忆
    ├─ memory_write → 主动保存重要信息
    └─ 注册为标准 MCP 工具，由 LLM 在 loop 中自主决定何时调用
```

#### memory_write 工具定义

```json
{
  "name": "memory_write",
  "description": "记住一个重要信息，供未来对话使用。适合：用户偏好、关键事实、业务规则。",
  "parameters": {
    "type": "object",
    "required": ["content", "memory_type"],
    "properties": {
      "content":       { "type": "string", "description": "要记住的内容" },
      "memory_type":   { "type": "string", "enum": ["preference", "fact", "business_rule"],
                         "description": "记忆类型" },
      "importance":    { "type": "integer", "minimum": 1, "maximum": 10,
                         "description": "重要性 1-10，≥8 每次对话自动注入" },
      "agent_id":      { "type": "integer", "description": "所属 Agent（空=全局可见）" }
    }
  }
}
```

#### memory_read 工具定义

```json
{
  "name": "memory_read",
  "description": "搜索之前记住的信息。适合：回忆用户偏好、查看历史事实。",
  "parameters": {
    "type": "object",
    "required": ["query"],
    "properties": {
      "query":        { "type": "string", "description": "搜索关键词" },
      "memory_type":  { "type": "string", "enum": ["preference", "fact", "business_rule", ""],
                        "description": "过滤类型（空=全部）" },
      "limit":        { "type": "integer", "default": 5,
                        "description": "最多返回条数" }
    }
  }
}
```

#### 执行路径

```
McpToolEngine.callTool(request)
    │
    ├─ 解析 toolName，从 mcp_my_tool 表加载工具定义
    │
    ├─ request.toolName = "memory_write"
    │     └─ LongTermMemoryManager.addMemory()
    │            ├─ 写入 agent_long_term_memory 表
    │            └─ 返回 { success: true, memory_id: 123 }
    │
    ├─ request.toolName = "memory_read"
    │     └─ LongTermMemoryManager.searchRelevantMemories() + SessionSearchManager.search()
    │            ├─ 从 agent_long_term_memory 表搜索
    │            └─ 返回匹配的记忆列表
    │
    ├─ request.toolName = "session_search"
    │     └─ SessionSearchManager.search()
    │            └─ 同 §5.3
    │
    └─ 其他工具 → 标准 MCP 调用链
```

记忆工具不设特殊路由分支，统一走 `McpToolEngine` 的 `mcp_my_tool` 加载 → 本地 `handleMemoryTool()` 分发模式。

#### 两种注入模式的适用场景

| 场景 | 被动注入（L0） | 工具调用（L1） |
|------|---------------|---------------|
| 用户偏好（"我喜欢简洁的回答"） | ✅ 重要性=9，自动注入 | - |
| 当前对话上下文 | ✅ | - |
| 临时问题（"刚才说的那个标准具体是什么"） | - | ✅ 调 memory_read |
| 规则类信息（"报价超过 100 万需要审批"） | ✅ 重要性=8 | ✅ 也可自主写入 |

两种模式互不冲突、互补使用。L0 保证核心信息不遗漏，L1 给 LLM 自主控制的灵活性。

### 8.3 定时维护任务

```java
@Component
@Slf4j
@RequiredArgsConstructor
public class MemoryMaintenanceJob {

    private final LongTermMemoryManager longTermManager;

    /** 每天凌晨 4 点：衰减过期记忆 */
    @Scheduled(cron = "0 0 4 * * ?")
    public void dailyDecay() {
        longTermManager.decayExpiredMemories();
    }

    /** 每周日凌晨 4 点：清理低置信度记忆 */
    @Scheduled(cron = "0 0 4 * * 0")
    public void weeklyClean() {
        longTermManager.cleanLowConfidenceMemories();
    }
}
```

---

## 九、配置项

### 9.1 设计原则

记忆系统的配置遵循以下分层原则：

| 层级 | 存储位置 | 说明 |
|------|---------|------|
| **工具定义** | `mcp_my_tool` 表 | name / description / input_schema |
| **工具行为参数** | `@ConfigurationProperties` + `application.yml` | TTL、阈值、上限等 |
| **基础设施** | Spring Boot 标准配置 | `spring.data.redis`、`spring.datasource`、Milvus 独立配置 |

### 9.2 工具注册（DB 层）

`memory_read`、`memory_write`、`session_search` 通过 V041 迁移注册到 `mcp_my_tool` 表，再通过 Skill 绑定到 Agent，**不硬编码在 McpToolEngine 中**。

```sql
-- V041__seed_memory_tools.sql（MySQL）
INSERT INTO mcp_my_tool (name, description, input_schema, category, built_in)
VALUES
('memory_read',
 '搜索当前用户的历史记忆或对话。适合：回忆用户偏好、查看历史事实、回答"上次提到的 XX 是什么"。',
 '{"type":"object","required":["query"],"properties":{"query":{"type":"string","description":"搜索关键词"},"memory_type":{"type":"string","enum":["preference","fact","business_rule",""],"description":"过滤类型（空=全部）"},"limit":{"type":"integer","default":5,"description":"最多返回条数"}}}',
 'memory', TRUE),

('memory_write',
 '记住一个重要信息，供未来对话使用。适合：用户偏好、关键事实、业务规则。',
 '{"type":"object","required":["content","memory_type"],"properties":{"content":{"type":"string","description":"要记住的内容"},"memory_type":{"type":"string","enum":["preference","fact","business_rule"],"description":"记忆类型"},"importance":{"type":"integer","minimum":1,"maximum":10,"description":"重要性 1-10，≥8 每次对话自动注入"},"agent_id":{"type":"integer","description":"所属 Agent（空=全局可见）"}}}',
 'memory', TRUE),

('session_search',
 '搜索当前用户的历史对话记录，用于回答"上次提到的 XX 是什么"这类问题',
 '{"type":"object","required":["query"],"properties":{"query":{"type":"string","description":"搜索关键词"},"limit":{"type":"integer","default":5,"description":"返回条数"}}}',
 'memory', TRUE);

-- 注册到内置 Skill（mcp_skill + mcp_skill_tool），使所有 Agent 默认可用
INSERT INTO mcp_skill (name, display_name, description, category, built_in)
SELECT 'system.memory', '记忆管理', '读写长期记忆、搜索历史对话', 'memory', TRUE
WHERE NOT EXISTS (SELECT 1 FROM mcp_skill WHERE name = 'system.memory');

INSERT INTO mcp_skill_tool (skill_id, tool_id)
SELECT s.id, t.id FROM mcp_skill s, mcp_my_tool t
WHERE s.name = 'system.memory' AND t.name IN ('memory_read', 'memory_write', 'session_search')
  AND NOT EXISTS (SELECT 1 FROM mcp_skill_tool st WHERE st.skill_id = s.id AND st.tool_id = t.id);
```

SQLite 版语法类似，对应调整。

### 9.3 组件行为参数（application.yml）

基础设施连接（Redis、MySQL、Milvus）由 Spring Boot 标准配置管理，不在 `liteknow.memory.*` 中重复定义。各 Manager 组件的行为参数如下：

```yaml
# application.yml — 记忆系统组件行为参数
liteknow:
  memory:
    # L1 短期记忆（ShortTermMemoryManager）
    short-term:
      ttl-seconds: 3600              # Redis 缓存 TTL（秒）
      max-turns-before-compress: 20   # 超过此轮数触发压缩
      max-tokens-per-inject: 2000     # 每轮注入的最大 Token 数

    # L2 长期记忆（LongTermMemoryManager）
    long-term:
      max-inject-count: 5             # 每轮最多注入条数（含常驻+匹配）
      high-importance-threshold: 8    # 重要性阈值（≥ 此值常驻注入）
      default-ttl-days: 30            # 低重要性记忆默认 TTL
      decay-rate: 0.9                 # 过期衰减系数

    # L3 Session 搜索（SessionSearchManager）
    session-search:
      default-result-limit: 5

    # 记忆提取（MemoryExtractor）
    extraction:
      min-confidence: 0.6             # 提取后最低置信度
      llm-model: "qwen2.5-7b"        # 提取使用的模型
```

---

## 十、交付物清单与验收标准

### 10.1 交付物清单

| 分类 | 交付物 | 数量 |
|------|--------|------|
| SQL 迁移 | MySQL + SQLite 双版本 | 2 个 |
| Entity | AgentConversationMemory, AgentLongTermMemory | 2 个 |
| Mapper | 2 个接口 + 2 个 XML 映射文件 | 4 个 |
| 短期记忆 | ShortTermMemoryManager, MemoryCompressor | 2 个 |
| 长期记忆 | LongTermMemoryManager, MemoryExtractor | 2 个 |
| Session 搜索 | SessionSearchManager | 1 个 |
| 注入器 | MemoryInjector | 1 个 |
| Controller | MemoryController | 1 个 |
| 定时任务 | MemoryMaintenanceJob | 1 个 |
| 前端页面 | 记忆管理页面 + 对话历史页面 | 2 个 |
| **总计** | | **17 个** |

### 10.2 依赖关系

| 依赖 | 说明 |
|------|------|
| Redis 服务 | L1 短期记忆必需 |
| MySQL 8.0 FULLTEXT 索引 | L3 搜索可选（不用 ES 时依赖）|
| Milvus 服务 | L2 向量检索可选（不用 LIKE 时依赖）|
| AgentService | 集成点：MemoryInjector 需 Agent 调用链调用 |

### 10.3 验收标准

#### L1 短期记忆
- [ ] 每轮对话消息正确追加到 Redis 列表
- [ ] Redis TTL 随对话活跃续期
- [ ] 超过 20 轮时自动触发异步压缩
- [ ] 压缩后 Redis 中 bookend_start/bookend_end/compressed_body 正确更新
- [ ] 会话结束时数据正确持久化到 MySQL
- [ ] 会话结束后 Redis 中的临时数据被清理

#### L2 长期记忆
- [ ] 手动添加/删除长期记忆 CRUD 正常
- [ ] 重要性 ≥ 8 的记忆被 `selectHighImportance` 正确查询
- [ ] 关键词搜索返回匹配的长期记忆，按重要性和访问次数排序
- [ ] 过期记忆置信度自动衰减
- [ ] 置信度 ≤ 0.1 的记忆被自动清理
- [ ] 用户确认/纠正记忆后置信度和重要性正确变化

#### L3 Session 搜索
- [ ] `session_search` 工具可被 Agent 调用
- [ ] 搜索返回匹配的历史会话列表（sessionId + 摘要 + 匹配片段）
- [ ] MySQL FULLTEXT 搜索和 LIKE 兜底逻辑正确
- [ ] 只返回当前用户和当前 Agent 的会话

#### 记忆注入
- [ ] `MemoryInjector.buildMemoryContext()` 返回格式正确的记忆上下文
- [ ] 注入内容包含 L2 常驻记忆 + L2 匹配记忆 + L1 历史摘要
- [ ] 无记忆时返回空字符串
- [ ] 注入内容总长度在合理范围内（受 `max-tokens-per-inject` 控制）

#### API
- [ ] 所有 REST API 端点返回正常状态码和数据格式
- [ ] 权限校验：用户只能操作自己的记忆
- [ ] 分页查询正常
