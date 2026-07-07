# LiteKnow Skill 三层授权与动态发现架构

> 问题：Agent、Skill、MCP 工具三者之间应该是什么关系？显式绑定还是自主发现？  
> 核心原则：**分层授权 + 自主选择 — 绑定是授权，不绑定不等于不可用，发现不等于自动授权**

---

## 目录

1. [问题定义](#一问题定义)
2. [三层授权模型](#二三层授权模型)
3. [数据模型](#三数据模型)
4. [核心流程](#四核心流程)
5. [API 设计](#五api-设计)
6. [工具发现与临时授权](#六工具发现与临时授权)
7. [审计与治理](#七审计与治理)
8. [与现有系统的集成路径](#八与现有系统的集成路径)
9. [迁移步骤](#九迁移步骤)

---

## 一、问题定义

### 1.1 当前架构的矛盾

企业级 AI 中台面临一个核心矛盾：

| 维度 | 显式绑定 | 完全自主 |
|------|---------|---------|
| 安全管控 | ✅ 强 | ❌ 弱 |
| 运维成本 | ❌ N×M 重复 | ✅ 零配置 |
| LLM 灵活性 | ❌ 刚性 | ✅ 灵活 |
| 审计合规 | ✅ 清晰 | ❌ 模糊 |

当 100 个 Agent 都需要调用 memory_read、kb_search 等基础工具时，100 条绑定记录全是重复劳动。但完全放开又无法回答"哪个 Agent 为什么调用了生产数据库"。

### 1.2 工具重合度分析

```
场景：企业部署 50 个 Agent
┌─────────────────────────────────────┬──────────┐
│ 工具                                │ 使用率   │
├─────────────────────────────────────┼──────────┤
│ memory_read / memory_write          │ 100%    │  ← 所有 Agent 都需要
│ kb_search                           │ 85%     │  ← 大多数 Agent
│ sub_agent                           │ 70%     │
│ pdf_parse                           │ 40%     │  ← 部分 Agent
│ sql_query                           │ 25%     │  ← 少数 Agent
│ send_email                          │ 15%     │  ← 特定 Agent
│ production_db_write                 │ 5%      │  ← 极少数 Agent
└─────────────────────────────────────┴──────────┘
```

核心洞察：**工具的使用率呈长尾分布**。头部工具几乎人人需要，尾部工具需要严格管控。

---

## 二、三层授权模型

### 2.1 架构总览

```
┌──────────────────────────────────────────────────────────────────┐
│                    Agent 工具空间                                  │
│                                                                   │
│  ┌──────────────────────────────────────────────────────────┐    │
│  │  Layer 1: 系统核心 (system.core)                          │    │
│  │  自动注入，所有 Agent 默认可用，无需绑定                    │    │
│  │  包含: memory_read/write, session_search,                 │    │
│  │        kb_search, sub_agent, call_mcp_tool, run_workflow  │    │
│  │  来源: V043 迁移 seed + 系统自动维护                       │    │
│  └──────────────────────────────────────────────────────────┘    │
│                                                                   │
│  ┌──────────────────────────────────────────────────────────┐    │
│  │  Layer 2: 授权能力域 (Skill Binding)                       │    │
│  │  Agent 绑定 Skill = 获得该能力域的授权                      │    │
│  │  例: Agent A 绑定 "文档处理" Skill                         │    │
│  │      → 可调用 pdf_parse, docx_gen, ocr 等工具               │    │
│  │  绑定在能力域层面，底层工具增删不影响授权关系               │    │
│  └──────────────────────────────────────────────────────────┘    │
│                                                                   │
│  ┌──────────────────────────────────────────────────────────┐    │
│  │  Layer 3: 动态发现 (Tool Search + Temp Auth)              │    │
│  │  超出已授权范围时，LLM 通过 tool_search 发现                │    │
│  │  → 返回匹配的工具定义                                      │    │
│  │  → 临时授权使用（审计日志 + TTL）                          │    │
│  │  → 可选：触发管理员审批                                    │    │
│  └──────────────────────────────────────────────────────────┘    │
└──────────────────────────────────────────────────────────────────┘
```

### 2.2 各层详细说明

#### Layer 1: 系统核心

| 属性 | 值 |
|------|-----|
| 绑定方式 | 自动注入，无需任何配置 |
| 包含工具 | memory_read/write, session_search, kb_search, knowledge_list_spaces, sub_agent, call_mcp_tool, run_workflow |
| 数据源 | `mcp_skill` 表 `name = 'system.core'` |
| 路由方式 | jhost MCP Server (Streamable HTTP) |
| 可否禁用 | 可在 `mcp_my_tool.is_enabled = 0` 或 Skill 设为 `stale` |
| 适用场景 | 所有 Agent 都需要的基础设施能力 |

**实现逻辑** (`McpToolEngine.listAvailableTools()`):

```java
// 追加 system.core skill 的工具（所有 Agent 默认可用，无需绑定）
List<Long> systemToolIds = skillManager.getSystemCoreToolIds();
if (!systemToolIds.isEmpty()) {
    List<McpMyTool> systemTools = myToolMapper.selectList(
            new LambdaQueryWrapper<McpMyTool>()
                    .in(McpMyTool::getId, systemToolIds)
                    .eq(McpMyTool::getIsEnabled, 1));
    for (McpMyTool tool : systemTools) {
        // 去重 + 添加
    }
}
```

#### Layer 2: 授权能力域

| 属性 | 值 |
|------|-----|
| 绑定方式 | 管理员或自动审批分配 |
| 授权单元 | Skill（能力域），非单个工具 |
| 数据源 | `mcp_agent_skill` 表 |
| 审批流 | 可通过 `mcp_approval` 流程，`approval_type = 'skill_binding'` |
| 适用场景 | Agent 需要常规使用的业务能力 |

**Skill 作为能力域的设计**:

```yaml
# Skill 本质上是"能力域"，不是工具列表
document_processing:
  display_name: "文档处理"
  capabilities:
    - "PDF 解析与内容提取"
    - "文档格式转换（MD/DOCX/HTML）"
    - "OCR 识别"
  tools: [pdf_parse, docx_gen, ocr, md_convert]
  # Agent 绑定的是这个能力域
  # 底层工具增删 → 不影响 Agent 的绑定关系
  # 新增工具自动对已绑定的 Agent 生效
```

优势：
- 100 个 Agent 绑定同一个 Skill，只需 100 条记录，而不是 100×N 条
- 增加新工具时，给 Skill 加一个 entry 即可，所有绑定的 Agent 自动获得
- 工具下架时，从 Skill 移除即可，无需遍历所有 Agent

#### Layer 3: 动态发现

| 属性 | 值 |
|------|-----|
| 触发方式 | LLM 调用 `tool_search`（L1+L2 都无匹配时） |
| 返回结果 | 匹配的工具定义（最多 `maxResults` 个） |
| 授权模式 | 临时授权（带 TTL），记录审计日志 |
| 后续动作 | 可选触发审批，决定是否永久加入授权 |
| 适用场景 | 偶发的跨域查询，Agent 遇到了意料之外的需求 |

### 2.3 LLM 视角的工具呈现

```
可用工具：
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📌 系统工具（所有 Agent 默认可用）
  memory_read      - 搜索长期记忆
  memory_write     - 记住重要信息
  kb_search        - 搜索知识库
  sub_agent        - 委派子任务
  ...

📌 已授权能力域：文档处理
  pdf_parse        - [文档处理] 解析 PDF 文件
  docx_gen         - [文档处理] 生成 DOCX
  ocr              - [文档处理] 图片文字识别

📌 已授权能力域：数据分析
  sql_query        - [数据分析] 执行 SQL 查询
  chart_gen        - [数据分析] 生成图表
  trend_analysis   - [数据分析] 趋势分析

📌 可发现（需要时可用 tool_search 搜索）
  tool_search      - 搜索当前未显示的其他工具
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

---

## 三、数据模型

### 3.1 核心表结构

只需在现有模型上做少量扩展，无需新增表：

```sql
-- mcp_skill 表增加 category_path 字段（已有）
-- 用于 Skill 层级分类，如 "system.core" / "business.document" / "business.data"

-- mcp_agent_skill 表（已有）
-- 表示 Agent → Skill 的授权关系
-- 不需要 tool_ids 过滤字段，授权单元就是整个 Skill

-- 新增临时授权表（可选，L3 用）
CREATE TABLE `mcp_temp_auth` (
  `id`              BIGINT    NOT NULL,
  `agent_id`        BIGINT    NOT NULL COMMENT '被授权的 Agent',
  `tool_id`         BIGINT    NOT NULL COMMENT '临时授权的工具',
  `expires_at`      DATETIME  NOT NULL COMMENT '过期时间',
  `grant_reason`    VARCHAR(500) COMMENT '授权原因（LLM 的 tool_search query）',
  `granted_by`      VARCHAR(50) DEFAULT 'tool_search' COMMENT '授权方式',
  `max_uses`        INT       DEFAULT 0 COMMENT '最大使用次数，0=不限',
  `use_count`       INT       DEFAULT 0,
  `created_at`      DATETIME,
  PRIMARY KEY (`id`),
  INDEX `idx_agent_tool` (`agent_id`, `tool_id`),
  INDEX `idx_expires` (`expires_at`)
);
```

### 3.2 分层数据流

```
┌─────────────┐    ┌──────────────────┐    ┌──────────────┐
│  Agent 请求 │───→│  McpToolEngine   │───→│  权限校验     │
│  callTool() │    │  listAvailable() │    │  checkPerm() │
└─────────────┘    └──────────────────┘    └──────────────┘
                           │                       │
                           ↓                       ↓
                    ┌──────────────────────────────────────┐
                    │          三层工具组装                  │
                    │                                      │
                    │  ① system.core (自动注入)             │
                    │      ↓ skillManager.getSystemToolIds()│
                    │                                      │
                    │  ② Skill 绑定 (mcp_agent_skill)      │
                    │      ↓ skillManager.getAgentSkills()  │
                    │                                      │
                    │  ③ 临时授权 (mcp_temp_auth)          │
                    │      ↓ tempAuthMapper.validAuths()    │
                    └──────────────────────────────────────┘
```

---

## 四、核心流程

### 4.1 工具列表组装流程

```
listAvailableTools(agentId)
│
├─ ① 加载 system.core 工具
│    └─ mcp_skill WHERE name = 'system.core'
│        → mcp_skill_tool → mcp_my_tool WHERE is_enabled = 1
│        → 添加到 result（跳过已在 result 中的）
│
├─ ② 加载 Agent 绑定的 Skill 工具
│    └─ mcp_agent_skill WHERE agent_id = ? AND is_enabled = 1
│        → mcp_skill → mcp_skill_tool → mcp_my_tool
│        → 添加到 result（去重）
│
├─ ③ 加载独立绑定的工具（向后兼容）
│    └─ mcp_agent_binding WHERE agent_id = ? AND is_enabled = 1
│        → mcp_plugin_instance → mcp_my_tool
│        → 添加到 result（去重）
│
├─ ④ 加载临时授权工具（L3）
│    └─ mcp_temp_auth WHERE agent_id = ? AND expires_at > NOW()
│        → mcp_my_tool
│        → 添加到 result（去重，标记为临时）
│
└─ 返回 result
```

### 4.2 权限校验流程

```
checkPermission(request, server, toolDef)
│
├─ 非 Agent 调用 → 跳过
├─ toolDef == null → 走全局查找
│
├─ Layer 1: system.core 工具？
│   └─ skillManager.isSystemCoreTool(toolDef.getId()) → 跳过 ✅
│
├─ Layer 2: 已绑定 Skill？
│   └─ 检查 agent_skill + agent_binding → 通过 ✅
│
├─ Layer 3: 临时授权有效？
│   └─ mcp_temp_auth 有未过期的记录 → 通过 ✅
│
└─ 以上都不满足 → SecurityException ❌
```

### 4.3 Skill 工具变更传播

Skill 是一个动态的能力域，其工具列表可以变化：

```
场景：管理员给"文档处理" Skill 新增了一个 markdown_export 工具

Skill 新增工具前：
  文档处理 Skill → 工具: [pdf_parse, docx_gen]
  Agent A (绑定文档处理) → 可用: [pdf_parse, docx_gen]

Skill 新增工具后：
  文档处理 Skill → 工具: [pdf_parse, docx_gen, markdown_export]
  Agent A (绑定文档处理) → 可用: [pdf_parse, docx_gen, markdown_export]
  → Agent A 无需任何操作，下次 listAvailableTools 自动生效
```

这个机制通过 `ScenarioChangeEvent` 类似的事件机制实现：

```java
@Component
public class SkillChangeListener {
    @EventListener
    public void onSkillChange(SkillChangeEvent event) {
        // 刷新 Skill 缓存
        skillManager.evictCache(event.getSkillId());
        // 可选：通知所有绑定了该 Skill 的 Agent
        log.info("Skill {} 已变更，影响 {} 个 Agent", event.getSkillId(), affectedCount);
    }
}
```

---

## 五、API 设计

### 5.1 工具列表 API（增强）

```java
// McpToolEngine 新增方法
public AgentToolContext listAvailableToolsWithContext(Long agentId) {
    List<McpToolVO> systemTools = loadSystemCoreTools();
    List<McpToolVO> skillTools = loadBoundSkillTools(agentId);
    List<McpToolVO> boundTools = loadDirectBoundTools(agentId);
    List<McpToolVO> tempTools = loadTempAuthorizedTools(agentId);

    return new AgentToolContext(systemTools, skillTools, boundTools, tempTools);
}

public record AgentToolContext(
    List<McpToolVO> systemTools,       // L1: 来源 system.core
    List<McpToolVO> skillTools,        // L2: 来源 Skill 绑定（含 skill 名称）
    List<McpToolVO> directTools,       // L2: 直接绑定的独立工具
    List<McpToolVO> tempTools          // L3: 临时授权工具
) {
    // 合并为 LLM 可见的工具列表
    public List<Map<String, Object>> toOpenAiFormat() { ... }
}
```

### 5.2 Skill 绑定管理

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/skills` | GET | 列出所有已发布 Skill |
| `/api/skills/{id}/tools` | GET | 查看 Skill 包含的工具 |
| `/api/agents/{id}/skills` | GET | 查看 Agent 已绑定的 Skill |
| `/api/agents/{id}/skills` | POST | 为 Agent 绑定 Skill（可触发审批） |
| `/api/agents/{id}/skills/{skillId}` | DELETE | 解除绑定 |
| `/api/agents/{id}/tools/context` | GET | 查看 Agent 三层工具上下文 |

### 5.3 临时授权管理

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/agents/{id}/temp-auth` | GET | 查看 Agent 的临时授权列表 |
| `/api/agents/{id}/temp-auth` | POST | 手动授予临时授权 |
| `/api/agents/{id}/temp-auth/{id}` | DELETE | 撤销临时授权 |
| `/api/temp-auth/expired` | GET | 查看已过期的临时授权（审计用） |

---

## 六、工具发现与临时授权

### 6.1 tool_search 工作流

```
LLM 在当前工具列表中找不到合适的工具
│
├─ 调用 tool_search(query="需要查询公司考勤制度")
│
├─ ToolSearchService.searchTools(query, agentId)
│   ├─ 对所有 mcp_my_tool（排除已可见的）评分
│   │   - name 匹配 +10
│   │   - description 匹配 +10
│   │   - 分词部分匹配 +3
│   ├─ 取 Top N (maxResults=5)
│   └─ 返回工具定义
│
├─ LLM 看到搜索到的工具定义
│   ├─ kb_search (score=20) - 知识库搜索
│   └─ policy_query (score=13) - 政策查询
│
├─ LLM 决定使用 kb_search
│
├─ McpToolEngine.callTool("kb_search", ...)
│   ├─ 不在 L1/L2 → 检查 mcp_temp_auth
│   ├─ 没有临时授权 → 自动创建一个（TTL=30min, max_uses=5）
│   ├─ 记录审计日志
│   └─ 执行调用
│
└─ 可选：通知管理员 "Agent A 正在使用未绑定的工具 kb_search"
```

### 6.2 临时授权 TTL 策略

| 场景 | TTL | max_uses |
|------|-----|----------|
| 偶发查询 | 30 min | 5 |
| 持续使用 | 24 h | 50 |
| 紧急绕过 | 2 h | 1 |
| 试用评估 | 7 d | 100 |

临时授权即将过期时，可在 LLM 响应中提示：

```
"我刚刚使用了 kb_search 查询了考勤制度。这个工具当前是临时授权。
如果你需要我经常查询知识库，建议管理员为当前 Agent 绑定知识库相关的 Skill。"
```

### 6.3 自动审批链

```java
@Component
public class ToolSearchApprovalChain {

    @EventListener
    public void onTempAuthThresholdReached(TempAuthUsageEvent event) {
        if (event.getUseCount() >= AUTOPROMOTE_THRESHOLD) {
            // 同一个 Agent 反复使用同一个临时授权工具 → 自动触发审批
            approvalEngine.createApproval(ApprovalRequest.builder()
                .type("skill_binding_promotion")
                .agentId(event.getAgentId())
                .toolId(event.getToolId())
                .reason("Agent 已 " + event.getUseCount() + " 次使用此工具")
                .autoApprove(true)   // 低风险工具自动审批
                .ttl(Duration.ofDays(7))
                .build());
        }
    }
}
```

---

## 七、审计与治理

### 7.1 审计日志

所有跨层调用都需要记录关键信息：

```sql
CREATE TABLE `mcp_auth_audit_log` (
  `id`              BIGINT    NOT NULL,
  `agent_id`        BIGINT    NOT NULL,
  `tool_id`         BIGINT    NOT NULL,
  `auth_layer`      TINYINT   NOT NULL COMMENT '1=system.core, 2=skill, 3=temp_auth',
  `skill_id`        BIGINT             COMMENT '如果是通过 Skill 授权的',
  `temp_auth_id`    BIGINT             COMMENT '如果是临时授权',
  `action`          VARCHAR(20) NOT NULL COMMENT 'allow / deny / temp_grant',
  `reason`          VARCHAR(500),
  `created_at`      DATETIME,
  PRIMARY KEY (`id`),
  INDEX `idx_agent` (`agent_id`),
  INDEX `idx_tool` (`tool_id`),
  INDEX `idx_layer` (`auth_layer`)
);
```

### 7.2 治理报表

| 报表 | 用途 |
|------|------|
| 按层统计的调用分布 | 了解 L1/L2/L3 各自占比，评估授权策略是否合理 |
| 临时授权使用排行 | 哪些工具被频繁临时使用 → 考虑加入 Skill |
| 被拒绝的调用请求 | 哪些 Agent 尝试调用未授权的工具 → 可能暴露需求 |
| 跨层调用趋势 | L3 占比上升 → 授权不足；L1 占比过高 → 可能被滥用 |

### 7.3 治理策略自动化

```
L3 调用占比 > 20%  → 提示："部分 Agent 频繁使用临时授权，建议扩展现有 Skill"
同一 Agent 对同一工具 L3 调用 > 5 次 → 自动触发审批
L1 工具被极少使用 → 考虑从 system.core 移除，改为 Skill 绑定
```

---

## 八、与现有系统的集成路径

### 8.1 现有代码改动量

| 文件 | 改动 |
|------|------|
| `McpToolEngine.java` | `listAvailableTools()` 增加 L1 + L3 注入（✅ 已实现 L1） |
| `McpToolEngine.java` | `checkPermission()` 增加 L1 + L3 旁路（✅ 已实现 L1） |
| `SkillManager.java` | 增加 `getSystemCoreToolIds()` / `isSystemCoreTool()`（✅ 已实现） |
| `SkillManager.java` | 增加缓存失效方法 |
| `McpSkillService.java` | 触发 SkillChangeEvent 当 Skill 工具变更时 |
| 新增 `McpTempAuthService.java` | 临时授权 CRUD + 过期清理 |
| 新增 `McpAuthAuditService.java` | 审计日志记录 |

### 8.2 向后兼容

- 现有的 `mcp_agent_binding` 继续生效，作为 L2 的补充路径
- 现有的 L1 system.core 自动注入不变
- L3 是纯新增功能，不影响现有行为
- `listAvailableTools()` 返回值不变，新增 `listAvailableToolsWithContext()` 供新 UI 使用

### 8.3 配置项

```yaml
ailite:
  skill:
    temp-auth:
      enabled: true
      default-ttl: 30m
      default-max-uses: 5
      auto-promote-threshold: 10    # 使用次数超限→自动触发审批
    system-core:
      enabled: true
      skill-name: system.core
```

---

## 九、迁移步骤

### Phase 1：基础结构（1天）

1. 创建 `mcp_temp_auth` 表（MySQL + SQLite 迁移 V045）
2. 创建 `McpTempAuth` 实体 + `McpTempAuthMapper`
3. 创建 `McpTempAuthService`（CRUD + 过期清理）
4. 创建 `mcp_auth_audit_log` 表 + 实体 + Mapper

### Phase 2：L3 动态发现（1天）

5. `McpToolEngine` 增加 L3 工具注入（读取有效临时授权）
6. `checkPermission()` 增加 L3 旁路
7. LLM 调用 `tool_search` 后自动创建临时授权记录
8. 前端 `AgentToolContext` API 返回分层工具列表

### Phase 3：治理闭环（1天）

9. 实现自动审批链（`ToolSearchApprovalChain`）
10. 治理报表 API
11. `SkillChangeEvent` + `SkillChangeListener`
12. 前端治理面板

### 验收标准

| 标准 | 验证方式 |
|------|---------|
| 未绑定任何 Skill 的新 Agent 能看到 system.core 工具 | `GET /api/agents/{id}/tools` |
| 绑定 Skill 后工具列表自动扩展 | 同上，对比前后 |
| LLM 调用 `tool_search` 后可使用搜索到的工具 | 端到端测试 |
| 临时授权过期后工具调用被拒绝 | 等待 TTL 后调用 |
| 频繁使用同一临时工具触发审批 | 配置阈值后验证 |
| Skill 新增工具后，绑定的 Agent 自动可见 | 不重启服务验证 |

---

> **设计哲学总结**  
> 绑定 = 授权（Agent 获得能力域权限）  
> 不绑定 ≠ 不可用（Agent 可临时发现和使用）  
> 发现 ≠ 自动授权（每次使用都有审计，频繁使用触发审批）
