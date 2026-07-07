package com.ailite.harness.intent;

import com.ailite.harness.intent.config.IntentProperties;
import com.ailite.harness.intent.repository.ScenarioRepository;
import com.ailite.model.entity.intent.IntentScenario;
import com.ailite.service.client.AiService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Phase 2: 向量相似度分类器。
 * <p>
 * 通过调用向量模型计算语义相似度匹配场景。
 * 每个场景有若干示例 query → embedding 均值 → 场景中心向量。
 * 新输入转为向量后，计算与所有场景中心向量的余弦相似度。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class EmbeddingClassifier {

    private final AiService aiServiceClient;
    private final ScenarioRepository scenarioRepository;
    private final IntentProperties intentProperties;
    private final ObjectMapper objectMapper = new ObjectMapper();

    /** 场景中心向量索引：scenario → float[] 中心向量 */
    private volatile Map<String, float[]> centerVectorIndex = Map.of();

    /** 上次重建时间 */
    private volatile long lastRebuildTime = 0;

    @PostConstruct
    public void init() {
        if (intentProperties.getEmbedding().isEnabled()) {
            rebuildIndex();
        }
    }

    /**
     * 重建向量索引 — 从仓库加载所有场景的 example_queries，
     * 调用 embedding 模型生成中心向量。
     */
    public synchronized void rebuildIndex() {
        if (!intentProperties.getEmbedding().isEnabled()) {
            log.info("Embedding 分类器未启用，跳过索引重建");
            return;
        }

        Collection<IntentScenario> scenarios = scenarioRepository.getAll();
        Map<String, float[]> index = new ConcurrentHashMap<>();

        for (IntentScenario s : scenarios) {
            List<String> examples = parseExampleQueries(s.getExampleQueries());
            if (examples.isEmpty()) continue;

            try {
                List<float[]> vectors = aiServiceClient.embedTexts(examples);
                if (vectors == null || vectors.isEmpty()) continue;

                // 计算均值向量
                float[] center = new float[vectors.get(0).length];
                for (float[] vec : vectors) {
                    for (int i = 0; i < vec.length; i++) {
                        center[i] += vec[i];
                    }
                }
                for (int i = 0; i < center.length; i++) {
                    center[i] /= vectors.size();
                }
                index.put(s.getScenario(), center);
            } catch (Exception e) {
                log.warn("场景向量计算失败: scenario={}", s.getScenario(), e);
            }
        }

        this.centerVectorIndex = Collections.unmodifiableMap(index);
        this.lastRebuildTime = System.currentTimeMillis();
        log.info("向量索引重建完成: scenarios={}, dimension={}",
                index.size(), index.values().stream().findFirst().map(v -> v.length).orElse(0));
    }

    /**
     * 基于向量相似度分类。
     *
     * @param input 用户输入
     * @return 匹配结果，无匹配返回 null
     */
    public IntentResult classify(String input) {
        if (!intentProperties.getEmbedding().isEnabled()) {
            return null;
        }
        if (input == null || input.isBlank()) return null;
        if (centerVectorIndex.isEmpty()) return null;

        long start = System.currentTimeMillis();

        try {
            // 1. 将输入转为向量
            List<float[]> inputVectors = aiServiceClient.embedTexts(List.of(input));
            if (inputVectors == null || inputVectors.isEmpty()) return null;
            float[] inputVec = inputVectors.get(0);
            if (inputVec.length == 0) return null;

            // 2. 计算与所有场景中心向量的余弦相似度
            String bestScenario = null;
            double bestScore = -1;

            for (var entry : centerVectorIndex.entrySet()) {
                double sim = cosineSimilarity(inputVec, entry.getValue());
                if (sim > bestScore) {
                    bestScore = sim;
                    bestScenario = entry.getKey();
                }
            }

            double threshold = intentProperties.getEmbedding().getThreshold();
            if (bestScenario == null || bestScore < threshold) {
                log.debug("Embedding 匹配未达标: best={}, score={}, threshold={}",
                        bestScenario, String.format("%.4f", bestScore), threshold);
                return null;
            }

            IntentScenario matched = scenarioRepository.getByScenario(bestScenario);
            if (matched == null) return null;

            log.debug("Embedding 匹配成功: scenario={}, score={}", bestScenario, String.format("%.4f", bestScore));
            return IntentResult.builder()
                    .domain(matched.getDomain())
                    .scenario(matched.getScenario())
                    .confidence(bestScore)
                    .action(resolveAction(matched.getDomain()))
                    .source("embedding")
                    .rawInput(input)
                    .elapsedMs(System.currentTimeMillis() - start)
                    .build();

        } catch (Exception e) {
            log.warn("Embedding 分类失败（非关键）: {}", e.getMessage());
            return null;
        }
    }

    // ========== 内部方法 ==========

    private double cosineSimilarity(float[] a, float[] b) {
        double dot = 0, normA = 0, normB = 0;
        int len = Math.min(a.length, b.length);
        for (int i = 0; i < len; i++) {
            dot += a[i] * b[i];
            normA += a[i] * a[i];
            normB += b[i] * b[i];
        }
        double denom = Math.sqrt(normA) * Math.sqrt(normB);
        return denom == 0 ? 0 : dot / denom;
    }

    private List<String> parseExampleQueries(String json) {
        if (json == null || json.isBlank() || "[]".equals(json)) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<List<String>>() {});
        } catch (Exception e) {
            log.warn("解析示例查询JSON失败: {}", e.getMessage());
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

    /** 仅用于测试/监控 */
    public Map<String, float[]> getCenterVectorIndex() {
        return centerVectorIndex;
    }

    public long getLastRebuildTime() {
        return lastRebuildTime;
    }
}
