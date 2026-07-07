package com.ailite.harness.orchestration;

import com.ailite.dto.SearchHit;
import com.ailite.dto.SearchResponse;
import com.ailite.harness.intent.IntentClassifier;
import com.ailite.harness.intent.IntentResult;
import com.ailite.harness.intent.repository.RetrievalRoutingRepository;
import com.ailite.model.entity.intent.RetrievalRouting;
import com.ailite.service.client.AiService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Set;

/**
 * 知识库检索决策 — 意图驱动三级检索策略。
 * <p>
 * L2（强制注入）：在 ReAct Loop 前自动调用 kb_search，注入已知上下文。
 * L1（工具可用）：不预注入，但确保 kb_search 工具在 LLM 可见的工具列表中。
 * L0（不检索）：跳过所有检索，直接使用 LLM 自身知识。
 * <p>
 * 检索策略优先从 sys_retrieval_routing 表（RetrievalRoutingRepository）加载，
 * 表中无匹配规则时 fallback 到硬编码的默认行为。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class KnowledgeInjector {

    private final IntentClassifier intentClassifier;
    private final AiService aiServiceClient;
    private final RetrievalRoutingRepository routingRepository;

    @Value("${liteknow.orchestration.retrieval.top-k:5}")
    private int defaultTopK;

    @Value("${liteknow.orchestration.retrieval.knowledge-base-id:0}")
    private long defaultKnowledgeBaseId;

    /**
     * 否定词集合。
     */
    private static final Set<String> NEGATION_WORDS = Set.of(
            "不", "别", "没", "不要", "不是", "不用", "无需",
            "not", "don't", "no", "without", "除了");

    /**
     * 检索级别枚举。
     */
    public enum RetrievalLevel {
        L2, // 强制注入 — 自动检索并注入知识
        L1, // 工具可用 — 不预检索，LLM 自行决定
        L0  // 不检索
    }

    /**
     * 根据意图结果判断检索级别（优先查 DB，无匹配 fallback 硬编码）。
     */
    public RetrievalLevel decideLevel(IntentResult intent) {
        if (intent == null) return RetrievalLevel.L1;

        // 先从 DB 路由表查询
        RetrievalRouting rule = routingRepository.findMatch(intent.getDomain(), intent.getScenario());
        if (rule != null) {
            String level = rule.getRetrievalLevel();
            RetrievalLevel lvl = switch (level != null ? level : "") {
                case "L2" -> RetrievalLevel.L2;
                case "L1" -> RetrievalLevel.L1;
                case "L0" -> RetrievalLevel.L0;
                default -> null;
            };

            if (lvl != null) {
                // 否定词检测：如果规则启用了 negation_check，且输入有否定词 → 降级
                if (lvl == RetrievalLevel.L2 && rule.getNegationCheck() != null
                        && rule.getNegationCheck() == 1 && intent.getRawInput() != null
                        && hasNegation(intent.getRawInput())) {
                    String action = rule.getNegationAction() != null ? rule.getNegationAction() : "downgrade";
                    if ("downgrade".equals(action)) {
                        log.debug("否定词检测命中，L2 降级为 L1");
                        return RetrievalLevel.L1;
                    }
                }
                return lvl;
            }
        }

        // Fallback 到硬编码默认行为
        return switch (intent.getDomain()) {
            case "knowledge" -> RetrievalLevel.L2;
            case "chat", "general" -> RetrievalLevel.L0;
            case "agent" -> RetrievalLevel.L1;
            case "skill" -> RetrievalLevel.L1;
            case "task" -> RetrievalLevel.L0;
            case "system" -> RetrievalLevel.L0;
            default -> RetrievalLevel.L1;
        };
    }

    /**
     * 通过意图识别结果决策检索级别。
     */
    public RetrievalLevel decideLevel(String input, String sessionId) {
        IntentResult intent = intentClassifier.classify(input, sessionId);
        return decideLevel(intent);
    }

    /**
     * 执行 L2 强制注入 — 检索知识并返回上下文文本。
     */
    public String injectKnowledge(String query, int topK, long knowledgeBaseId) {
        if (topK <= 0) topK = defaultTopK;
        if (knowledgeBaseId <= 0) knowledgeBaseId = defaultKnowledgeBaseId;

        try {
            SearchResponse result = aiServiceClient.searchKnowledge(
                    query, knowledgeBaseId, topK);
            if (result == null || result.results().isEmpty()) {
                log.debug("知识检索无结果: query={}, kbId={}", query, knowledgeBaseId);
                return null;
            }

            StringBuilder context = new StringBuilder();
            context.append("【相关知识】\n");
            int idx = 0;
            for (SearchHit hit : result.results()) {
                String text = hit.content();
                if (text != null && !text.isBlank()) {
                    context.append("[").append(++idx).append("] ").append(text).append("\n");
                }
            }
            log.info("知识注入完成: query={}, kbId={}, hits={}", query, knowledgeBaseId, result.results().size());
            return context.toString();

        } catch (Exception e) {
            log.warn("知识检索注入失败（非关键）: query={}, kbId={}", query, knowledgeBaseId, e);
            return null;
        }
    }

    /**
     * 对用户输入执行完整的决策+注入流程。
     */
    public String decideAndInject(String input, String sessionId) {
        RetrievalLevel level = decideLevel(input, sessionId);
        log.debug("检索级别决策: level={}, input={}", level, input);

        if (level == RetrievalLevel.L2) {
            String knowledge = injectKnowledge(input, defaultTopK, defaultKnowledgeBaseId);
            if (knowledge != null) {
                return knowledge;
            }
        }
        return null;
    }

    /**
     * 获取 L1 模式下 kb_search 工具的 hint 增强。
     */
    public String getL1Hint(String domain, String scenario) {
        RetrievalRouting rule = routingRepository.findMatch(domain, scenario);
        if (rule != null && rule.getL1Hint() != null && !rule.getL1Hint().isBlank()) {
            return rule.getL1Hint();
        }
        return null;
    }

    /**
     * 检查输入中是否包含否定词。
     */
    private boolean hasNegation(String input) {
        if (input == null) return false;
        String lower = input.toLowerCase();
        return NEGATION_WORDS.stream().anyMatch(lower::contains);
    }
}
