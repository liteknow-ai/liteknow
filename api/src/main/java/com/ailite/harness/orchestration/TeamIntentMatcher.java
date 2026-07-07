package com.ailite.harness.orchestration;

import com.ailite.harness.intent.IntentClassifier;
import com.ailite.harness.intent.IntentResult;
import jakarta.annotation.PostConstruct;
import lombok.Setter;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 团队意图匹配器：基于可配置关键词 + IntentClassifier 将用户意图匹配到预置模板。
 * <p>
 * 关键词从 application.yml 的 ailite.orchestration.team-intent 加载，支持运行时热配置。
 * 当 IntentClassifier 的置信度 ≥ 0.5 时，优先使用 IntentResult 的 domain/scenario 匹配。
 */
@Slf4j
@Component
@ConfigurationProperties(prefix = "ailite.orchestration.team-intent")
public class TeamIntentMatcher {

    /** 从 YAML 注入：category → 逗号分隔的关键词列表 */
    @Setter
    private Map<String, String> categories = new LinkedHashMap<>();

    /** 编译后的关键词映射：category → keyword[] */
    private Map<String, String[]> compiled = Collections.emptyMap();

    private final IntentClassifier intentClassifier;

    public TeamIntentMatcher(IntentClassifier intentClassifier) {
        this.intentClassifier = intentClassifier;
    }

    @PostConstruct
    public void init() {
        Map<String, String[]> map = new LinkedHashMap<>();
        for (var entry : categories.entrySet()) {
            String[] keywords = entry.getValue().split(",");
            for (int i = 0; i < keywords.length; i++) {
                keywords[i] = keywords[i].trim();
            }
            map.put(entry.getKey(), keywords);
        }
        this.compiled = Collections.unmodifiableMap(map);
        log.info("团队意图匹配器已加载: categories={}", compiled.keySet());
    }

    /**
     * 匹配用户意图对应的模板分类（使用 IntentClassifier）。
     *
     * @param userInput 用户输入
     * @param sessionId 会话 ID
     * @return 匹配的模板分类（无匹配返回 "qa"）
     */
    public String match(String userInput, String sessionId) {
        // 使用 IntentClassifier 识别意图
        IntentResult intent = intentClassifier.classify(userInput, sessionId);
        return match(intent, userInput);
    }

    /**
     * 匹配用户意图对应的模板分类（使用已识别的 IntentResult）。
     *
     * @param intent    意图分类结果
     * @param userInput 原始用户输入（fallback 关键词匹配用）
     * @return 匹配的模板分类（无匹配返回 "qa"）
     */
    public String match(IntentResult intent, String userInput) {
        // 高置信度意图 → 按 scenario 匹配
        if (intent != null && intent.getConfidence() >= 0.6) {
            String scenarioCategory = mapScenarioToCategory(intent.getScenario());
            if (scenarioCategory != null) {
                log.debug("意图匹配: scenario={} → category={}", intent.getScenario(), scenarioCategory);
                return scenarioCategory;
            }

            // 按 domain 匹配
            String domainCategory = mapDomainToCategory(intent.getDomain());
            if (domainCategory != null) {
                log.debug("意图匹配: domain={} → category={}", intent.getDomain(), domainCategory);
                return domainCategory;
            }
        }

        // 低置信度或意图为 null → fallback 到关键词匹配
        return fallbackKeywordMatch(userInput);
    }

    /**
     * 纯关键词匹配（原始 fallback）。
     */
    private String fallbackKeywordMatch(String userInput) {
        if (userInput == null || userInput.isBlank()) return "qa";

        String lower = userInput.toLowerCase();

        for (var entry : compiled.entrySet()) {
            for (String keyword : entry.getValue()) {
                if (lower.contains(keyword)) {
                    log.debug("关键词匹配: category={}, keyword={}", entry.getKey(), keyword);
                    return entry.getKey();
                }
            }
        }

        return "qa";
    }

    /**
     * 将 scenario 映射到模板分类。
     */
    private String mapScenarioToCategory(String scenario) {
        if (scenario == null) return null;
        return switch (scenario) {
            case "bid_review", "contract_review" -> "analysis";
            case "report_gen", "meeting_minutes" -> "creative";
            case "sql_query", "trend_analysis", "anomaly_detect" -> "analysis";
            case "doc_parse", "doc_convert" -> "coding";
            case "faq_query", "policy_query", "kb_search" -> "qa";
            default -> null;
        };
    }

    /**
     * 将 domain 映射到模板分类。
     */
    private String mapDomainToCategory(String domain) {
        if (domain == null) return null;
        return switch (domain) {
            case "document", "data_analysis" -> "analysis";
            case "knowledge" -> "qa";
            case "communication" -> "qa";
            case "system" -> "coding";
            default -> null;
        };
    }

    // ========== 向后兼容方法 ==========

    /**
     * 纯关键词匹配（不依赖 IntentClassifier）。
     * 保留向后兼容。
     */
    public String match(String userInput) {
        return match(userInput, null);
    }

    /**
     * 获取所有支持的分类。
     */
    public String[] getCategories() {
        return compiled.keySet().toArray(new String[0]);
    }
}
