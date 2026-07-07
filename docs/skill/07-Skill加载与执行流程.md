# LiteKnow Skill 加载与执行流程

> 基于：`06-Skill包结构与生命周期定义.md` + `02-LiteKnow_Tool_Skill落地方案（可开发交付版）.md`  
> 范围：Skill 从存储到运行时注入再到工具执行的完整链路  
> 核心问题：Agent 如何加载 Skill？Skill 中的工具如何被调用？脚本在哪个环节触发？

---

## 目录

1. [总体时序](#一总体时序)
2. [Stage 1：Skill 加载](#二stage-1skill-加载)
3. [Stage 2：Skill 注入](#三stage-2skill-注入)
4. [Stage 3：Skill 执行](#四stage-3skill-执行)
5. [缓存策略](#五缓存策略)
6. [关键代码路径](#六关键代码路径)

---

## 一、总体时序

一次完整的 Skill 加载→注入→执行链路：

```
时间线
 │
 ├─ [应用启动] SkillLoader.loadAll()
 │     读取 DB 中所有 published 状态的 Skill
 │     建立 Skill → Tools 的内存映射
 │     写入本地缓存
 │
 ├─ [用户提问] AgentController.callAgent()
 │     │
 │     ├─ ① SkillManager.listAgentTools(agentId)
 │     │     查询 Agent 绑定了哪些 Skill
 │     │     展开 Skill 为工具列表（带分组前缀）
 │     │     返回给 LLM
 │     │
 │     ├─ ② LLM 选择工具 → 返回 tool_calls
 │     │
 │     └─ ③ McpToolEngine.callTool(request)
 │            │
 │            ├─ a. 判断工具所属 Skill（从缓存）
 │            ├─ b. 执行 pre_execution 脚本（如有）
 │            ├─ c. 执行 MCP 工具调用
 │            ├─ d. 执行 post_execution 脚本（如有）
 │            └─ e. 异步更新 mcp_skill_stats（use_count++）
 │
 └─ [异步] SkillCurator.curatorRound()（每天凌晨 3 点）
       检查闲置/成功率 → 状态流转
```

---

## 二、Stage 1：Skill 加载

### 2.1 加载时机

| 时机 | 触发方式 | 加载范围 | 说明 |
|------|---------|---------|------|
| 应用启动 | `@PostConstruct` | 全量 published Skill | 初始化缓存 |
| Skill 发布/更新 | 事件监听 `SkillChangedEvent` | 单个 Skill | 增量更新缓存 |
| 定时刷新 | `@Scheduled(fixedRate=60000)` | 全量（diff 检查） | 兜底确保一致性 |
| 手动刷新 | API `POST /v1/skill/reload` | 全量 | 运维手段 |

### 2.2 SkillLoader

```java
package com.ailite.skill.loader;

/**
 * Skill 加载器
 * <p>
 * 应用启动时加载所有已发布的 Skill 到缓存，
 * 建立 Skill → Tools 的内存映射，供运行时快速查询。
 */
@Component
@RequiredArgsConstructor
public class SkillLoader {

    private final McpSkillMapper skillMapper;
    private final McpSkillToolMapper skillToolMapper;
    private final McpMyToolMapper myToolMapper;
    private final SkillCache skillCache;

    @PostConstruct
    public void loadAllOnStartup() {
        log.info("开始加载 Skill 到缓存...");
        List<McpSkill> skills = skillMapper.selectByState("published");
        for (McpSkill skill : skills) {
            loadSkill(skill);
        }
        log.info("Skill 缓存加载完成，共 {} 个", skills.size());
    }

    /**
     * 加载单个 Skill 到缓存
     */
    public SkillEntry loadSkill(McpSkill skill) {
        // 1. 查询 Skill 绑定的工具
        List<SkillToolBind> tools = skillToolMapper
            .selectToolsBySkillId(skill.getId());
        
        // 2. 构建缓存条目
        SkillEntry entry = SkillEntry.builder()
            .skill(skill)
            .tools(tools)
            .scripts(resolveScripts(skill.getId()))
            .build();

        // 3. 写入缓存
        skillCache.put(skill.getId(), entry);
        skillCache.putByName(skill.getName(), entry);
        
        return entry;
    }

    /**
     * 监听 Skill 变更事件，增量更新缓存
     */
    @EventListener
    public void onSkillChanged(SkillChangedEvent event) {
        McpSkill skill = skillMapper.selectById(event.getSkillId());
        if (skill != null && "published".equals(skill.getState())) {
            loadSkill(skill);
        } else {
            skillCache.evict(event.getSkillId());
        }
    }
}
```

### 2.3 缓存结构

```java
package com.ailite.skill.loader;

/**
 * Skill 运行时的全量缓存
 * <p>
 * key: skillId → SkillEntry
 * key: skillName → SkillEntry（byName 加速）
 */
@Component
public class SkillCache {

    /** 主缓存：skillId → SkillEntry */
    private final Map<Long, SkillEntry> cache = new ConcurrentHashMap<>();
    
    /** 名称索引：skillName → SkillEntry */
    private final Map<String, SkillEntry> nameIndex = new ConcurrentHashMap<>();

    /** Agent-Skill 绑定索引：agentId → List<SkillEntry> */
    private final Map<Long, List<SkillEntry>> agentBindings = new ConcurrentHashMap<>();

    public void put(Long skillId, SkillEntry entry) {
        cache.put(skillId, entry);
        nameIndex.put(entry.getSkill().getName(), entry);
    }

    public SkillEntry getById(Long skillId) {
        return cache.get(skillId);
    }

    public SkillEntry getByName(String name) {
        return nameIndex.get(name);
    }

    /**
     * 获取 Agent 绑定的所有 Skill
     */
    public List<SkillEntry> getByAgent(Long agentId) {
        return agentBindings.getOrDefault(agentId, Collections.emptyList());
    }

    /**
     * 重建 Agent-Skill 绑定索引
     */
    public void rebuildAgentIndex(List<McpAgentSkill> bindings) {
        agentBindings.clear();
        for (McpAgentSkill bind : bindings) {
            SkillEntry entry = cache.get(bind.getSkillId());
            if (entry == null) continue;
            agentBindings.computeIfAbsent(bind.getAgentId(), k -> new ArrayList<>())
                .add(entry);
        }
    }

    public void evict(Long skillId) {
        SkillEntry entry = cache.remove(skillId);
        if (entry != null) {
            nameIndex.remove(entry.getSkill().getName());
        }
    }
}

/**
 * 缓存中的 Skill 条目
 */
@Data
@Builder
public class SkillEntry {
    private McpSkill skill;
    private List<SkillToolBind> tools;        // 绑定的工具列表
    private List<ScriptDef> scripts;          // 脚本定义列表
    private long loadedAt;                    // 加载时间戳
}

@Data
@Builder
public class SkillToolBind {
    private Long toolId;
    private String toolName;
    private int sortOrder;
    private boolean isRequired;
    private String usageHint;
    private String inputSchema;    // 工具参数 Schema（用于 LLM）
}

@Data
@Builder
public class ScriptDef {
    private String name;           // 脚本文件名
    private ScriptType type;       // pre_execution / post_execution 等
    private ScriptRuntime runtime; // python / nodejs
    private String description;
}
```

---

## 三、Stage 2：Skill 注入

### 3.1 SkillManager 注入流程

```
AgentController.callAgent(agentId, query)
    │
    ├─ ① SkillManager.listAgentToolsWithSkill(agentId)
    │      │
    │      ├─ 从缓存获取 Agent 绑定的 Skill 列表
    │      ├─ 遍历每个 Skill，展开为工具
    │      ├─ 为工具添加 Skill 前缀
    │      │     └─ "skill__{category}__{tool_name}"
    │      ├─ 为需审批的工具添加标记
    │      │     └─ "need_approval__{tool_name}"
    │      └─ 组装为 OpenAI function calling 格式
    │
    ├─ ② 合并未绑定的独立工具（不在任何 Skill 中的工具）
    │
    ├─ ③ 将工具列表 + SKILL.md 描述传给 Python
    │     AiServiceClient.chatJsonWithHistory(tools, skills_context)
    │
    └─ ④ LLM 根据 context + tools 选择调用
```

### 3.2 SkillManager 增强

```java
package com.ailite.skill;

/**
 * Skill 管理器
 * <p>
 * 运行时核心：将 Agent 绑定的 Skill 展开为 LLM 可理解的工具列表。
 */
@Component
@RequiredArgsConstructor
public class SkillManager {

    private final SkillCache skillCache;
    private final McpAgentSkillMapper agentSkillMapper;
    private final McpToolEngine toolEngine;

    /**
     * 获取 Agent 可用的工具列表（带 Skill 分组信息）
     * 替换原有的 McpToolEngine.listAvailableToolsAsOpenAiFormat()
     */
    public List<FunctionTool> listAgentToolsWithSkill(Long agentId) {
        List<FunctionTool> result = new ArrayList<>();

        // 1. 获取 Agent 绑定的 Skill
        List<SkillEntry> skills = skillCache.getByAgent(agentId);

        for (SkillEntry entry : skills) {
            McpSkill skill = entry.getSkill();

            // 2. 为 Skill 中的每个工具添加前缀
            for (SkillToolBind tool : entry.getTools()) {
                String prefix = "skill__" + skill.getCategory() + "__";
                boolean needApproval = isApprovalRequired(skill);

                FunctionTool ft = FunctionTool.builder()
                    .name(needApproval ? "need_approval__" + tool.getToolName() 
                                       : prefix + tool.getToolName())
                    .description(buildDescription(skill, tool))
                    .parameters(tool.getInputSchema())
                    .build();

                result.add(ft);
            }
        }

        // 3. 追加未绑定到任何 Skill 的独立工具
        List<FunctionTool> standaloneTools = toolEngine.getStandaloneTools(agentId);
        result.addAll(standaloneTools);

        return result;
    }

    /**
     * 构建工具描述（含 Skill 来源提示）
     */
    private String buildDescription(McpSkill skill, SkillToolBind tool) {
        return String.format("[%s] %s。来自 Skill: %s",
            skill.getDisplayName(),
            tool.getUsageHint() != null ? tool.getUsageHint() : "",
            skill.getDisplayName());
    }

    /**
     * 构建 Skill 上下文描述（注入 system prompt 的补充信息）
     */
    public String buildSkillContext(Long agentId) {
        StringBuilder ctx = new StringBuilder();
        List<SkillEntry> skills = skillCache.getByAgent(agentId);

        if (skills.isEmpty()) return "";

        ctx.append("你绑定了以下 Skill，可根据场景选择使用：\n");
        for (SkillEntry entry : skills) {
            McpSkill skill = entry.getSkill();
            ctx.append("- ").append(skill.getDisplayName())
               .append(" (").append(skill.getName()).append(")")
               .append("：").append(skill.getDescription()).append("\n");
            if (skill.getPromptHint() != null) {
                ctx.append("  使用场景：").append(skill.getPromptHint()).append("\n");
            }
        }

        return ctx.toString();
    }
}
```

### 3.3 最终 LLM 看到的格式

```
==== System Prompt 中的 Skill 上下文 ====
你绑定了以下 Skill，可根据场景选择使用：
- 标书评审助手 (bid_evaluator)：自动评估标书的完整性和合规性
  使用场景：当用户上传标书文件要求评审时使用此 Skill
- 文档导出 (doc_exporter)：将文档导出为 Word/PDF 格式

==== Tools（function calling 格式）====
[
  {
    "name": "skill__document__pdf_parser",
    "description": "[标书评审助手] 解析标书 PDF。来自 Skill: 标书评审助手",
    "parameters": { ... }
  },
  {
    "name": "skill__document__docx_generator",  
    "description": "[标书评审助手] 生成评审报告。来自 Skill: 标书评审助手",
    "parameters": { ... }
  },
  {
    "name": "need_approval__export_docx",
    "description": "[文档导出] ⚠️ 将内容导出为 Word（需审批）。来自 Skill: 文档导出",
    "parameters": { ... }
  },
  {
    "name": "kb_search",  ← 独立工具（无 Skill）
    "description": "知识库搜索",
    "parameters": { ... }
  }
]
```

### 3.4 现有的 listAvailableToolsAsOpenAiFormat 整合

`McpToolEngine` 已有的 `listAvailableToolsAsOpenAiFormat(agentId)` 方法负责返回工具的 OpenAI function calling 格式。Skill 注入后，这个方法需要增强：

```java
// McpToolEngine.java 中已有方法增强
public List<FunctionTool> listAvailableToolsAsOpenAiFormat(Long agentId) {
    // 1. 走 SkillManager：优先按 Skill 分组返回
    List<FunctionTool> skillTools = skillManager.listAgentToolsWithSkill(agentId);
    if (!skillTools.isEmpty()) {
        return skillTools;
    }
    // 2. 兜底：无 Skill 时返回原始平铺工具列表（向后兼容）
    return listRawTools(agentId);
}
```

这样现有调用方（AgentController）**完全不需要修改**，只需要 `SkillManager` 的逻辑替换掉原来的平铺逻辑。

---

## 四、Stage 3：Skill 执行

### 4.1 McpToolEngine 增强

原有的 `McpToolEngine.callTool()` 需要增加 Skill 脚本钩子：

```java
package com.ailite.mcp;

/**
 * MCP 工具执行引擎（增强版）
 * <p>
 * 在原有执行流程中插入 Skill 脚本生命周期：
 * 工具调用前 → pre_execution 脚本 → MCP 调用 → post_execution 脚本 → 日志
 */
@Component
@RequiredArgsConstructor
public class McpToolEngine {

    private final SkillCache skillCache;
    private final SkillScriptRunner scriptRunner;
    private final McpCallLogMapper callLogMapper;

    // 原有的方法签名不变
    public McpCallRecord callTool(ToolCallRequest request) {
        long startTime = System.currentTimeMillis();

        // 0. 解析工具名，判断所属 Skill
        SkillEntry skill = resolveSkill(request.getToolName());

        // 1. 权限校验（原有逻辑）
        checkPermission(request);

        // 2. 限流校验（原有逻辑）
        checkRateLimit(request);

        // ===== Skill 脚本钩子：pre_execution =====
        if (skill != null) {
            scriptRunner.execute(ScriptPhase.PRE_EXECUTION, skill, request, null);
        }

        // 3. 参数校验（原有逻辑）
        validateParams(request);

        // 4. 执行 MCP 工具调用（原有逻辑）
        Object result = doCallTool(request);

        // ===== Skill 脚本钩子：post_execution =====
        if (skill != null) {
            scriptRunner.execute(ScriptPhase.POST_EXECUTION, skill, request, result);
        }

        // 5. 记录调用日志（原有逻辑）
        McpCallRecord record = logCall(request, result, startTime);

        // 6. 异步更新 Skill 统计
        if (skill != null) {
            updateSkillStatsAsync(skill.getSkill().getId(), startTime);
        }

        return record;
    }

    /**
     * 根据工具名称解析所属 Skill
     */
    private SkillEntry resolveSkill(String toolName) {
        // 优先匹配 need_approval__ 或 skill__ 前缀
        if (toolName.startsWith("need_approval__")) {
            toolName = toolName.substring("need_approval__".length());
        } else if (toolName.startsWith("skill__")) {
            // skill__category__toolname → 取最后一段在 Skill 中查找
            String[] parts = toolName.split("__");
            toolName = parts[parts.length - 1];
        }
        
        // 精确匹配
        for (SkillEntry entry : skillCache.getAll()) {
            for (SkillToolBind tool : entry.getTools()) {
                if (tool.getToolName().equals(toolName)) {
                    return entry;
                }
            }
        }
        return null;
    }

    /**
     * 获取未绑定到任何 Skill 的独立工具（向后兼容）
     */
    public List<FunctionTool> getStandaloneTools(Long agentId) {
        // 查询所有工具，排除已被 Skill 绑定的
        List<McpMyTool> allTools = myToolMapper.selectEnabledTools(agentId);
        Set<Long> boundToolIds = skillCache.getAllBoundToolIds();
        
        return allTools.stream()
            .filter(t -> !boundToolIds.contains(t.getId()))
            .map(this::toFunctionTool)
            .toList();
    }
}
```

### 4.2 SkillScriptRunner — ProcessBuilder 实现

```java
package com.ailite.skill.script;

/**
 * Skill 脚本执行器
 * <p>
 * 采用 ProcessBuilder 直接起子进程执行 Python/Node.js 脚本。
 * 不引入容器沙箱，不隔离文件系统/网络——脚本与 API 服务同权限运行。
 * 安全靠审批流程 + 全量审计日志覆盖。
 *
 * 设计决策：
 * - 选 ProcessBuilder 而非 Docker：全内网私有化场景，Skill 由管理员导入，
 *   供应链风险可控。省去 Docker 依赖，降低私有化部署门槛。
 * - 选 stdin 而非命令行传参：避免参数中含特殊字符导致注入/转义问题。
 * - 固定超时 30s：防止脚本 hang 住拖垮工具调用线程。
 */
@Component
@RequiredArgsConstructor
public class SkillScriptRunner {

    private static final long SCRIPT_TIMEOUT_SECONDS = 30;

    private final SkillCache skillCache;

    /**
     * 执行 Skill 在指定阶段绑定的所有脚本
     */
    public void execute(ScriptPhase phase, SkillEntry skill,
                        ToolCallRequest request, Object toolResult) {
        List<ScriptDef> scripts = skill.getScriptsByPhase(phase);
        if (scripts.isEmpty()) return;

        for (ScriptDef script : scripts) {
            executeSingle(script, skill, request, toolResult);
        }
    }

    private void executeSingle(ScriptDef script, SkillEntry skill,
                               ToolCallRequest request, Object toolResult) {
        Path scriptFile = skill.resolveScriptPath(script.getName());
        if (!Files.exists(scriptFile)) {
            log.warn("Skill 脚本不存在，跳过: {}", scriptFile);
            return;
        }

        // 1. 确定运行时
        String runtime = switch (script.getRuntime()) {
            case PYTHON -> "python3";
            case NODE -> "node";
            default -> throw new ScriptRuntimeException("不支持的运行时: " + script.getRuntime());
        };

        // 2. 构建入参 JSON（通过 stdin 传入）
        ScriptInput input = ScriptInput.builder()
            .skillId(skill.getSkill().getId())
            .skillName(skill.getSkill().getName())
            .phase(phase.name())
            .toolName(request.getToolName())
            .params(request.getParams())
            .toolResult(toolResult)
            .workDir(skill.getWorkDir().toString())
            .build();
        String inputJson = JsonUtils.toJson(input);

        // 3. 启动子进程
        ProcessBuilder pb = new ProcessBuilder(runtime, scriptFile.toString());
        pb.directory(skill.getWorkDir().toFile());
        pb.redirectErrorStream(true);

        // 注入环境变量（脚本可读取）
        pb.environment().put("SKILL_ID", skill.getSkill().getId().toString());
        pb.environment().put("SKILL_NAME", skill.getSkill().getName());
        pb.environment().put("TOOL_NAME", request.getToolName());
        pb.environment().put("WORK_DIR", skill.getWorkDir().toString());

        try {
            Process process = pb.start();

            // 将入参写入 stdin 后关闭
            try (OutputStream os = process.getOutputStream()) {
                os.write(inputJson.getBytes(StandardCharsets.UTF_8));
                os.flush();
            }

            // 读取 stdout（脚本的输出日志）
            String output;
            try (InputStream is = process.getInputStream()) {
                output = new String(is.readAllBytes(), StandardCharsets.UTF_8);
            }

            // 等待完成（强制超时）
            boolean finished = process.waitFor(SCRIPT_TIMEOUT_SECONDS, TimeUnit.SECONDS);
            if (!finished) {
                process.destroyForcibly();
                throw new ScriptTimeoutException("脚本超时: " + scriptFile);
            }

            if (process.exitValue() != 0) {
                throw new ScriptExecutionException(
                    "脚本异常退出, exitCode=" + process.exitValue() + ", output=" + output);
            }

            log.info("Skill 脚本执行成功: {}, output={}", scriptFile, output);

        } catch (IOException e) {
            throw new ScriptExecutionException("脚本执行失败: " + scriptFile, e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ScriptExecutionException("脚本执行被中断: " + scriptFile, e);
        }
    }
}
```

#### 入参格式（stdin JSON）

```json
{
  "skill_id": 42,
  "skill_name": "bid_evaluator",
  "phase": "PRE_EXECUTION",
  "tool_name": "pdf_parser",
  "params": {
    "file_path": "/tmp/upload/bid.pdf",
    "max_pages": 50
  },
  "tool_result": null,
  "work_dir": "/data/skills/42"
}
```

`tool_result` 在 `PRE_EXECUTION` 阶段为 null，`POST_EXECUTION` 阶段为 MCP 工具调用的返回值。

#### 脚本编写示例

```python
#!/usr/bin/env python3
"""pre_check.py — 工具调用前校验参数"""
import sys, json

# 从 stdin 读取入参
input_data = json.loads(sys.stdin.buffer.read())
tool_name = input_data["tool_name"]
params = input_data["params"]
work_dir = input_data["work_dir"]

# 输出到 stdout 的日志会被 SkillScriptRunner 记录
print(f"pre_execution: 校验 {tool_name} 参数...")

# 校验逻辑
if tool_name == "pdf_parser":
    file_path = params.get("file_path")
    if not file_path or not os.path.isfile(file_path):
        print(f"错误: 文件不存在 {file_path}")
        sys.exit(1)

# 脚本退出码 0 表示通过，非 0 终止工具调用
```

#### 脚本开发注意事项

| 注意点 | 说明 |
|--------|------|
| **不要 print 非日志内容** | stdout 全部被 Player 作为日志收集，无法返回值给 Java |
| **脚本无返回值** | `PRE_EXECUTION` 脚本通过退出码控制流程（0=继续，非0=中断） |
| **post_execution 脚本失败不阻断流程** | 工具已执行完毕，脚本失败只记录日志 |
| **依赖管理** | Skill 包的 `requirements.txt` 在安装时由部署脚本 `pip install` |
| **不要写死路径** | 用 `WORK_DIR` 环境变量或 `work_dir` 入参定位资源 |
| **运行目录** | 当前目录 = `{data/skills/{skill_id}/}`，可读取同目录下的资源文件 |

#### 安全性说明

```
Skill 脚本以 API 服务同进程用户身份运行，具备同等文件系统/网络权限。

防护手段：
  1. 脚本来源受控 — Skill 由管理员从市场导入，非用户自由上传
  2. 审批流程覆盖 — 高风险 Skill 需审批后才能 published
  3. 全量审计 — 每次脚本执行记录  skill_id / phase / exit_code / output / 耗时
  4. 超时熔断 — 30s 硬超时，防止脚本 hang 住
  
不采用的方案（及其原因）：
  - Docker 沙箱：全内网场景下攻击面小，Docker 运维成本 > 安全收益
  - gVisor / Firecracker：重量级，不适合 16GB 低配服务器
  - 受限系统用户：Windows 不兼容，Linux cgroup 配置复杂
```

### 4.3 完整执行序列（含脚本）

```
用户提问 → Agent 选择 "pdf_parser"
    │
    ▼
McpToolEngine.callTool({ toolName: "skill__document__pdf_parser", params: {...} })
    │
    ├─ ① resolveSkill("skill__document__pdf_parser")
    │     └─ 匹配到 Skill: bid_evaluator
    │
    ├─ ② checkPermission → ✅ 有权限
    ├─ ③ checkRateLimit → ✅ 未超限
    │
    ├─ ④ pre_execution 脚本
    │     └─ SkillScriptRunner.execute(PRE_EXECUTION, skill, request, null)
    │         ├─ ProcessBuilder("python3", "pre_check.py")
    │         ├─ stdin 写入入参 JSON
    │         ├─ 脚本检查 file_path 是否存在 → exit 0
    │         └─ exit 非 0 → 抛出异常，终止工具调用
    │
    ├─ ⑤ validateParams → ✅ 参数完整
    │
    ├─ ⑥ 执行 MCP 调用
    │     └─ MCP 客户端 → Python MCP Host → pdf_parser 插件
    │
    ├─ ⑦ post_execution 脚本
    │     └─ SkillScriptRunner.execute(POST_EXECUTION, skill, request, result)
    │         ├─ ProcessBuilder("python3", "post_process.py")
    │         ├─ stdin 写入入参 JSON（含 tool_result）
    │         └─ 清理临时文件，失败只记日志不阻断
    │
    ├─ ⑧ logCall → 写入 mcp_call_log
    │
    └─ ⑨ updateSkillStatsAsync → 异步更新 mcp_skill_stats（use_count++）
    │
    ▼
返回结果给 LLM → LLM 继续下一轮或生成最终回答
```

---

## 五、缓存策略

### 5.1 缓存层次

```
                   ┌────────────────┐
                   │  Agent 请求     │
                   └───────┬────────┘
                           │
                   ┌───────▼────────┐
                   │  L1: 本地内存   │ ← SkillCache（ConcurrentHashMap）
                   │  读写：纳秒级   │
                   │  容量：全量     │
                   └───────┬────────┘
                           │ 未命中（理论上不应发生）
                   ┌───────▼────────┐
                   │  L2: 数据库     │ ← mcp_skill 表
                   │  读写：毫秒级   │
                   └────────────────┘
```

没有 Redis 层——Skill 数据量极低（几百个顶天），全量放本地内存即可。

### 5.2 缓存失效

| 事件 | 动作 |
|------|------|
| Skill 发布（draft → published） | 加载到缓存 |
| Skill 编辑保存 | 更新缓存条目 |
| Skill 归档（published → archived） | 从缓存移除 |
| Skill 绑定 Agent | 重建 Agent 索引 |
| 应用启动 | 全量加载 |
| 手动 reload | 全量重新加载 |

---

## 六、关键代码路径

### 6.1 交互链路总图

```
┌─────────────────┐     ┌──────────────────────┐     ┌───────────────────┐
│   AgentController │     │     Skill 层          │     │    MCP 引擎        │
│                   │     │                      │     │                    │
│  callAgent() ─────┼────▶│  SkillManager        │     │  McpToolEngine     │
│                   │     │  .listAgentTools()   │     │  .callTool()       │
│                   │     │          │           │     │       │            │
│                   │     │          ▼           │     │       ▼            │
│                   │     │  SkillCache          │     │  resolveSkill()    │
│                   │     │  .getByAgent()       │     │       │            │
│                   │     │          │           │     │       ▼            │
│                   │     │          ▼           │     │  SkillScriptRunner │
│                   │     │  展开为工具列表       │     │  .execute()        │
│                   │     │          │           │     │       │            │
│                   │     │          ▼           │     │       ▼            │
│                   │     │  AiServiceClient     │     │  MCP Client Call   │
│                   │     │  (传给LLM)           │     │       │            │
│                   │     │                      │     │       ▼            │
│                   │     │                      │     │  updateSkillStats  │
│                   │     │                      │     │                    │
└─────────────────┘     └──────────────────────┘     └───────────────────┘
```

### 6.2 核心类职责

| 类 | 职责 | 数据流向 |
|---|------|---------|
| `SkillLoader` | 启动时全量加载、事件驱动增量更新 | DB → SkillCache |
| `SkillCache` | 运行时缓存，按 skillId/agentId/name 索引 | 内存 |
| `SkillManager` | 将 Skill 展开为 LLM 工具列表、构建 Skill 上下文 | SkillCache → Agent |
| `SkillScriptRunner` | ProcessBuilder 执行 Skill 自带脚本 | 文件系统 → 子进程 |
| `McpToolEngine` | 工具执行，插入 Skill 脚本钩子 | Agent → MCP |
| `SkillCurator` | 后台维护，状态流转 | DB → 状态变更 |

### 6.3 新增/修改文件清单

| 文件 | 操作 | 说明 |
|------|------|------|
| `skill/loader/SkillLoader.java` | 新增 | 启动加载 + 事件监听 |
| `skill/loader/SkillCache.java` | 新增 | 运行时缓存 |
| `skill/loader/SkillEntry.java` | 新增 | 缓存条目模型 |
| `skill/SkillManager.java` | **修改** | 增强 `listAgentToolsWithSkill()` |
| `mcp/McpToolEngine.java` | **修改** | 增加 `resolveSkill()` 和脚本钩子 |
| `skill/script/SkillScriptRunner.java` | 新增 | ProcessBuilder 脚本执行器 |
| `skill/script/ScriptPhase.java` | 新增 | PRE_EXECUTION / POST_EXECUTION 枚举 |

共 **4 个新增 + 2 个修改**。

---

> 本文档定义的加载/执行流程与 `02` 的现有设计完全兼容，不改变原有 API 接口。  
> `McpToolEngine.listAvailableToolsAsOpenAiFormat()` 的增强是向后兼容的——无 Skill 时行为不变。
