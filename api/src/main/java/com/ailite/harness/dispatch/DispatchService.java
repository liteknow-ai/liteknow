package com.ailite.harness.dispatch;

import com.ailite.harness.agentscope.HarnessAgentService;
import com.ailite.harness.dispatch.DispatchContextCache.DispatchContext;
import com.ailite.harness.dispatch.DispatchContextCache.DispatchState;
import com.ailite.harness.intent.IntentClassifier;
import com.ailite.harness.intent.IntentResult;
import com.ailite.harness.orchestration.TemplateExecutor;
import com.ailite.model.entity.DispatchRule;
import com.ailite.harness.prompt.PromptRenderService;
import com.ailite.model.entity.AiEmployee;
import com.ailite.model.entity.AiTeam;
import com.ailite.service.AiEmployeeService;
import com.ailite.service.AiTeamService;
import com.ailite.service.AgentSessionService;
import com.ailite.service.AgentSessionMessageService;
import com.ailite.service.DispatchRuleService;
import io.agentscope.core.event.AgentEvent;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Flux;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * 智能路由调度核心服务。
 * <p>
 * 负责意图识别 → 规则匹配 → handoff 告知 → 执行调度 → 统一 SSE 流。
 * 多轮对话遵循"上岗不退"原则。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class DispatchService {

    private final DispatchRuleService dispatchRuleService;
    private final DispatchContextCache contextCache;
    private final IntentClassifier intentClassifier;
    private final PromptRenderService promptRenderService;
    private final HarnessAgentService harnessAgentService;
    private final TemplateExecutor templateExecutor;
    private final AiEmployeeService aiEmployeeService;
    private final AiTeamService aiTeamService;
    private final AgentSessionService agentSessionService;
    private final AgentSessionMessageService agentSessionMessageService;

    /**
     * 默认 Agent 标识码
     */
    private static final String DEFAULT_AGENT_CODE = "DEFAULT";

    /**
     * Dispatch 模式会话使用的统一 agentId（不与特定专家绑定）。
     */
    private static final Long DISPATCH_SESSION_AGENT_ID = -1L;

    /**
     * 智能路由聊天入口 — 统一 SSE 流。
     */
    public Flux<ServerSentEvent<String>> chat(DispatchRequest request, Long userId) {
        String sessionId = resolveSessionId(request.sessionId());
        String input = request.input();

        // 记录会话到任务列表（不影响主流程）
        agentSessionService.recordSession(String.valueOf(userId), DISPATCH_SESSION_AGENT_ID, sessionId, input);

        // 持久化用户输入消息（不影响主流程）
        agentSessionMessageService.saveUserMessage(sessionId, input);

        // Step 1: 前置检查 — forceAgentId / forceTeamId 跳过路由
        if (request.forceAgentId() != null) {
            return routeToAgent(request.forceAgentId(), input, sessionId, request.modelConfigId(), userId);
        }
        if (request.forceTeamId() != null) {
            return routeToTeam(request.forceTeamId(), input, sessionId, userId);
        }

        // Step 2: 检查 @提及 ID
        if (hasMentions(request)) {
            return handleMentions(request, input, sessionId, userId);
        }

        // Step 3: 检查会话上下文 — 已有活跃专家则继续
        DispatchContext ctx = contextCache.get(sessionId);
        if (ctx != null && ctx.getState() == DispatchState.ACTIVE && !ctx.isPinned()) {
            return executeExistingRoute(ctx, input, sessionId, request.modelConfigId(), userId);
        }

        // Step 4: 意图识别
        IntentResult intentResult = intentClassifier.classify(input, sessionId, request.modelConfigId());
        log.info("意图识别结果: domain={}, scenario={}, confidence={}, source={}",
                intentResult.getDomain(), intentResult.getScenario(),
                String.format("%.2f", intentResult.getConfidence()), intentResult.getSource());

        // Step 4.5: 问候场景直接回复，无需路由到任何 Agent
        if ("greeting".equals(intentResult.getScenario())) {
            updateContext(sessionId, DispatchDecision.defaultDecision());
            return Flux.just(
                    ssEvent("message", "{\"role\":\"assistant\",\"content\":"
                            + JSON.toJSONString("你好！我是轻知，你的智能工作伙伴。有什么可以帮助你的吗？") + "}"),
                    ssEvent("done", "{}")
            );
        }

        // Step 5: 路由决策
        DispatchDecision decision = makeDecision(intentResult);

        // Step 6: 生成 Handoff 消息
        String handoffContent = null;
        if (decision.isRouted()) {
            handoffContent = generateHandoff(decision, intentResult);
        }

        // Step 7: 更新路由上下文
        updateContext(sessionId, decision);

        // Step 8: 执行路由
        return executeDecision(decision, handoffContent, input, sessionId, request.modelConfigId(), userId);
    }

    /**
     * 重新路由（用户手动"换一个"）。
     */
    public Flux<ServerSentEvent<String>> reroute(String sessionId, String targetType, Long targetId, Long userId) {
        contextCache.remove(sessionId);

        return switch (targetType) {
            case "agent" -> {
                AiEmployee agent = aiEmployeeService.getById(targetId);
                if (agent == null) {
                    yield Flux.just(errorEvent("专家不存在", 3007));
                }
                String handoff = "已为你切换到专家「" + agent.getName() + "」";
                DispatchDecision decision = DispatchDecision.agentDecision(
                        targetId, agent.getName(), agent.getDescription(), 1.0);
                updateContext(sessionId, decision);
                yield Flux.just(
                        ssEvent("dispatch_meta", toJson(decision)),
                        ssEvent("handoff_message", handoffEvent("system", handoff, "agent", agent.getName())),
                        ssEvent("done", "{}")
                );
            }
            case "team" -> {
                AiTeam team = aiTeamService.getById(targetId);
                if (team == null) {
                    yield Flux.just(errorEvent("团队不存在", 3007));
                }
                String handoff = "已为你切换到「" + team.getName() + "」专家团";
                DispatchDecision decision = DispatchDecision.teamDecision(
                        targetId, team.getName(), team.getDescription(), 1.0, null, team.getExecutionMode());
                updateContext(sessionId, decision);
                yield Flux.just(
                        ssEvent("dispatch_meta", toJson(decision)),
                        ssEvent("handoff_message", handoffEvent("system", handoff, "team", team.getName())),
                        ssEvent("done", "{}")
                );
            }
            default -> Flux.just(errorEvent("无效的目标类型", 3007));
        };
    }

    /**
     * 获取可路由的专家和团队列表。
     */
    public RoutableResult getRoutableResources(String query) {
        // 查询所有启用的专家
        List<AiEmployee> agents = aiEmployeeService.list();
        // 查询可路由的团队
        List<AiTeam> teams = aiTeamService.list();

        AiEmployee defaultAgent = aiEmployeeService.findByCode(DEFAULT_AGENT_CODE);

        return new RoutableResult(agents, teams, defaultAgent != null ? defaultAgent.getId() : null);
    }

    // ==================== 内部方法 ====================

    private String resolveSessionId(String sessionId) {
        return sessionId != null ? sessionId : UUID.randomUUID().toString();
    }

    private boolean hasMentions(DispatchRequest request) {
        return (request.mentionedAgentIds() != null && !request.mentionedAgentIds().isEmpty())
                || (request.mentionedTeamIds() != null && !request.mentionedTeamIds().isEmpty());
    }

    /**
     * 处理 @提及 — 直接路由到指定专家/团队（持久切换）。
     */
    private Flux<ServerSentEvent<String>> handleMentions(DispatchRequest request, String input,
                                                          String sessionId, Long userId) {
        // 解绑当前上下文（切换）
        contextCache.remove(sessionId);

        if (request.mentionedAgentIds() != null && !request.mentionedAgentIds().isEmpty()) {
            Long agentId = request.mentionedAgentIds().get(0);
            return routeToAgent(agentId, input, sessionId, request.modelConfigId(), userId);
        }

        if (request.mentionedTeamIds() != null && !request.mentionedTeamIds().isEmpty()) {
            Long teamId = request.mentionedTeamIds().get(0);
            return routeToTeam(teamId, input, sessionId, userId);
        }

        // 不应到达这里
        return Flux.just(errorEvent("路由异常", 500));
    }

    /**
     * 路由到指定 Agent。
     */
    private Flux<ServerSentEvent<String>> routeToAgent(Long agentId, String input,
                                                        String sessionId, String modelConfigId, Long userId) {
        AiEmployee agent = aiEmployeeService.getById(agentId);
        if (agent == null) {
            return Flux.just(errorEvent("专家不存在", 3007));
        }

        DispatchDecision decision = DispatchDecision.agentDecision(
                agentId, agent.getName(), agent.getDescription(), 1.0);
        updateContext(sessionId, decision);

        // 渲染 handoff 消息
        String handoff = "已为你派出专家「" + agent.getName() + "」";

        // 构建 system prompt
        String systemPrompt = buildAgentSystemPrompt(agent, input);

        // 调用 Agent 流，出错时使用 fallback 降级
        Flux<ServerSentEvent<String>> agentStream = withMessageSave(harnessAgentService.stream(
                new HarnessAgentService.ExecuteRequest(
                        agentId, input, sessionId, modelConfigId,
                        agent.getRole(), systemPrompt, userId, null
                )
        ), sessionId).map(event -> ssEvent(
                event.getType() != null ? event.getType().getValue() : "message",
                JSON.toJSONString(event)
        )).onErrorResume(e -> {
            log.error("Agent 流式调用失败: agentId={}", agentId, e);
            String fallback = renderFallbackMessage();
            return Flux.just(ssEvent("message",
                    "{\"role\":\"assistant\",\"content\":" + JSON.toJSONString(fallback) + "}"));
        });

        return Flux.concat(
                Flux.just(
                        ssEvent("dispatch_meta", toJson(decision)),
                        ssEvent("handoff_message", handoffEvent("system", handoff, "agent", agent.getName()))
                ),
                agentStream,
                Flux.just(ssEvent("done", "{}"))
        );
    }

    /**
     * 路由到指定团队。
     */
    private Flux<ServerSentEvent<String>> routeToTeam(Long teamId, String input,
                                                       String sessionId, Long userId) {
        AiTeam team = aiTeamService.getById(teamId);
        if (team == null) {
            return Flux.just(ssEvent("error", "{\"message\":\"团队不存在\",\"code\":3007}"));
        }

        DispatchDecision decision = DispatchDecision.teamDecision(
                teamId, team.getName(), team.getDescription(), 1.0, null, team.getExecutionMode());
        updateContext(sessionId, decision);

        String handoff = "已为你派出「" + team.getName() + "」专家团";
        String teamResult = templateExecutor.execute(teamId, null, input, sessionId);
        agentSessionMessageService.saveAssistantMessage(sessionId, teamResult);

        return Flux.just(
                ssEvent("dispatch_meta", toJson(decision)),
                ssEvent("handoff_message", handoffEvent("system", handoff, "team", team.getName())),
                ssEvent("message", "{\"role\":\"assistant\",\"content\":" + JSON.toJSONString(teamResult) + "}"),
                ssEvent("done", "{}")
        );
    }

    /**
     * 执行已有路由上下文的后续轮次。
     */
    private Flux<ServerSentEvent<String>> executeExistingRoute(DispatchContext ctx, String input,
                                                                String sessionId, String modelConfigId, Long userId) {
        return switch (ctx.getTargetType()) {
            case "agent" -> {
                AiEmployee agent = aiEmployeeService.getById(ctx.getTargetId());
                if (agent == null) {
                    yield routeToDefaultAgent(input, sessionId, modelConfigId, userId);
                }
                String systemPrompt = buildAgentSystemPrompt(agent, input);
                yield withMessageSave(harnessAgentService.stream(
                        new HarnessAgentService.ExecuteRequest(
                                ctx.getTargetId(), input, sessionId, modelConfigId,
                                agent.getRole(), systemPrompt, userId, null
                        )
                ), sessionId).map(event -> ssEvent(
                        event.getType() != null ? event.getType().getValue() : "message",
                        JSON.toJSONString(event)
                )).concatWith(Flux.just(ssEvent("done", "{}")));
            }
            case "team" -> {
                String teamResult = templateExecutor.execute(ctx.getTargetId(), null, input, sessionId);
                agentSessionMessageService.saveAssistantMessage(sessionId, teamResult);
                yield Flux.just(
                        ssEvent("message", "{\"role\":\"assistant\",\"content\":" + JSON.toJSONString(teamResult) + "}"),
                        ssEvent("done", "{}")
                );
            }
            default -> routeToDefaultAgent(input, sessionId, modelConfigId, userId);
        };
    }

    /**
     * 路由决策：根据意图结果匹配规则。
     */
    private DispatchDecision makeDecision(IntentResult intentResult) {
        String domain = intentResult.getDomain();
        String scenario = intentResult.getScenario();

        if (domain == null || "general".equals(domain)) {
            return DispatchDecision.defaultDecision();
        }

        DispatchRule rule = dispatchRuleService.match(domain, scenario);
        if (rule != null) {
            return switch (rule.getTargetType()) {
                case "agent" -> {
                    AiEmployee agent = aiEmployeeService.getById(rule.getTargetId());
                    yield DispatchDecision.agentDecision(
                            rule.getTargetId(),
                            agent != null ? agent.getName() : "专家(" + rule.getTargetId() + ")",
                            agent != null ? agent.getDescription() : null,
                            intentResult.getConfidence());
                }
                case "team" -> {
                    AiTeam team = aiTeamService.getById(rule.getTargetId());
                    yield DispatchDecision.teamDecision(
                            rule.getTargetId(),
                            team != null ? team.getName() : "团队(" + rule.getTargetId() + ")",
                            team != null ? team.getDescription() : null,
                            intentResult.getConfidence(),
                            null,
                            team != null ? team.getExecutionMode() : null);
                }
                default -> DispatchDecision.defaultDecision();
            };
        }

        return DispatchDecision.defaultDecision();
    }

    /**
     * 生成 Handoff 告知消息。
     */
    private String generateHandoff(DispatchDecision decision, IntentResult intentResult) {
        // 通过 PromptRenderService 渲染 handoff 模板
        Map<String, Object> variables = new HashMap<>();
        variables.put("domain", intentResult.getDomain());
        variables.put("scenario", intentResult.getScenario());
        variables.put("targetType", decision.type());
        variables.put("targetName", decision.targetName());
        variables.put("targetDescription", decision.targetDescription());

        // 构建安全的字符串变量 Map
        Map<String, String> stringVars = new HashMap<>();
        stringVars.put("domain", orEmpty(intentResult.getDomain()));
        stringVars.put("scenario", orEmpty(intentResult.getScenario()));
        stringVars.put("targetType", orEmpty(decision.type()));
        stringVars.put("targetName", orEmpty(decision.targetName()));
        stringVars.put("targetDescription", orEmpty(decision.targetDescription()));

        try {
            String rendered = promptRenderService.render("dispatch.handoff-message", stringVars);
            if (StringUtils.hasText(rendered)) {
                return rendered;
            }
        } catch (Exception e) {
            log.warn("Handoff 模板渲染失败，使用降级文案", e);
        }

        // 降级文案
        String domainLabel = intentResult.getDomain() != null ? intentResult.getDomain() : "未知";
        if ("team".equals(decision.type())) {
            return "我已将你的问题识别为「" + domainLabel + "」领域，将派出「" + decision.targetName() + "」专家团为你服务。";
        } else {
            return "我已将你的问题识别为「" + domainLabel + "」领域，将派出「" + decision.targetName() + "」专家为你服务。";
        }
    }

    /**
     * 路由到默认 Agent — 未配置时提示系统未就绪。
     */
    private Flux<ServerSentEvent<String>> routeToDefaultAgent(String input, String sessionId,
                                                               String modelConfigId, Long userId) {
        AiEmployee defaultAgent = aiEmployeeService.findByCode(DEFAULT_AGENT_CODE);
        if (defaultAgent == null) {
            log.warn("默认 Agent 未配置，无法处理请求: input={}", input);
            return Flux.just(
                    ssEvent("message", "{\"role\":\"assistant\",\"content\":"
                            + JSON.toJSONString("抱歉，我暂时无法处理该请求。请先在后台「默认 Agent」页面配置一个默认助手，或直接 @ 指定一位专家。") + "}"),
                    ssEvent("done", "{}")
            );
        }

        DispatchDecision decision = DispatchDecision.defaultDecision();
        updateContext(sessionId, decision);

        String systemPrompt = buildDefaultAgentSystemPrompt(defaultAgent);

        Flux<ServerSentEvent<String>> agentStream = withMessageSave(harnessAgentService.stream(
                new HarnessAgentService.ExecuteRequest(
                        defaultAgent.getId(), input, sessionId, modelConfigId,
                        defaultAgent.getRole(), systemPrompt, userId, null
                )
        ), sessionId).map(event -> ssEvent(
                event.getType() != null ? event.getType().getValue() : "message",
                JSON.toJSONString(event)
        ));

        return Flux.concat(
                Flux.just(ssEvent("dispatch_meta", toJson(decision))),
                agentStream,
                Flux.just(ssEvent("done", "{}"))
        );
    }

    /**
     * 执行路由决策。
     */
    private Flux<ServerSentEvent<String>> executeDecision(DispatchDecision decision, String handoffContent,
                                                           String input, String sessionId,
                                                           String modelConfigId, Long userId) {
        return switch (decision.type()) {
            case "agent" -> {
                AiEmployee agent = aiEmployeeService.getById(decision.targetId());
                if (agent == null) {
                    yield routeToDefaultAgent(input, sessionId, modelConfigId, userId);
                }
                String systemPrompt = buildAgentSystemPrompt(agent, input);

                yield Flux.concat(
                        Flux.just(
                                ssEvent("dispatch_meta", toJson(decision)),
                                ssEvent("handoff_message", handoffEvent(
                                        "system", handoffContent, "agent", decision.targetName()))
                        ),
                        withMessageSave(harnessAgentService.stream(
                                new HarnessAgentService.ExecuteRequest(
                                        decision.targetId(), input, sessionId, modelConfigId,
                                        agent.getRole(), systemPrompt, userId, null
                                )
                        ), sessionId).map(event -> ssEvent(
                                event.getType() != null ? event.getType().getValue() : "message",
                                JSON.toJSONString(event)
                        )),
                        Flux.just(ssEvent("done", "{}"))
                );
            }
            case "team" -> {
                String teamResult = templateExecutor.execute(decision.targetId(), null, input, sessionId);
                agentSessionMessageService.saveAssistantMessage(sessionId, teamResult);
                yield Flux.just(
                        ssEvent("dispatch_meta", toJson(decision)),
                        ssEvent("handoff_message", handoffEvent(
                                "system", handoffContent, "team", decision.targetName())),
                        ssEvent("message", "{\"role\":\"assistant\",\"content\":"
                                + JSON.toJSONString(teamResult) + "}"),
                        ssEvent("done", "{}")
                );
            }
            default -> routeToDefaultAgent(input, sessionId, modelConfigId, userId);
        };
    }

    /**
     * 更新会话路由上下文。
     */
    private void updateContext(String sessionId, DispatchDecision decision) {
        DispatchContext ctx = new DispatchContext();
        ctx.setSessionId(sessionId);
        ctx.setState(decision.isRouted() ? DispatchState.ACTIVE : DispatchState.DISPATCHING);
        ctx.setTargetType(decision.type());
        ctx.setTargetId(decision.targetId());
        ctx.setTargetName(decision.targetName());
        ctx.setPinned(false);
        ctx.setCreatedAt(LocalDateTime.now());
        contextCache.set(sessionId, ctx);
    }

    /**
     * 构建 Agent 的 system prompt（从数据库模板）。
     */
    private String buildAgentSystemPrompt(AiEmployee agent, String userInput) {
        return buildDefaultAgentSystemPrompt(agent);
    }

    /**
     * 构建默认 Agent 的 system prompt（profile + soul）。
     */
    private String buildDefaultAgentSystemPrompt(AiEmployee agent) {
        Map<String, String> vars = new HashMap<>();
        vars.put("name", orEmpty(agent.getName()));
        vars.put("role", orEmpty(agent.getRole()));
        vars.put("description", orEmpty(agent.getDescription()));
        vars.put("personality", orEmpty(agent.getRole()));
        vars.put("tone", "专业、友好");
        vars.put("styleGuide", "清晰简洁");

        try {
            String profile = promptRenderService.render("default-agent.profile", vars);
            String soul = promptRenderService.render("default-agent.soul", vars);
            return profile + "\n\n" + soul;
        } catch (Exception e) {
            log.warn("默认 Agent prompt 渲染失败", e);
            return "你是一个智能助手，名为" + agent.getName() + "。" + agent.getDescription();
        }
    }

    private String orEmpty(String s) {
        return s != null ? s : "";
    }

    private String toJson(DispatchDecision decision) {
        JSONObject obj = new JSONObject();
        obj.put("event", "dispatch_meta");
        obj.put("type", decision.type());
        obj.put("targetId", decision.targetId());
        obj.put("targetName", decision.targetName());
        obj.put("confidence", decision.confidence());
        obj.put("teamSize", decision.teamSize());
        obj.put("executionMode", decision.executionMode());
        obj.put("canSwitch", decision.canSwitch());
        return obj.toJSONString();
    }

    private String handoffEvent(String role, String content, String targetType, String targetName) {
        JSONObject obj = new JSONObject();
        obj.put("event", "handoff_message");
        obj.put("role", role);
        obj.put("content", content);
        obj.put("targetType", targetType);
        obj.put("targetName", targetName != null ? targetName : "");
        return obj.toJSONString();
    }

    private ServerSentEvent<String> ssEvent(String event, String data) {
        return ServerSentEvent.<String>builder()
                .event(event)
                .data(data)
                .build();
    }

    /**
     * 包装 AgentEvent Flux，在收到 AGENT_RESULT 事件时自动持久化助手消息。
     */
    private Flux<AgentEvent> withMessageSave(Flux<AgentEvent> stream, String sessionId) {
        return stream.doOnNext(event -> {
            try {
                if (event.getType() != null && "AGENT_RESULT".equals(event.getType().getValue())) {
                    String text = extractAgentResultText(event);
                    if (text != null && !text.isBlank()) {
                        agentSessionMessageService.saveAssistantMessage(sessionId, text);
                    }
                }
            } catch (Exception e) {
                log.warn("保存助手消息失败（不影响主流程）: sessionId={}", sessionId, e);
            }
        });
    }

    /**
     * 从 AGENT_RESULT 事件的 AgentEvent 中提取回复文本。
     * 序列化为 JSON 后从 result.content 字段中解析纯文本。
     * 兼容 content 为 String 或 content block 数组两种格式。
     */
    private String extractAgentResultText(AgentEvent event) {
        try {
            JSONObject json = JSON.parseObject(JSON.toJSONString(event));
            JSONObject result = json.getJSONObject("result");
            if (result == null) return null;
            Object content = result.get("content");
            if (content instanceof String) {
                return (String) content;
            }
            if (content instanceof JSONArray arr) {
                StringBuilder sb = new StringBuilder();
                for (int i = 0; i < arr.size(); i++) {
                    JSONObject block = arr.getJSONObject(i);
                    if (block != null) {
                        // content block 可能使用 text 或 content 字段名（兼容 AgentScope 两种格式）
                        String text = block.getString("text");
                        if (text == null) text = block.getString("content");
                        if (text != null) sb.append(text);
                    }
                }
                return sb.toString();
            }
            // 兜底: 部分 AgentScope 版本 text 可能在 result 顶层而非 result.content
            if (result.getString("text") != null) {
                return result.getString("text");
            }
        } catch (Exception e) {
            log.warn("从 AGENT_RESULT 提取文本失败", e);
        }
        return null;
    }

    /**
     * 构造 CUSTOM 错误事件 — 前端 SSE 解析器通过 type=CUSTOM + name=error 识别错误。
     */
    private ServerSentEvent<String> errorEvent(String message, int code) {
        JSONObject obj = new JSONObject();
        obj.put("type", "CUSTOM");
        obj.put("name", "error");
        JSONObject value = new JSONObject();
        value.put("message", message);
        value.put("code", code);
        obj.put("value", value);
        return ssEvent("CUSTOM", obj.toJSONString());
    }

    /**
     * 可路由资源查询结果。
     */
    /**
     * 获取默认 Agent 的欢迎语。
     */
    public String getDefaultAgentWelcome() {
        AiEmployee defaultAgent = aiEmployeeService.findByCode(DEFAULT_AGENT_CODE);
        if (defaultAgent == null) {
            return null;
        }

        Map<String, String> vars = new HashMap<>();
        vars.put("greeting", orEmpty(defaultAgent.getOpeningWelcome()));
        vars.put("capabilitiesIntro", "我是一个智能工作伙伴，可以帮你处理数据分析、文档查询、报告生成等各种工作需求。");
        vars.put("suggestedQuestions", parseSuggestedQuestions(defaultAgent.getOpeningQuestions()));

        try {
            return promptRenderService.render("default-agent.welcome", vars);
        } catch (Exception e) {
            log.warn("默认 Agent 欢迎语渲染失败", e);
            return defaultAgent.getOpeningWelcome();
        }
    }

    private String parseSuggestedQuestions(String openingQuestions) {
        if (openingQuestions == null) return "- 帮我分析一下最近的数据趋势\n- 查询一下公司的文档\n- 帮我写一份项目总结报告";
        String[] questions = openingQuestions.split("\\|\\|\\|");
        if (questions.length == 0) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < Math.min(questions.length, 5); i++) {
            sb.append("- ").append(questions[i].trim()).append("\n");
        }
        return sb.toString();
    }

    /**
     * 渲染 fallback 降级回复。
     */
    public String renderFallbackMessage() {
        try {
            String rendered = promptRenderService.render("default-agent.fallback", Map.of());
            if (StringUtils.hasText(rendered)) {
                Map<String, String> fallbackVars = new HashMap<>();
                fallbackVars.put("name", orEmpty(DEFAULT_AGENT_CODE));
                return promptRenderService.render("default-agent.fallback", fallbackVars);
            }
        } catch (Exception e) {
            log.warn("Fallback 模板渲染失败", e);
        }
        return "抱歉，我暂时无法处理你的请求。请尝试更清晰地描述你的需求，或 @指定一位专家来帮助你。";
    }

    public record RoutableResult(
            List<AiEmployee> agents,
            List<AiTeam> teams,
            Long defaultAgentId
    ) {}
}
