package com.ailite.harness.intent;

import com.ailite.harness.intent.config.IntentProperties;
import com.ailite.harness.intent.repository.ScenarioRepository;
import com.ailite.model.entity.intent.IntentScenario;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.*;

/**
 * Phase 1: 关键词匹配分类器。
 * <p>
 * 支持 MUST（必须关键词，命中任一即强匹配）、SHOULD（建议关键词，累计计分）、
 * EXCLUDE（排除关键词，命中即否决），以及否定词检测。
 * 关键词从 ScenarioRepository（DB 加载）获取，支持热刷新。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class KeywordClassifier {

    private static final Set<String> NEGATION_WORDS = Set.of(
            "不", "别", "没", "不要", "不是", "不用", "无需",
            "not", "don't", "no", "without", "除了");

    private final ScenarioRepository scenarioRepository;
    private final IntentProperties intentProperties;

    public IntentResult classify(String input) {
        if (input == null || input.isBlank()) {
            return IntentResult.builder()
                    .domain("general").scenario("greeting")
                    .confidence(0.5).action("direct_answer")
                    .source("keyword").rawInput(input).build();
        }

        if (!intentProperties.getKeyword().isEnabled()) {
            return IntentResult.builder()
                    .domain("knowledge").scenario("faq")
                    .confidence(0.4).action("retrieve")
                    .source("keyword").rawInput(input).build();
        }

        String lower = input.toLowerCase();

        // 收集所有场景的匹配得分
        Map<IntentScenario, Double> scores = new LinkedHashMap<>();
        Map<IntentScenario, Boolean> mustMatch = new LinkedHashMap<>();
        Map<IntentScenario, Boolean> excluded = new LinkedHashMap<>();

        for (IntentScenario def : scenarioRepository.getAll()) {
            scores.put(def, 0.0);
            mustMatch.put(def, false);
            excluded.put(def, false);

            // MUST 关键词检查
            List<String> mustKw = parseKeywords(def.getKeywordsMust());
            for (String kw : mustKw) {
                if (kw.isEmpty()) continue;
                if (hasNegation(lower, kw)) continue;
                if (lower.contains(kw.toLowerCase())) {
                    mustMatch.put(def, true);
                    scores.merge(def, 3.0, Double::sum); // MUST 权重 +3
                }
            }

            // SHOULD 关键词检查
            List<String> shouldKw = parseKeywords(def.getKeywordsShould());
            for (String kw : shouldKw) {
                if (kw.isEmpty()) continue;
                if (hasNegation(lower, kw)) continue;
                if (lower.contains(kw.toLowerCase())) {
                    scores.merge(def, 1.0, Double::sum); // SHOULD 权重 +1
                }
            }

            // EXCLUDE 关键词检查
            List<String> excludeKw = parseKeywords(def.getKeywordsExclude());
            for (String kw : excludeKw) {
                if (kw.isEmpty()) continue;
                if (lower.contains(kw.toLowerCase())) {
                    excluded.put(def, true);
                }
            }
        }

        // 按得分排序，取最高分且未否决的场景
        String bestScenario = null;
        String bestDomain = null;
        double bestScore = -1;

        for (var entry : scores.entrySet()) {
            IntentScenario def = entry.getKey();
            double score = entry.getValue();

            // 被排除 → 跳过
            if (Boolean.TRUE.equals(excluded.get(def))) continue;

            // 有 MUST 关键词，或者得分 >= threshold
            int threshold = def.getKeywordThreshold() != null ? def.getKeywordThreshold() : 1;
            boolean mustOk = Boolean.TRUE.equals(mustMatch.get(def));
            boolean scoreOk = score >= threshold;

            if (mustOk || scoreOk) {
                if (score > bestScore) {
                    bestScore = score;
                    bestScenario = def.getScenario();
                    bestDomain = def.getDomain();
                }
            }
        }

        if (bestScenario != null) {
            double confidence = Math.min(0.7 + (bestScore * 0.05), 0.95);
            log.debug("关键词匹配: scenario={}, domain={}, score={}, confidence={}",
                    bestScenario, bestDomain, bestScore, String.format("%.2f", confidence));
            return IntentResult.builder()
                    .domain(bestDomain)
                    .scenario(bestScenario)
                    .confidence(confidence)
                    .action(resolveAction(bestDomain))
                    .source("keyword")
                    .rawInput(input).build();
        }

        // 默认 fallback
        return IntentResult.builder()
                .domain("knowledge").scenario("faq")
                .confidence(0.4).action("retrieve")
                .source("keyword").rawInput(input).build();
    }

    /**
     * 检查关键词前 10 个字符内是否存在否定词。
     */
    private boolean hasNegation(String input, String keyword) {
        int idx = input.indexOf(keyword.toLowerCase());
        if (idx < 0) return false;
        int start = Math.max(0, idx - 10);
        String prefix = input.substring(start, idx);
        return NEGATION_WORDS.stream().anyMatch(prefix::contains);
    }

    private List<String> parseKeywords(String json) {
        if (json == null || json.isBlank() || "[]".equals(json)) return List.of();
        try {
            com.fasterxml.jackson.databind.ObjectMapper mapper = new com.fasterxml.jackson.databind.ObjectMapper();
            return mapper.readValue(json,
                    new com.fasterxml.jackson.core.type.TypeReference<List<String>>() {});
        } catch (Exception e) {
            return List.of();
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
}
