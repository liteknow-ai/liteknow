package com.ailite.harness.agentscope;

import com.ailite.harness.skill.LiteKnowSkillRepository;
import com.ailite.harness.skill.SkillManager;
import com.ailite.harness.tools.*;
import com.ailite.harness.orchestration.SubAgentExecutor;
import io.agentscope.core.tool.AgentTool;
import com.ailite.harness.prompt.PromptRenderService;
import com.ailite.service.AiEmployeeService;
import com.ailite.service.SkillStorageService;
import io.agentscope.core.model.GenerateOptions;
import io.agentscope.core.model.Model;
import io.agentscope.harness.agent.HarnessAgent;
import io.agentscope.harness.agent.filesystem.spec.LocalFilesystemSpec;
import io.agentscope.harness.agent.memory.MemoryConfig;
import io.agentscope.harness.agent.memory.compaction.CompactionConfig;
import io.agentscope.core.tool.Toolkit;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

import org.springframework.core.io.ClassPathResource;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * LiteKnow Agent 工厂 — 将 DB 配置（AiEmployee + AiModelConfig）转换为 HarnessAgent。
 * <p>
 * 缓存 HarnessAgent 实例，key = agentId + ":" + modelConfigId。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AgentFactory {

    private final AiEmployeeService aiEmployeeService;
    private final ModelFactory modelFactory;
    private final PromptRenderService promptRenderService;
    private final McpToolProvider mcpToolProvider;
    private final AgentScopeConfig agentScopeConfig;
    private final MySQLAgentStateStore agentStateStore;
    private final SkillManager skillManager;
    private final SkillStorageService skillStorageService;

    // Agent Core 级别工具（所有 Agent 内置，不走 MCP 通道）
    private final KnowledgeRetrieveTool knowledgeRetrieveTool;
    private final OutboundSendTool outboundSendTool;
    private final ContextGetTool contextGetTool;
    private final PlanCreateTool planCreateTool;
    private final PlanUpdateTool planUpdateTool;
    private final ScheduleListTool scheduleListTool;
    private final ScheduleStopTool scheduleStopTool;

    /** LiteKnow Agent Spawn 工具（@Lazy 避免与 SubAgentExecutor 循环依赖） */
    @Lazy
    @Autowired
    private SubAgentExecutor subAgentExecutor;

    /** agentId:userId:modelConfigId → HarnessAgent 缓存（每用户独立） */
    private final Map<String, HarnessAgent> agentCache = new ConcurrentHashMap<>();

    /**
     * 获取或创建 HarnessAgent。
     * <p>
     * 按 (agentId, userId, modelConfigId) 三元组缓存，确保每用户有独立 workspace。
     * 在 computeIfAbsent 之外额外调用 initWorkspaceIfNeeded()，确保即使 Agent 已缓存
     * 但工作区文件尚未初始化（如升级前已创建的缓存）时也能补齐文件。
     */
    public HarnessAgent getOrCreateAgent(Long agentId, Long userId, String modelConfigId) {
        String cacheKey = agentId + ":" + (userId != null ? userId : "0") + ":"
                + (modelConfigId != null ? modelConfigId : "default");

        // 确保工作区文件已初始化（幂等：文件已存在则跳过）
        // 放在 computeIfAbsent 之外，确保即使 agent 已缓存也执行
        initWorkspaceIfNeeded(agentId, userId);

        return agentCache.computeIfAbsent(cacheKey, k -> createAgent(agentId, userId, modelConfigId));
    }

    /**
     * 确保工作区文件已初始化。幂等 — 文件已存在则跳过。
     * <p>
     * 使用 resolveUserWorkspace 以匹配 AgentScope IsolationScope.USER 命名空间下的实际路径。
     * 与 createAgent() 中的 workspace 参数（resolveWorkspace，给 HarnessAgent 自行加命名空间）
     * 不同，initWorkspaceIfNeeded 操作的是命名空间内的真实文件目录。
     */
    private void initWorkspaceIfNeeded(Long agentId, Long userId) {
        Path workspacePath = agentScopeConfig.resolveUserWorkspace(userId, agentId);
        if (Files.isRegularFile(workspacePath.resolve("PROFILE.md")) ||
            Files.isRegularFile(workspacePath.resolve(".workspace-initialized"))) {
            return;
        }

        var aiEmployee = aiEmployeeService.getById(agentId);
        String agentName = aiEmployee != null ? aiEmployee.getName() : "agent-" + agentId;
        String agentDescription = aiEmployee != null ? aiEmployee.getDescription() : "";
        initWorkspace(workspacePath, agentName, agentDescription, aiEmployee);
    }

    /**
     * 获取指定 Agent 的可用工具名称列表（包括框架自动注册的内置工具 + LiteKnow MCP 工具）。
     */
    public List<String> getToolNames(Long agentId) {
        return mcpToolProvider.loadAllAvailableTools(agentId).stream()
                .map(AgentTool::getName)
                .toList();
    }

    /**
     * 清除指定 Agent 的缓存（当配置变更时调用）。
     */
    public void invalidateAgent(Long agentId) {
        agentCache.keySet().removeIf(k -> k.startsWith(agentId + ":"));
    }

    /**
     * 确保指定 (userId, agentId) 的工作区文件已初始化。
     * <p>
     * 幂等操作：文件已存在则直接返回。供 WorkspaceController 在查询工作区前调用，
     * 避免用户尚未发消息时工作区为空。
     */
    public void ensureWorkspaceInitialized(Long userId, Long agentId) {
        initWorkspaceIfNeeded(agentId, userId);
    }

    private HarnessAgent createAgent(Long agentId, Long userId, String modelConfigId) {
        // ① 查询 DB Agent 信息（名称、描述、角色提示词模板等）
        var aiEmployee = aiEmployeeService.getById(agentId);
        String agentName = aiEmployee != null ? aiEmployee.getName() : "agent-" + agentId;
        String agentDescription = aiEmployee != null ? aiEmployee.getDescription() : "";

        // ② 渲染角色系统提示词（从 DB prompt 模板），后续 per-call 由 Middleware 追加记忆/工具/语言
        String sysPrompt = renderSysPrompt(aiEmployee, agentId);

        // ③ 解析模型配置 — modelConfigId 为 null 时使用 AiEmployee 默认配置
        if (modelConfigId == null && aiEmployee != null && aiEmployee.getModelConfigId() != null) {
            modelConfigId = String.valueOf(aiEmployee.getModelConfigId());
        }
        Model model = modelFactory.resolveModel(modelConfigId);

        // ④ 创建 Middleware
        //    PromptInjectMiddleware: DB prompt 模板 + 语言检测
        //    ToolPromptMiddleware: Ollama 等不支持原生 function call 的模型使用文本式工具调用降级
        PromptInjectMiddleware promptInjectMw = new PromptInjectMiddleware(promptRenderService);

        // ⑤ 创建按 (userId, agentId) 隔离的工作区目录
        Path workspacePath = agentScopeConfig.resolveWorkspace(userId, agentId);

        // ⑥ 构建 Toolkit
        //    内置工具（ToolBase 子类）由 AgentScope 框架自动注册
        //    MCP 工具由 LiteKnowMcpToolProvider 从 DB 加载
        //    LiteKnowAgentSpawnTool 由 LLM 动态召唤子 Agent
        Toolkit toolkit = new Toolkit();
        for (var tool : mcpToolProvider.loadAllAvailableTools(agentId)) {
            toolkit.registerAgentTool(tool);
        }
        // Agent Core 级别工具（所有 Agent 内置，@Tool 注解方式注册）
        toolkit.registerTool(knowledgeRetrieveTool);
        toolkit.registerTool(contextGetTool);
        toolkit.registerTool(planCreateTool);
        toolkit.registerTool(planUpdateTool);
        toolkit.registerTool(scheduleListTool);
        toolkit.registerTool(scheduleStopTool);
        toolkit.registerTool(outboundSendTool);
        toolkit.registerAgentTool(new LiteKnowAgentSpawnTool(subAgentExecutor));

        // ⑧ 构建 HarnessAgent（角色提示词直接注入 sysPrompt，避免每次请求透传）
        HarnessAgent agent = HarnessAgent.builder()
                .name(agentName)
                .agentId(String.valueOf(agentId))
                .description(agentDescription)
                .sysPrompt(sysPrompt)
                .model(model)
                .toolkit(toolkit)
                .middleware(promptInjectMw)
                .workspace(workspacePath)
                .filesystem(new LocalFilesystemSpec().project(workspacePath))
                // AgentScope 原生记忆系统（File-based：每日流水 memory/*.md + 全局 MEMORY.md）
                // 开启后自动提取对话摘要、写入每日流水、定期归并 MEMORY.md
                // Agent 端可使用 memory_search / memory_get / session_search 工具查记忆
                .memory(MemoryConfig.defaults())
                .compaction(CompactionConfig.builder()
                        .triggerMessages(30).keepMessages(10).build())
                // 文件系统工具（read_file/write_file/edit_file/list_files/grep_files/glob_files）+  Shell 工具（execute）由框架自动注册
                // PROFILE.md（身份画像）和 SOUL.md（核心准则）作为附加上下文注入 system prompt
                .additionalContextFile("PROFILE.md")
                .additionalContextFile("SOUL.md")
                .stateStore(agentStateStore)
                .maxIters(10)
                .generateOptions(GenerateOptions.builder().build())
                // LiteKnow DB 技能仓库：由 HarnessSkillMiddleware 自动注入 skill 描述到 system prompt
                .skillRepository(new LiteKnowSkillRepository(skillManager, skillStorageService, agentId))
                .build();

        log.info("HarnessAgent 创建完成: agentId={}, model={}, memory=AgentScope原生(flush+consolidation+compaction), workspace={}",
                agentId, modelConfigId, workspacePath);
        return agent;
    }

    /**
     * 创建临时 Adhoc Agent（不缓存，调用方需在完成后调用 close()）。
     * <p>
     * 用于 SubAgentExecutor.executeAdhoc() — 无 DB 员工记录的场景，
     * 直接用角色描述作为 sysPrompt 创建临时 HarnessAgent。
     */
    public HarnessAgent createAdhocAgent(String role, Long userId, List<String> allowedTools) {
        Model model = modelFactory.createFallbackModel();
        Path workspacePath = agentScopeConfig.resolveWorkspace(userId, 0L);

        PromptInjectMiddleware promptInjectMw = new PromptInjectMiddleware(promptRenderService);

        Toolkit toolkit = new Toolkit();
        // Adhoc Agent 无固定 agentId，无法查询 MCP 工具绑定，不加载
        // Agent Core 级别工具（所有 Agent 内置，@Tool 注解方式注册）
        toolkit.registerTool(knowledgeRetrieveTool);
        toolkit.registerTool(contextGetTool);
        toolkit.registerTool(planCreateTool);
        toolkit.registerTool(planUpdateTool);
        toolkit.registerTool(scheduleListTool);
        toolkit.registerTool(scheduleStopTool);
        toolkit.registerTool(outboundSendTool);

        HarnessAgent agent = HarnessAgent.builder()
                .name(role != null ? role : "adhoc")
                .agentId("adhoc")
                .description("临时子Agent: " + (role != null ? role : ""))
                .sysPrompt(role != null ? role : "你是一个有帮助的助手。")
                .model(model)
                .toolkit(toolkit)
                .middleware(promptInjectMw)
                .workspace(workspacePath)
                .filesystem(new LocalFilesystemSpec().project(workspacePath))
                .memory(MemoryConfig.defaults())
                .compaction(CompactionConfig.builder()
                        .triggerMessages(15).keepMessages(5).build())
                .disableSubagents()
                .stateStore(agentStateStore)
                .maxIters(10)
                .generateOptions(GenerateOptions.builder().build())
                .build();

        log.info("Adhoc Agent 创建完成: role={}, userId={}", role, userId);
        return agent;
    }

    /**
     * 首次使用 Agent 时初始化工作区模板文件。
     * <p>
     * 从 classpath:workspace-templates/ 复制 PROFILE.md、AGENTS.md，
     * 并根据 AiEmployee 配置生成 SOUL.md。仅在所有核心文件缺失时执行，每个
     * (userId, agentId) 组合只执行一次。
     * <p>
     * MEMORY.md 由 AgentScope 原生记忆系统自动管理（MemoryFlushManager →
     * memory/YYYY-MM-DD.md → MemoryConsolidator → MEMORY.md），无需模板初始化。
     */
    private void initWorkspace(Path workspacePath, String agentName, String agentDescription,
                                com.ailite.model.entity.AiEmployee aiEmployee) {
        // 检查是否已初始化（核心文件已存在则跳过）
        if (Files.isRegularFile(workspacePath.resolve("PROFILE.md")) ||
            Files.isRegularFile(workspacePath.resolve(".workspace-initialized"))) {
            return;
        }

        try {
            Files.createDirectories(workspacePath.resolve("memory"));

            String[] templates = {"PROFILE.md", "AGENTS.md"};
            for (String name : templates) {
                ClassPathResource res = new ClassPathResource("workspace-templates/" + name);
                if (res.exists()) {
                    try (InputStream is = res.getInputStream()) {
                        Files.copy(is, workspacePath.resolve(name), StandardCopyOption.REPLACE_EXISTING);
                        log.debug("工作区模板已写入: {}", name);
                    }
                }
            }

            // 生成 SOUL.md：在模板前加上 Agent 身份信息
            ClassPathResource soulTemplate = new ClassPathResource("workspace-templates/SOUL.md");
            String soulContent;
            if (soulTemplate.exists()) {
                soulContent = new String(soulTemplate.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            } else {
                soulContent = "";
            }
            String name = aiEmployee != null && aiEmployee.getName() != null ? aiEmployee.getName() : agentName;
            String role = aiEmployee != null && aiEmployee.getRole() != null ? aiEmployee.getRole() : "";
            String desc = aiEmployee != null && aiEmployee.getDescription() != null ? aiEmployee.getDescription() : agentDescription;
            String soulHeader = String.format("""
                    # %s

                    **角色：** %s

                    **描述：** %s

                    ---

                    """, name, role, desc);
            Files.writeString(workspacePath.resolve("SOUL.md"), soulHeader + soulContent, StandardCharsets.UTF_8);

            // 写入初始化标记
            Files.writeString(workspacePath.resolve(".workspace-initialized"),
                    "initialized=" + Instant.now() + "\n", StandardCharsets.UTF_8);

            log.info("工作区初始化完成: workspace={}, agent={}", workspacePath, agentName);
        } catch (IOException e) {
            log.warn("工作区初始化失败（跳过）: workspace={}", workspacePath, e);
        }
    }

    /**
     * 渲染角色系统提示词（DB prompt 模板 + 静态变量）。
     * 不含 per-call 变量（user_query），这些由 Middleware 在每轮注入。
     */
    private String renderSysPrompt(com.ailite.model.entity.AiEmployee aiEmployee, Long agentId) {
        if (aiEmployee == null) {
            return "你是一个有帮助的助手。";
        }

        String code = aiEmployee.getPromptTemplateCode();
        if (code == null || code.isBlank()) {
            // 无模板时使用角色名作为兜底
            return aiEmployee.getRole() != null ? aiEmployee.getRole() : "你是一个有帮助的助手。";
        }

        try {
            Map<String, String> vars = new HashMap<>();
            vars.put("agent_role", aiEmployee.getRole() != null ? aiEmployee.getRole() : "助手");
            vars.put("user_query", "");  // 静态渲染时留空，实际值由用户消息承载
            String rendered = promptRenderService.render(code, agentId, vars);
            if (rendered != null && !rendered.isBlank()) {
                log.debug("角色 sysPrompt 渲染完成: agentId={}, code={}, len={}", agentId, code, rendered.length());
                return rendered;
            }
        } catch (Exception e) {
            log.warn("角色 sysPrompt 模板渲染失败, 使用兜底: agentId={}, code={}", agentId, code, e);
        }

        return aiEmployee.getRole() != null ? aiEmployee.getRole() : "你是一个有帮助的助手。";
    }

}
