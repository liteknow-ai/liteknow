package com.ailite.harness.intent;

import com.ailite.harness.intent.config.IntentProperties;
import com.ailite.harness.intent.repository.ScenarioRepository;
import com.ailite.model.entity.intent.IntentScenario;
import com.ailite.harness.prompt.PromptRenderService;
import com.ailite.service.ModelConfigService;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import io.agentscope.core.message.ContentBlock;
import io.agentscope.core.message.Msg;
import io.agentscope.core.message.SystemMessage;
import io.agentscope.core.message.TextBlock;
import io.agentscope.core.message.UserMessage;
import io.agentscope.core.model.Model;
import io.agentscope.core.model.ModelRegistry;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;

/**
 * Phase 3: LLM 结构化输出分类器（兜底）。
 * <p>
 * 当关键词和向量匹配都无法确定时，调用 LLM 进行意图分类。
 * 场景分类体系从 ScenarioRepository 动态加载，新增场景无需改代码。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class LlmClassifier {

    private final ModelConfigService modelConfigService;
    private final ScenarioRepository scenarioRepository;
    private final IntentProperties intentProperties;
    private final PromptRenderService promptRenderService;

    /**
     * 调用 LLM 进行意图分类。
     */
    public IntentResult classify(String input) {
        return classify(input, null, null);
    }

    /**
     * 调用 LLM 进行意图分类（带会话上下文）。
     */
    public IntentResult classify(String input, String sessionId) {
        return classify(input, sessionId, null);
    }

    /**
     * 调用 LLM 进行意图分类（带会话上下文和模型配置）。
     */
    public IntentResult classify(String input, String sessionId, String modelConfigId) {
        if (!intentProperties.getLlm().isEnabled()) {
            // LLM 分类器关闭时，返回通用的兜底结果
            return IntentResult.builder()
                    .domain("knowledge")
                    .scenario("faq")
                    .confidence(0.5)
                    .action("retrieve")
                    .source("llm")
                    .rawInput(input).build();
        }

        long start = System.currentTimeMillis();

        // 动态构建分类体系描述
        String scenariosJson = buildScenariosJson();

        String systemPrompt = promptRenderService.render("intent.classify-system",
                Map.of("scenarios_json", scenariosJson));
        if (systemPrompt == null || systemPrompt.isBlank()) {
            log.warn("intent.classify-system 模板缺失，跳过 LLM 分类");
            return IntentResult.builder()
                    .domain("knowledge").scenario("faq")
                    .confidence(0.5).action("retrieve")
                    .source("llm").rawInput(input).build();
        }

        // 构建消息
        List<Msg> messages = new ArrayList<>();
        messages.add(new SystemMessage(systemPrompt));
        messages.add(new UserMessage(input));

        try {
            Model model = resolveModel(modelConfigId);
            io.agentscope.core.model.ChatResponse response = model.stream(messages, null, null).blockFirst();
            String content = extractText(response);

            if (content != null && !content.isBlank()) {
                IntentResult result = parseResponse(content, input);
                result.setElapsedMs(System.currentTimeMillis() - start);
                return result;
            }
        } catch (Exception e) {
            log.warn("LLM 意图分类调用失败，使用兜底: {}", e.getMessage());
        }

        // 兜底返回
        return IntentResult.builder()
                .domain("knowledge")
                .scenario("faq")
                .confidence(0.5)
                .action("retrieve")
                .source("llm")
                .rawInput(input)
                .elapsedMs(System.currentTimeMillis() - start)
                .build();
    }

    /**
     * 构建场景分类体系的 JSON 描述。
     */
    private String buildScenariosJson() {
        Collection<IntentScenario> scenarios = scenarioRepository.getAll();
        if (scenarios.isEmpty()) {
            // fallback to built-in definitions
            return buildFallbackScenarios();
        }

        StringBuilder sb = new StringBuilder();
        sb.append("[\n");
        String currentDomain = null;
        for (IntentScenario s : scenarios) {
            if (!s.getScenario().equals(currentDomain)) {
                if (currentDomain != null) sb.append("    ],\n");
                sb.append("  {\"domain\":\"").append(s.getDomain()).append("\",\"scenarios\":[\n");
                currentDomain = s.getScenario();
            }
            // Actually group by domain properly
        }
        // Simplified: just list all scenarios
        sb.setLength(0);
        sb.append("[\n");
        for (IntentScenario s : scenarios) {
            sb.append("    {\"domain\":\"").append(s.getDomain())
              .append("\",\"scenario\":\"").append(s.getScenario())
              .append("\",\"name\":\"").append(s.getDisplayName())
              .append("\"},\n");
        }
        sb.append("]");
        return sb.toString();
    }

    private String buildFallbackScenarios() {
        return """
                [
                  {"domain":"document","scenarios":["bid_review","report_gen","doc_parse","doc_convert","doc_translate","meeting_minutes"]},
                  {"domain":"data_analysis","scenarios":["sql_query","trend_analysis","anomaly_detect","dashboard_gen","report_query"]},
                  {"domain":"knowledge","scenarios":["kb_search","faq_query","policy_query"]},
                  {"domain":"communication","scenarios":["notify","approval","email"]},
                  {"domain":"system","scenarios":["monitor","config","permission","help"]},
                  {"domain":"general","scenarios":["greeting","chitchat"]},
                  {"domain":"agent","scenarios":["agent_call"]},
                  {"domain":"skill","scenarios":["skill_execute","skill_manage"]},
                  {"domain":"task","scenarios":["task_create","task_query"]}
                ]
                """;
    }

    /**
     * 解析 LLM 返回的 JSON 响应。
     */
    private IntentResult parseResponse(String content, String rawInput) {
        try {
            // 提取 JSON（可能被 markdown 代码块包裹）
            String json = content;
            if (json.contains("```json")) {
                json = json.substring(json.indexOf("```json") + 7);
                json = json.substring(0, json.indexOf("```")).trim();
            } else if (json.contains("```")) {
                json = json.substring(json.indexOf("```") + 3);
                int end = json.indexOf("```");
                if (end > 0) json = json.substring(0, end).trim();
            }

            JSONObject obj = JSON.parseObject(json);
            String domain = obj.getString("domain");
            String scenario = obj.getString("scenario");
            double confidence = obj.getDoubleValue("confidence");

            // 置信度 < 0.5 降级到 general.chitchat
            if (confidence < 0.5) {
                domain = "general";
                scenario = "chitchat";
            }

            // 验证 domain 合法性
            if (domain == null || (!domain.equals("document") && !domain.equals("data_analysis")
                    && !domain.equals("knowledge") && !domain.equals("communication")
                    && !domain.equals("system") && !domain.equals("general")
                    && !domain.equals("agent") && !domain.equals("skill")
                    && !domain.equals("task"))) {
                domain = "knowledge";
                scenario = "faq";
                confidence = 0.5;
            }

            return IntentResult.builder()
                    .domain(domain)
                    .scenario(scenario != null ? scenario : "faq")
                    .confidence(Math.min(1.0, Math.max(0.0, confidence)))
                    .action(resolveAction(domain))
                    .source("llm")
                    .rawInput(rawInput)
                    .build();

        } catch (Exception e) {
            log.warn("解析 LLM 分类结果失败: {}", e.getMessage());
            return IntentResult.builder()
                    .domain("knowledge").scenario("faq")
                    .confidence(0.5).action("retrieve")
                    .source("llm").rawInput(rawInput).build();
        }
    }

    private String resolveAction(String domain) {
        return switch (domain) {
            case "knowledge" -> "retrieve";
            case "document", "data_analysis" -> "analyze";
            case "communication" -> "send";
            case "system" -> "configure";
            default -> "direct_answer";
        };
    }

    /** 通过 ModelRegistry 解析 AgentScope Model，null 时使用 default 兜底 */
    private Model resolveModel(String modelConfigId) {
        if (modelConfigId == null || modelConfigId.isBlank()) {
            return ModelRegistry.resolve("default");
        }
        try {
            return ModelRegistry.resolve("liteknow:" + modelConfigId);
        } catch (Exception e) {
            log.warn("模型解析失败: configId={}, 使用兜底模型", modelConfigId, e);
            return ModelRegistry.resolve("default");
        }
    }

    /** 从 AgentScope ChatResponse 提取文本内容 */
    private static String extractText(io.agentscope.core.model.ChatResponse response) {
        if (response == null || response.getContent() == null) return "";
        StringBuilder sb = new StringBuilder();
        for (ContentBlock block : response.getContent()) {
            if (block instanceof TextBlock tb && tb.getText() != null) {
                sb.append(tb.getText());
            }
        }
        return sb.toString();
    }
}
