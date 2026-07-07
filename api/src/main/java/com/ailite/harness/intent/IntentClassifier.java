package com.ailite.harness.intent;

import com.ailite.harness.intent.config.IntentProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/**
 * 三级流水线意图分类器入口。
 * <p>
 * Keyword → Embedding → LLM，渐进式识别，命中即返回。
 * 支持通过 IntentProperties 控制各阶段的启用/停用。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class IntentClassifier {

    private final KeywordClassifier keywordClassifier;
    private final EmbeddingClassifier embeddingClassifier;
    private final LlmClassifier llmClassifier;
    private final IntentContext intentContext;
    private final IntentProperties intentProperties;

    /**
     * 分类用户输入，并结合会话上下文。
     */
    public IntentResult classify(String input, String sessionId) {
        return classify(input, sessionId, null);
    }

    /**
     * 分类用户输入，指定 LLM 模型配置。
     */
    public IntentResult classify(String input, String sessionId, String modelConfigId) {
        if (!intentProperties.isEnabled()) {
            return IntentResult.builder()
                    .domain("knowledge").scenario("faq")
                    .confidence(0.5).action("retrieve")
                    .source("disabled").rawInput(input).build();
        }

        long start = System.currentTimeMillis();

        // Phase 1: 关键词匹配
        if (intentProperties.getKeyword().isEnabled()) {
            IntentResult result = keywordClassifier.classify(input);
            if (result != null && result.getConfidence() >= 0.7) {
                log.debug("Phase 1 关键词匹配成功: scenario={}, conf={}",
                        result.getScenario(), String.format("%.2f", result.getConfidence()));
                result.setElapsedMs(System.currentTimeMillis() - start);
                return enrichWithContext(sessionId, result);
            }
        }

        // Phase 2: 向量相似度
        if (intentProperties.getEmbedding().isEnabled()) {
            IntentResult embeddingResult = embeddingClassifier.classify(input);
            if (embeddingResult != null
                    && embeddingResult.getConfidence() >= intentProperties.getEmbedding().getThreshold()) {
                log.debug("Phase 2 Embedding 匹配成功: scenario={}, conf={}",
                        embeddingResult.getScenario(),
                        String.format("%.2f", embeddingResult.getConfidence()));
                embeddingResult.setElapsedMs(System.currentTimeMillis() - start);
                return enrichWithContext(sessionId, embeddingResult);
            }
        }

        // Phase 3: LLM 兜底
        IntentResult llmResult = llmClassifier.classify(input, sessionId, modelConfigId);
        llmResult.setElapsedMs(System.currentTimeMillis() - start);
        log.debug("Phase 3 LLM 分类结果: domain={}, scenario={}, conf={}",
                llmResult.getDomain(), llmResult.getScenario(),
                String.format("%.2f", llmResult.getConfidence()));
        return enrichWithContext(sessionId, llmResult);
    }

    /**
     * 简化分类（无会话 ID）。
     */
    public IntentResult classify(String input) {
        return classify(input, null);
    }

    /**
     * 注入会话上下文（低置信度时继承上一轮 Domain）。
     */
    private IntentResult enrichWithContext(String sessionId, IntentResult result) {
        if (sessionId != null) {
            if (result.getConfidence() < 0.6 && intentProperties.getContext().isInheritOnLowConfidence()) {
                IntentResult[] window = intentContext.getWindow(sessionId);
                if (window.length > 0 && window[0] != null) {
                    IntentResult last = window[0];
                    if (result.getDomain() == null || "general".equals(result.getDomain())) {
                        result.setDomain(last.getDomain());
                        log.debug("上下文继承 domain: {} → {}", last.getDomain(), result.getDomain());
                    }
                }
            }
            intentContext.push(sessionId, result);
        }
        return result;
    }
}
