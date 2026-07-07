package com.ailite.harness.agentscope;

import com.ailite.harness.skill.SkillAutoDiscoveryTrigger;
import io.agentscope.core.agent.RuntimeContext;
import io.agentscope.core.event.AgentEvent;
import io.agentscope.core.event.CustomEvent;
import io.agentscope.core.message.Msg;
import io.agentscope.core.message.TextBlock;
import io.agentscope.core.message.ThinkingBlock;
import io.agentscope.core.message.UserMessage;
import io.agentscope.harness.agent.HarnessAgent;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;

import java.util.List;
import java.util.Map;

/**
 * HarnessAgent 服务门面 — Agent 调用入口。
 * <p>
 * 接收 ExecuteRequest，构建/复用 HarnessAgent，执行 ReAct 循环，返回结果。
 * 短期记忆由 AgentScope 原生 stateStore + MemoryConfig 管理。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class HarnessAgentService {

    private final AgentFactory agentFactory;
    private final SkillAutoDiscoveryTrigger autoDiscoveryTrigger;

    /**
     * 执行 Agent 调用（同步）。
     */
    public ReActContext call(ExecuteRequest req) {
        // ① 获取或创建 HarnessAgent（会话由 AgentScope 原生 stateStore 管理）
        String sessionId = req.sessionId();

        HarnessAgent agent;
        try {
            agent = agentFactory.getOrCreateAgent(
                    req.agentId(), req.userId(), req.modelConfigId());
        } catch (Exception e) {
            log.error("HarnessAgent 创建失败: agentId={}", req.agentId(), e);
            return new ReActContext("", null, "", "系统错误：无法初始化 Agent", "");
        }

        // ② 构建 AgentScope RuntimeContext（承载系统提示词、用户输入、工具列表等上下文）
        String effectiveSystemPrompt = req.systemPrompt() != null ? req.systemPrompt() : "";
        String userInput = req.userInput() != null ? req.userInput() : "";
        List<String> toolNames = agentFactory.getToolNames(req.agentId());
        log.info("Agent 可用工具列表: agentId={}, tools={} (含 memory_search/memory_get/session_search)", // AgentScope 原生记忆工具
                req.agentId(), toolNames);
        RuntimeContext ctx = RuntimeContext.builder()
                .sessionId(sessionId != null ? sessionId : "default-session")
                .userId(req.userId() != null ? String.valueOf(req.userId()) : "0")
                .put("agentId", req.agentId())
                .put("modelConfigId", req.modelConfigId() != null ? req.modelConfigId() : "")
                .put("systemPrompt", effectiveSystemPrompt)
                .put("userInput", userInput)
                .put("toolNames", toolNames)
                .put("kbIds", req.kbIds() != null ? req.kbIds() : List.of())
                .build();

        // ③ 调用 HarnessAgent（同步阻塞，因为 Controller 层是同步 API）
        //     短期记忆（session）由 AgentScope 原生 stateStore + MemoryConfig 自动管理
        try {
            log.info("HarnessAgent 调用开始: agentId={}, sessionId={}, input={}, hasSystemPrompt={}, tools={}",
                    req.agentId(), sessionId, truncateInput(userInput, 100),
                    !effectiveSystemPrompt.isEmpty(), toolNames.size());

            Msg result = agent.call(
                    UserMessage.builder()
                            .textContent(userInput)
                            .build(),
                    ctx
            ).block();

            if (result == null) {
                log.warn("HarnessAgent 返回空结果: agentId={}", req.agentId());
                return new ReActContext("", null, "", "Agent 未返回有效结果", "");
            }

            String responseText = extractText(result);
            String thinkingText = extractThinking(result);
            log.info("HarnessAgent 调用完成: agentId={}, responseLen={}, thinkingLen={}, responsePreview={}",
                    req.agentId(), responseText.length(), thinkingText.length(),
                    truncateInput(responseText, 120));
            log.debug("HarnessAgent 完整响应: agentId={}, sessionId={}, response={}",
                    req.agentId(), sessionId, responseText);

            // 异步触发 Skill 自动发现
            try {
                var session = new SkillAutoDiscoveryTrigger.AgentSession(
                        sessionId != null ? sessionId : "default-session", req.agentId(), req.userId(), null);
                var completionResult = new SkillAutoDiscoveryTrigger.AgentCompletionResult(
                        0, true, 0, false, null, false, 1.0f, List.of());
                autoDiscoveryTrigger.afterAgentCompletion(session, completionResult);
            } catch (Exception e) {
                log.debug("Skill 自动发现触发失败（不影响主流程）: {}", e.getMessage());
            }

            return new ReActContext("", null, userInput, responseText, thinkingText);

        } catch (Exception e) {
            log.error("HarnessAgent 调用失败: agentId={}", req.agentId(), e);
            return new ReActContext("", null, userInput,
                    "系统错误：" + e.getMessage(), "");
        }
    }

    /**
     * 从 AgentScope Msg 中提取文本内容（不含 thinking）。
     */
    /**
     * 执行 Agent 流式调用，直接透传 AgentScope 原生事件。
     */
    public Flux<AgentEvent> stream(ExecuteRequest req) {
        return Flux.defer(() -> {
            String sessionId = req.sessionId();
            HarnessAgent agent;
            try {
                agent = agentFactory.getOrCreateAgent(
                        req.agentId(), req.userId(), req.modelConfigId());
            } catch (Exception e) {
                log.error("HarnessAgent 创建失败: agentId={}", req.agentId(), e);
                return Flux.just(errorEvent("系统错误：无法初始化 Agent"));
            }

            String userInput = req.userInput() != null ? req.userInput() : "";
            RuntimeContext ctx = buildRuntimeContext(req, sessionId, userInput);

            log.info("HarnessAgent 流式调用开始: agentId={}, sessionId={}, input={}",
                    req.agentId(), sessionId, truncateInput(userInput, 100));

            return agent.streamEvents(
                            UserMessage.builder()
                                    .textContent(userInput)
                                    .build(),
                            ctx)
                    .doOnNext(event -> log.debug("HarnessAgent stream event: agentId={}, type={}",
                            req.agentId(), event != null && event.getType() != null
                                    ? event.getType().getValue()
                                    : "null"))
                    .doOnComplete(() -> {
                        log.info("HarnessAgent 流式调用完成: agentId={}", req.agentId());
                        // 异步触发 Skill 自动发现
                        try {
                            var session = new SkillAutoDiscoveryTrigger.AgentSession(
                                    sessionId != null ? sessionId : "default-session", req.agentId(), req.userId(), null);
                            var completionResult = new SkillAutoDiscoveryTrigger.AgentCompletionResult(
                                    0, true, 0, false, null, false, 1.0f, List.of());
                            autoDiscoveryTrigger.afterAgentCompletion(session, completionResult);
                        } catch (Exception e) {
                            log.debug("Skill 自动发现触发失败（不影响主流程）: {}", e.getMessage());
                        }
                    })
                    .onErrorResume(e -> {
                        log.error("HarnessAgent 流式调用失败: agentId={}", req.agentId(), e);
                        return Flux.just(errorEvent("系统错误：" + e.getMessage()));
                    });
        });
    }
    private String extractText(Msg msg) {
        if (msg == null) return "";
        var content = msg.getContent();
        if (content == null || content.isEmpty()) return "";

        StringBuilder sb = new StringBuilder();
        for (var block : content) {
            if (block instanceof TextBlock tb && tb.getText() != null) {
                sb.append(tb.getText());
            }
        }
        return sb.toString();
    }

    /**
     * 从 AgentScope Msg 中提取 thinking 内容。
     */
    private String extractThinking(Msg msg) {
        if (msg == null) return "";
        var content = msg.getContent();
        if (content == null || content.isEmpty()) return "";

        StringBuilder sb = new StringBuilder();
        for (var block : content) {
            if (block instanceof ThinkingBlock tb && tb.getThinking() != null) {
                sb.append(tb.getThinking());
            }
        }
        return sb.toString();
    }

    private String truncateInput(String input, int maxLen) {
        if (input == null) return "";
        return input.length() <= maxLen ? input : input.substring(0, maxLen) + "...";
    }

    private RuntimeContext buildRuntimeContext(ExecuteRequest req, String sessionId, String userInput) {
        String effectiveSystemPrompt = req.systemPrompt() != null ? req.systemPrompt() : "";
        List<String> toolNames = agentFactory.getToolNames(req.agentId());
        log.info("Agent 可用工具列表: agentId={}, tools={} (含 memory_search/memory_get/session_search)",
                req.agentId(), toolNames);
        return RuntimeContext.builder()
                .sessionId(sessionId != null ? sessionId : "default-session")
                .userId(req.userId() != null ? String.valueOf(req.userId()) : "0")
                .put("agentId", req.agentId())
                .put("modelConfigId", req.modelConfigId() != null ? req.modelConfigId() : "")
                .put("systemPrompt", effectiveSystemPrompt)
                .put("userInput", userInput)
                .put("toolNames", toolNames)
                .put("kbIds", req.kbIds() != null ? req.kbIds() : List.of())
                .build();
    }

    private AgentEvent errorEvent(String message) {
        return new CustomEvent("error", Map.of(
                "message", message != null ? message : "",
                "code", 500
        ));
    }
    /**
     * Agent 执行请求参数。
     */
    public record ExecuteRequest(
            Long agentId,
            String userInput,
            String sessionId,
            String modelConfigId,
            String agentRole,
            String systemPrompt,
            Long userId,
            java.util.List<Long> kbIds
    ) {}

    /**
     * Agent 执行结果。
     */
    public record ReActContext(
            String injectedKnowledge,
            Object retrievalLevel,
            String intent,
            String finalAnswer,
            String thinking
    ) {}

}
