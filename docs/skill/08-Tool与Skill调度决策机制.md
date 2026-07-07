# LiteKnow Tool 与 Skill 的调度决策机制

> 问题：Agent 同时绑定了 Tool 和 Skill 时，如何决定先调哪个？  
> 核心原则：**LLM 自主决策 + 显式上下文引导**，不做硬编码优先级

---

## 一、问题的本质

Agent 看到的工具来源有三个层次：

```
Agent 视角的工具列表
│
├─ [Skill 展开的工具]    ← 来自 mcp_agent_skill → mcp_skill_tool → mcp_my_tool
│   ├─ skill__document__pdf_parser      "[标书评审] 解析标书"
│   └─ skill__document__docx_generator  "[标书评审] 生成报告"
│
├─ [独立绑定的工具]      ← 来自 mcp_agent_binding → mcp_my_tool（已有逻辑）
│   ├─ kb_search            "知识库搜索"
│   └─ file_list            "文件列表"
│
└─ [全局可用工具]         ← 来自 mcp_my_tool（权限允许的全部工具，可选）
    └─ system_status        "系统状态查询"
```

**LLM 看到的是扁平的 tools 数组**，它并不知道这些工具来自 Skill 还是独立绑定。它只根据：
- 工具名（`name`）
- 工具描述（`description`）
- 当前对话上下文（`user query` + system prompt）

来做选择。所以问题的本质是：**如何呈现工具列表，让 LLM 做出正确的选择**。

---

## 二、设计策略：三层引导

### 2.1 第一层：System Prompt Skill 上下文

将 Agent 绑定的 Skill 以自然语言描述注入 system prompt，作为 LLM 的"顶部引导"：

```
你绑定了以下能力包（Skill），在遇到对应场景时优先使用：

1. 📄 标书评审助手（bid_evaluator）
   用途：自动评估标书的完整性和合规性
   适用场景：用户上传标书文件要求评审时
   包含工具：pdf_parser, docx_generator

2. 📤 文档导出（doc_exporter）
   用途：将内容导出为 Word/PDF
   适用场景：用户要求保存或导出文档时
   包含工具：export_docx, export_pdf
   ⚠️ 此 Skill 中的导出操作需要审批

此外还有以下独立工具可按需使用：kb_search, file_list
```

这个上下文出现在 tools 数组**之前**，LLM 先读完这段描述，再看工具列表，自然知道哪个工具属于哪个场景。

### 2.2 第二层：工具名 + 描述前缀

每个来自 Skill 的工具，名称和描述都被增强：

| 原始工具 | Skill 展开后的形式 |
|---------|-----------------|
| `pdf_parser` | `"name": "skill__document__pdf_parser"` |
| | `"description": "[标书评审助手] 解析标书 PDF 文件。来自 Skill: 标书评审助手"` |
| `export_docx` | `"name": "need_approval__export_docx"` |
| | `"description": "[文档导出] ⚠️ 将内容导出为 Word 格式（需审批）。来自 Skill: 文档导出"` |

独立工具的描述保持不变：
```json
{
  "name": "kb_search",
  "description": "知识库语义搜索，输入查询返回相关文档片段"
}
```

LLM 通过 `[标书评审助手]` 这样的分组标记和 `⚠️` 标记自然区分工具的归属。

### 2.3 第三层：去重规则

**核心规则：一个工具在 LLM 视角中只能出现一次。**

```
Agent 绑定了 Skill A（含工具 T1, T2）
Agent 也独立绑定了工具 T1
                    ↓
T1 只出现在 Skill A 展开的列表中，不在独立列表中重复出现
                    ↓
LLM 不会困惑 "为什么同一个工具出现两次"
```

如果两个不同的 Skill 都引用了同一个工具：

```
Skill A 含 T1, Skill B 也含 T1
                    ↓
T1 出现在两个 Skill 下（场景不同，描述不同）
LLM 根据"当前在哪个 Skill 场景"来判断
                    ↓
示例：
  skill__document__pdf_parser  "[标书评审] 解析标书 PDF"
  skill__knowledge__pdf_parser  "[知识入库] 解析 PDF 并提取知识点"
                    ↓
同一个 MCP 工具，但用法不同，LLM 根据场景选
```

### 2.4 三层合成效果

```
System Prompt:
  "你绑定了以下能力包：标书评审助手(...)、文档导出(...)"

Tools:
  ┌─ Skill 展开 ──────────────────────────────
  │  skill__document__pdf_parser    ← 优先
  │  skill__document__docx_generator
  │  need_approval__export_docx     ← ⚠️ 需审批
  ├─ 独立工具 ────────────────────────────────
  │  kb_search                      ← 无 Skill 归属
  │  file_list
  └──────────────────────────────────────────

LLM 决策逻辑（隐式）：
  用户说 "帮我评审这份标书" → 匹配 [标书评审助手] 前缀 → 调 pdf_parser
  用户说 "搜索一下质检标准" → 无匹配 Skill → 调 kb_search
```

---

## 三、优先级不是硬编码的

### 3.1 为什么不做硬优先级

| 方案 | 问题 |
|------|------|
| "Skill 展开的工具优先显示" | LLM 不一定先选排在前面的工具 |
| "独立工具优先" | 那绑 Skill 就没意义了 |
| "命中关键词就强制调某个 Skill" | 企业场景多变，关键词规则永远追不上业务 |

正确的思路：**LLM 是决策者，不是执行者。** LiteKnow 要做的是提供足够的信息让 LLM 决策，而不是替它决策。

### 3.2 "Skill" 本质是给 LLM 的上下文

```
不带 Skill 时：
  LLM 看到：pdf_parser（一个工具）
  LLM 判断：用户要解析 PDF → 那就调吧（不知道为什么调）

带 Skill 时：
  LLM 看到：标书评审助手 → 包含 pdf_parser
  LLM 判断：用户在评审标书 → 应该在标书评审场景下用 pdf_parser
           → 调之前先检查文件完整性（pre_check.py）
           → 调之后要生成评审报告（下个工具）
```

**Skill 的价值不是"优先"，而是"场景化"。** LLM 选择了场景，自然就选择了对应的工具。

### 3.3 唯一例外：need_approval__ 前缀

这不是优先级，而是**安全拦截**。`McpToolEngine` 检测到工具名以 `need_approval__` 开头时，强制走审批流——不管 LLM 怎么选的工具。这个拦截发生在工具执行层，不是 LLM 决策层。

---

## 四、具体实现

### 4.1 去重逻辑

```java
// SkillManager.java
public List<FunctionTool> listAgentToolsWithSkill(Long agentId) {
    // 1. 收集所有被 Skill 占用的工具 ID
    Set<Long> boundToolIds = new HashSet<>();
    List<FunctionTool> skillTools = new ArrayList<>();

    List<SkillEntry> skills = skillCache.getByAgent(agentId);
    for (SkillEntry entry : skills) {
        for (SkillToolBind tool : entry.getTools()) {
            boundToolIds.add(tool.getToolId());
            // 展开为带 Skill 前缀的工具
            skillTools.add(toFunctionTool(entry, tool));
        }
    }

    // 2. 获取独立工具（排除已被 Skill 绑定的）
    List<FunctionTool> standaloneTools = toolEngine.getStandaloneTools(agentId);
    standaloneTools.removeIf(t -> boundToolIds.contains(t.getId()));

    // 3. 合并：Skill 工具在前，独立工具在后
    List<FunctionTool> result = new ArrayList<>();
    result.addAll(skillTools);
    result.addAll(standaloneTools);
    
    return result;
}
```

### 4.2 System Prompt 上下文构建

```java
// SkillManager.java
public String buildSkillContext(Long agentId) {
    List<SkillEntry> skills = skillCache.getByAgent(agentId);
    if (skills.isEmpty()) return "";
    
    StringBuilder sb = new StringBuilder();
    sb.append("你绑定了以下能力包（Skill），在遇到对应场景时优先使用：\n\n");
    
    for (int i = 0; i < skills.size(); i++) {
        SkillEntry entry = skills.get(i);
        McpSkill skill = entry.getSkill();
        sb.append(i + 1).append(". ")
          .append(entry.getIcon() != null ? getIcon(entry.getIcon()) + " " : "")
          .append(skill.getDisplayName()).append("（").append(skill.getName()).append("）\n");
        sb.append("   用途：").append(skill.getDescription()).append("\n");
        if (skill.getPromptHint() != null) {
            sb.append("   适用场景：").append(skill.getPromptHint()).append("\n");
        }
        sb.append("   包含工具：")
          .append(entry.getTools().stream()
              .map(SkillToolBind::getToolName)
              .collect(Collectors.joining(", ")))
          .append("\n\n");
    }
    
    // 列出独立工具
    sb.append("此外还有以下独立工具可按需使用。\n");
    
    return sb.toString();
}
```

### 4.3 注入点到 Agent 调用链

```java
// AgentController.callAgent() —— 关键修改点
public Result<AgentCallResult> callAgent(Long agentId, String query) {
    // 1. 获取 Skill 上下文 → 注入 system prompt
    String skillContext = skillManager.buildSkillContext(agentId);
    
    // 2. 获取工具列表（Skill 展开 + 独立工具，已去重）
    List<FunctionTool> tools = skillManager.listAgentToolsWithSkill(agentId);
    
    // 3. 传给 Python AI service（原逻辑增强）
    //    原: aiServiceClient.chatJsonWithHistory(query, ..., tools)
    //    改: aiServiceClient.chatJsonWithHistory(query, ..., tools, skillContext)
    
    // 4. LLM 返回 → 有 tool_calls？→ 执行 → 循环
}
```

---

## 五、边界情况

### 5.1 一个工具同时在 Skill 和独立绑定中

**规则**：以 Skill 为准，独立绑定中排除。

```
Agent 绑定：
  Skill: 标书评审（含 pdf_parser, docx_generator）
  独立工具: pdf_parser, kb_search
                    ↓
LLM 看到的：
  skill__document__pdf_parser     ← 来自 Skill，带 [标书评审] 前缀
  skill__document__docx_generator ← 来自 Skill
  kb_search                       ← 独立工具

用户说 "解析这个 PDF" → LLM 看到两个选项：
  1. skill__document__pdf_parser（在标书评审场景下）
  2. （没有独立 pdf_parser，已被排除）
→ LLM 选择 1，进入标书评审场景
```

### 5.2 同一个工具在两个 Skill 中

**规则**：各属于各自的 Skill，出现两次但描述不同。

```
Skill A: 标书评审（含 pdf_parser）
Skill B: 知识入库（含 pdf_parser）
                    ↓
LLM 看到的：
  skill__document__pdf_parser     "[标书评审] 解析标书文件"
  skill__knowledge__pdf_parser    "[知识入库] 解析 PDF 并入库"
```

`McpToolEngine.callTool()` 收到 `skill__document__pdf_parser` 时：
- 去掉前缀 `skill__document__`，得到实际工具名 `pdf_parser`
- 记录当前 Skill 上下文（标书评审）
- 执行 `pdf_parser` MCP 工具

### 5.3 Agent 没有绑定任何 Skill

**规则**：回退到现有行为——返回独立工具列表。

```java
public List<FunctionTool> listAgentToolsWithSkill(Long agentId) {
    List<SkillEntry> skills = skillCache.getByAgent(agentId);
    if (skills.isEmpty()) {
        // 向后兼容：返回平铺工具列表
        return toolEngine.listRawTools(agentId);
    }
    // ... 正常的 Skill 展开逻辑
}
```

---

## 六、借鉴 Hermes：统一 ReAct Loop + "万物皆工具"

### 6.1 当前架构的问题

当前 Agent 的入口是 3 路并行的，编排逻辑分散：

```
AgentController（当前）
    ├─ /api/rag/chat/agent/stream    → RAG 问答（Python service）
    ├─ /api/mcp/call-tool             → MCP 工具执行（Java McpToolEngine）
    ├─ /api/workflow/trigger          → 工作流（Java WorkflowService）
    └─ /api/agent/call                → Agent 对话（含记忆拼接，Java+Python）
```

编排逻辑有的在 Java（workflow 状态机），有的在 Python（ReAct 循环），有的在各处硬编码（历史记录拼接）。导致：

- 新增一种能力（如 sub_agent 委派），要改多处代码
- 调用链路不统一，审计日志分散
- LLM 看到的工具列表和实际可用能力不完全匹配

### 6.2 Hermes 的解法：Everything is a Tool

```
Hermes 设计原则：
  LLM 的输出只有两种：最终回答 or 工具调用
  所有能力都包装成工具：
    ├─ tool: kb_search           ← 知识库检索（原 RAG 能力）
    ├─ tool: sub_agent           ← 委派子 Agent
    ├─ tool: memory_read         ← 读取记忆
    ├─ tool: memory_write        ← 写入记忆
    ├─ tool: call_mcp_tool       ← 调用 MCP 工具（现有工具的通用入口）
    └─ tool: run_workflow        ← 触发工作流
```

**统一入口后，Agent 的行为简化为一个标准的 ReAct Loop：**

```
AgentController.callAgent()  ← 唯一入口
    │
    ▼
┌───────────────────────────────────────────────────┐
│  ReAct Loop（单一循环，不区分能力来源）              │
│                                                    │
│  ① 加载 Agent 的工具列表（Skill 展开 + 系统工具）    │
│     ├─ Skill 展开的工具（由 SkillManager 提供）      │
│     ├─ 系统工具（memory_read/write, sub_agent 等）  │
│     └─ 独立工具（未绑定 Skill 的 MCP 工具）          │
│                                                    │
│  ② LLM 推理 → 选择工具                              │
│                                                    │
│  ③ 执行工具调用（统一由 McpToolEngine 执行）         │
│     ├─ 工具名有 skill__ 前缀 → 执行 Skill 脚本钩子   │
│     ├─ 工具名是 memory_read/write → 调用记忆模块    │
│     ├─ 工具名是 sub_agent → 启动子 Agent ReAct Loop │
│     └─ 其他 → 调用 MCP 插件                          │
│                                                    │
│  ④ 结果写回对话历史 → 回到 ②                        │
└───────────────────────────────────────────────────┘
```

### 6.3 专家团队模板 + 工具化 sub_agent 混合模式

#### 核心思想

```
确定场景 → 走模板（确定性、可测试、低 Token 消耗）
未知场景 → 走 LLM 自由拆（灵活性、覆盖长尾）
           ↑
   两种模式底层都走同一个 sub_agent 工具机制
           ↓
    执行层统一，不搞两套基础设施
```

#### 两种触发模式

```
收到用户请求
    │
    ├─ 有指定专家团队？
    │     ├─ 是 → 走模板模式
    │     │     ├─ 按 executionMode（serial/parallel/hybrid）执行
    │     │     ├─ 子 Agent 的 role/prompt 由 TeamMember 定义
    │     │     ├─ hybrid 模式按 dependsOn 推导 DAG 拓扑序
    │     │     └─ 执行路径完全可预期、可测试
    │     │
    │     └─ 否 → 走 LLM 自由模式
    │           ├─ 工具列表中加入 sub_agent 工具
    │           ├─ LLM 自主决定调不调、调哪个、调几个
    │           └─ 执行路径每次可能不同
    │
    └─ 两种模式最终都走 McpToolEngine → 子 Agent ReAct Loop
```

#### 专家团队模板

```json
// DB 存储（AiTeam.teamConfig JSON 字段）
// 对应 Java Record: TeamMember(String role, int order, String prompt,
//                              Long subAgentId, List<Integer> dependsOn,
//                              Long templateId, Long agentId)
{
  "executionMode": "hybrid",
  "members": [
    {
      "role": "document_parser",
      "order": 1,
      "prompt": "你是一个标书文档解析专家，擅长提取标书中的章节结构和关键信息",
      "agentId": null,
      "templateId": 101,
      "dependsOn": []
    },
    {
      "role": "compliance_expert",
      "order": 2,
      "prompt": "你是一个招投标合规专家，熟悉《招标投标法》及行业规范",
      "agentId": null,
      "templateId": 102,
      "dependsOn": [1]
    },
    {
      "role": "risk_analyst",
      "order": 3,
      "prompt": "你擅长识别标书中的潜在风险点，包括价格异常、条款陷阱等",
      "agentId": null,
      "templateId": 103,
      "dependsOn": [1]
    },
    {
      "role": "report_generator",
      "order": 4,
      "prompt": "你擅长将多个专家的分析结果整理为结构化评审报告",
      "agentId": null,
      "templateId": 104,
      "dependsOn": [2, 3]
    }
  ]
}
```

说明：
- `agentId` — 直绑员工（一级），优先于 templateId
- `templateId` — 关联 AI 岗位（二级），按岗位匹配合适员工
- `dependsOn` — 声明依赖的 order 列表，hybrid 模式据此推导 DAG 拓扑序
- 三阶段回退：agentId → templateId → 角色描述（fallback）

#### 执行流程（模板模式）

```
主 Agent 根据 executionMode 执行专家团队模板 "bid_review_team"

serial（串行 — 按 order 顺序，每个成员接收前一个的输出）:
  └─ document_parser(order:1) → compliance_expert(order:2) → report_generator(order:3)

parallel（并行 — 所有成员接收相同原始输入）:
  ├─ document_parser       ← 相同 input
  ├─ compliance_expert     ← 相同 input
  └─ risk_analyst          ← 相同 input

hybrid（DAG 拓扑序 — 根据 dependsOn 自动推导并行度）:
  ├─ 第 1 批（无依赖）: document_parser
  ├─ 第 2 批（依赖 order:1）: compliance_expert, risk_analyst（并行）
  └─ 第 3 批（依赖 order:2,3）: report_generator（串行汇总）
```

#### 自由模式（LLM 自主拆解）

当无模板匹配时，`sub_agent` 作为一个标准 MCP 工具暴露给 LLM：

```json
{
  "name": "sub_agent",
  "description": "将子任务委派给专门的子 Agent 处理。适合需要独立上下文的子任务。",
  "parameters": {
    "type": "object",
    "required": ["task", "agent_profile"],
    "properties": {
      "task": {
        "type": "string",
        "description": "要委派的具体任务描述"
      },
      "agent_profile": {
        "type": "string",
        "description": "子 Agent 角色定义，如'你是一个数据分析专家'"
      },
      "tools": {
        "type": "array",
        "items": { "type": "string" },
        "description": "子 Agent 可用工具白名单（空=全部可用）"
      },
      "requires_review": {
        "type": "boolean",
        "description": "子 Agent 结果是否需要主 Agent 审核"
      }
    }
  }
}
```

模板模式由 `TemplateExecutor` 统一编排，底层通过 `SubAgentExecutor.execute()` 直接调用子 Agent，不走 MCP 工具调用链路。三种执行模式（serial/parallel/hybrid）共享同一套三阶段员工解析机制：agentId（直绑）→ templateId（岗位匹配）→ fallback（角色描述）。

#### 两种模式对比

| 维度 | 模板模式 | Llm 自由模式 |
|------|---------|-------------|
| 适用场景 | 高频确定业务（标书、日报、合规检查） | 模糊/长尾/一次性需求 |
| 稳定性 | ✅ 每次执行路径一致 | ❌ 每次可能不同 |
| 可测试性 | ✅ 可构造预期输出做回归 | ❌ 无法做确定性测试 |
| Token 消耗 | 低（不需要 LLM 思考怎么拆） | 高（每次要推理拆解策略） |
| 覆盖范围 | 预置场景有限 | 无限 |
| 模板来源 | 系统预置 + 管理员编排 + 自迭代沉淀 | 无模板 |
| 子 Agent 编排 | executionMode + dependsOn 推导 DAG | LLM 自主决定 |

#### 模板来源

```
模板的三个来源：

1. 系统预置
     ├─ 标书评审、合规检查、周报生成、供应商准入评估...
     └─ 随产品发布，立即可用

2. 管理员编排（前端可视化）
     ├─ 拖拽添加子 Agent
     ├─ 配置 role/profile/tools
     ├─ 编排串行/并行阶段
     └─ 保存即生效，不重启服务

3. 自迭代沉淀（与 04 文档联动）
     ├─ SkillAutoDiscoveryTrigger 检测到重复模式
     ├─ LLM 生成专家团队模板草案
     ├─ 推送给管理员审批
     └─ 审批通过后入库，作为新模板
```

第三点最有价值——自迭代的产出物从「创建一个 Skill」升级为「创建一个专家团队模板」。粒度更粗、价值更高、也更安全（模板里只有角色定义和流程编排，不包含可执行脚本，没有代码注入风险）。

#### 底层实现

```java
// TemplateExecutor.java —— 三种执行模式统一入口
@Component
@RequiredArgsConstructor
public class TemplateExecutor {

    private final AiTeamService expertTeamService;
    private final SubAgentExecutor subAgentExecutor;
    private final AiEmployeeMapper aiEmployeeMapper;
    private final AiPositionMapper aiPositionMapper;

    public String execute(Long teamId, Long agentId, String input, String sessionId) {
        AiTeam template = expertTeamService.getById(teamId);
        var execLog = expertTeamService.createExecLog(teamId, agentId, sessionId, input);
        long startTime = System.currentTimeMillis();

        try {
            List<TeamMember> members = parseTeamConfig(template.getTeamConfig());
            Map<String, Long> expertBindings = new LinkedHashMap<>();
            String result;

            switch (template.getExecutionMode()) {
                case "parallel" -> result = executeParallel(members, input, expertBindings);
                case "hybrid"   -> result = executeHybrid(members, input, expertBindings);
                default         -> result = executeSerial(members, input, expertBindings);
            }

            int durationMs = (int) (System.currentTimeMillis() - startTime);
            expertTeamService.completeExecLog(execLog.getId(), result, durationMs, JSON.toJSONString(expertBindings));
            return result;
        } catch (Exception e) {
            expertTeamService.failExecLog(execLog.getId(), e.getMessage(),
                    (int) (System.currentTimeMillis() - startTime));
            return "执行失败: " + e.getMessage();
        }
    }
}

// 团队成员配置（存在 AiTeam.teamConfig JSON 中）
public record TeamMember(
        String role,
        int order,
        String prompt,
        Long subAgentId,
        List<Integer> dependsOn,
        Long templateId,      // 岗位 ID（二级匹配）
        Long agentId          // 员工 ID（一级直绑）
) {}

// 三阶段员工解析：agentId（直绑）→ templateId（岗位匹配）→ fallback（角色描述）
private MemberExecutionResult callMember(TeamMember member, String input) {
    Long resolvedEmployeeId = null;
    String result;

    // Stage 1: agentId — 直接绑定具体员工
    if (member.agentId() != null) {
        AiEmployee employee = aiEmployeeMapper.selectById(member.agentId());
        if (employee != null) {
            result = subAgentExecutor.execute(employee.getId(), buildTaskPrompt(member, input), 0L);
            resolvedEmployeeId = employee.getId();
        } else {
            result = subAgentExecutor.executeAdhoc(member.role(), buildTaskPrompt(member, input), 0L, null);
        }
    }
    // Stage 2: templateId — 按岗位匹配活跃员工
    else if (member.templateId() != null) {
        AiEmployee employee = aiEmployeeMapper.selectOne(
            new LambdaQueryWrapper<AiEmployee>()
                .eq(AiEmployee::getAiPositionId, member.templateId())
                .eq(AiEmployee::getStatus, "active")
                .last("LIMIT 1"));
        if (employee != null) {
            result = subAgentExecutor.execute(employee.getId(), buildTaskPrompt(member, input), 0L);
            resolvedEmployeeId = employee.getId();
        } else {
            result = subAgentExecutor.executeAdhoc(member.role(), buildTaskPrompt(member, input), 0L, null);
        }
    }
    // Stage 3: fallback — 按角色描述直接执行
    else {
        result = subAgentExecutor.executeAdhoc(member.role(), buildTaskPrompt(member, input), 0L, null);
    }

    return new MemberExecutionResult(member.role(), result, resolvedEmployeeId);
}
```

DB 表设计：

```sql
-- 专家团队主表（即 AiTeam 实体）
-- teamConfig 以 JSON 数组存储 TeamMember 列表：
-- [{"role":"","order":1,"prompt":"","agentId":null,"templateId":null,"dependsOn":[]}]
CREATE TABLE ai_team (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    name            VARCHAR(100) NOT NULL COMMENT '团队名称',
    description     TEXT COMMENT '团队描述',
    type            VARCHAR(20) DEFAULT 'team' COMMENT '类型: team/template',
    category        VARCHAR(50) COMMENT '分类标签',
    icon            VARCHAR(255) COMMENT '图标',
    execution_mode  VARCHAR(20) DEFAULT 'serial' COMMENT '执行模式: serial/parallel/hybrid',
    team_config     JSON NOT NULL COMMENT '团队成员配置（TeamMember[]）',
    source_template_id BIGINT DEFAULT NULL COMMENT '来源模板 ID',
    is_enabled      TINYINT(1) DEFAULT 1,
    use_count       INT DEFAULT 0,
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 执行日志
CREATE TABLE expert_team_exec_log (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    team_id         BIGINT NOT NULL COMMENT '团队 ID',
    agent_id        BIGINT NOT NULL COMMENT '发起 Agent ID',
    session_id      VARCHAR(64) NOT NULL COMMENT '会话 ID',
    
    input_text      TEXT COMMENT '用户输入',
    output_text     TEXT COMMENT '执行输出',
    expert_bindings TEXT COMMENT '员工绑定快照 JSON',
    
    status          VARCHAR(20) DEFAULT 'running' COMMENT 'running/success/failed',
    error_message   TEXT,
    duration_ms     INT,
    
    started_at      DATETIME,
    completed_at    DATETIME,
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

### 6.4 memory_read/write 作为工具

把记忆操作暴露为工具，而不是在 Java 代码中硬编码注入：

```json
{
  "name": "memory_write",
  "description": "记住一个重要信息，供未来对话使用。适合：用户偏好、关键事实、业务规则。",
  "parameters": {
    "type": "object",
    "required": ["content", "memory_type"],
    "properties": {
      "content": { "type": "string", "description": "要记住的内容" },
      "memory_type": {
        "type": "string",
        "enum": ["preference", "fact", "business_rule"],
        "description": "记忆类型"
      },
      "importance": {
        "type": "integer", "minimum": 1, "maximum": 10,
        "description": "重要性 (1-10)，≥8 每次对话自动注入"
      }
    }
  }
}
```

```json
{
  "name": "memory_read",
  "description": "搜索之前记住的信息。适合：回忆用户偏好、查看历史事实。",
  "parameters": {
    "type": "object",
    "required": ["query"],
    "properties": {
      "query": { "type": "string", "description": "搜索关键词" }
    }
  }
}
```

**记忆注入策略变为两层**：

```
L0 — 被动注入（自动，无需 Agent 选择）
    ├─ 当前会话的最近 N 轮对话历史
    ├─ 重要性 ≥ 8 的长期记忆（用户偏好 / 全局规则）
    └─ 由 AgentController 在 ReAct Loop 开始时自动加载

L1 — 主动检索（Agent 自主选择，通过 tool calling）
    ├─ memory_read → 按需搜索历史记忆
    ├─ memory_write → 主动保存重要信息
    └─ 由 LLM 在 ReAct Loop 中自主决定何时调用
```

相比当前设计（所有记忆在 Java 代码拼好塞给 LLM），Hermes 模式更灵活：
- LLM 可以**自主决定**什么时候需要查记忆、什么时候需要写记忆
- 不需要在 Java 端做「重要性 ≥ 8 常驻注入」的硬编码策略
- 记忆读写也有审计日志（因为是工具调用）

### 6.5 统一后的工具列表全貌

```
Agent 视角的工具列表（统一 ReAct Loop 下）:
    │
    ├─ [Skill 展开的工具]           ← 来自 SkillManager
    │   ├─ skill__document__pdf_parser
    │   └─ skill__document__docx_generator
    │
    ├─ [系统工具]                   ← 所有 Agent 默认可用
    │   ├─ sub_agent               ← 子 Agent 委派
    │   ├─ memory_read             ← 记忆读取
    │   ├─ memory_write            ← 记忆写入
    │   └─ session_search          ← 历史会话搜索
    │
    └─ [独立 MCP 工具]            ← 未绑定 Skill 的工具
        └─ kb_search
```

### 6.6 向后兼容

这个转变不需要重写现有代码。只需要在 `McpToolEngine` 中增加一个「系统工具路由器」：

```java
// McpToolEngine.java 增强
public Object callTool(ToolCallRequest request) {
    // 1. 系统工具路由（新增）
    String toolName = request.getToolName();
    if (toolName.equals("sub_agent")) {
        return handleSubAgent(request);     // 启动子 ReAct Loop
    }
    if (toolName.equals("memory_read")) {
        return handleMemoryRead(request);   // 调用记忆模块
    }
    if (toolName.equals("memory_write")) {
        return handleMemoryWrite(request);  // 调用记忆模块
    }

    // 2. 原有 Skill 和 MCP 工具执行逻辑
    // ...
}
```

现有的 RAG 接口（`/api/rag/chat/agent/stream`）和工作流接口（`/api/workflow/trigger`）保留作为后台 API，但 Agent 不再直接调用它们——而是通过统一的 ReAct Loop + 工具调用来间接使用。

---

## 七、总结

```
Agent 同时绑定了 Tool 和 Skill 时如何决策？

LLM 视角：
  这不是一个"先调哪个"的问题，
  而是一个"当前在哪个场景"的问题。
  
  Skill 让 LLM 理解场景，而不是替 LLM 做优先级排序。
  系统工具（memory/sub_agent）让 LLM 自我管理，而不需要 Java 硬编码编排。

LiteKnow 的职责：
  ✅ 给 LLM 足够的场景信息（Skill 上下文）
  ✅ 给工具打好分组标签（[标书评审] 前缀）
  ✅ 去重，不让 LLM 困惑
  ✅ 提供系统工具，让 LLM 自主管理记忆和委派
  ✅ 预置专家团队模板，高频场景走确定性编排
  ✅ 未知场景回退 LLM 自由拆解，不丢灵活性

LLM 的职责：
  ✅ 根据用户意图 + 场景信息，选择合适的工具
  ✅ 自主决定何时查记忆、何时写记忆
  ✅ 复杂任务拆解后通过 sub_agent 委派

LiteKnow 不做：
  ❌ 硬编码工具优先级
  ❌ 关键词路由（"包含'标书'就调这个"）
  ❌ 限制 LLM 的选择范围
  ❌ 在 Java 代码中编排子 Agent 逻辑
  ❌ 让 LLM 自由拆解高频确定场景（走模板）
```
