package com.ailite.harness.intent.repository;

import com.ailite.harness.intent.config.IntentProperties;
import com.ailite.mapper.IntentScenarioMapper;
import com.ailite.model.entity.intent.IntentScenario;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Repository;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

/**
 * 场景定义仓库 — 从 DB 加载场景定义并提供内存缓存。
 * <p>
 * 支持热刷新：调用 refresh() 或监听 ScenarioChangeEvent。
 */
@Slf4j
@Repository
@RequiredArgsConstructor
public class ScenarioRepository {

    private final IntentScenarioMapper scenarioMapper;
    private final IntentProperties intentProperties;
    private final ObjectMapper objectMapper = new ObjectMapper();

    /** 全量场景缓存：scenario → IntentScenario */
    private volatile Map<String, IntentScenario> scenarioCache = Map.of();

    /** 按 domain 分组的场景列表 */
    private volatile Map<String, List<IntentScenario>> domainIndex = Map.of();

    /** 编译后的 MUST 关键词索引：keyword → 匹配的 scenario 列表 */
    private volatile Map<String, List<String>> mustKeywordIndex = Map.of();

    /** 编译后的 SHOULD 关键词索引 */
    private volatile Map<String, List<String>> shouldKeywordIndex = Map.of();

    /** 编译后的 EXCLUDE 关键词索引 */
    private volatile Map<String, List<String>> excludeKeywordIndex = Map.of();

    @PostConstruct
    public void init() {
        refresh();
    }

    /**
     * 从 DB 重新加载所有已发布场景。
     */
    public void refresh() {
        List<IntentScenario> scenarios = scenarioMapper.selectList(
                new LambdaQueryWrapper<IntentScenario>()
                        .eq(IntentScenario::getState, "published"));

        Map<String, IntentScenario> cache = new ConcurrentHashMap<>();
        Map<String, List<IntentScenario>> domainIdx = new ConcurrentHashMap<>();
        Map<String, List<String>> mustIdx = new ConcurrentHashMap<>();
        Map<String, List<String>> shouldIdx = new ConcurrentHashMap<>();
        Map<String, List<String>> excludeIdx = new ConcurrentHashMap<>();

        for (IntentScenario s : scenarios) {
            cache.put(s.getScenario(), s);
            domainIdx.computeIfAbsent(s.getDomain(), k -> new ArrayList<>()).add(s);

            // 编译关键词
            List<String> must = parseJsonArray(s.getKeywordsMust());
            for (String kw : must) {
                mustIdx.computeIfAbsent(kw.toLowerCase(), k -> new ArrayList<>()).add(s.getScenario());
            }
            List<String> should = parseJsonArray(s.getKeywordsShould());
            for (String kw : should) {
                shouldIdx.computeIfAbsent(kw.toLowerCase(), k -> new ArrayList<>()).add(s.getScenario());
            }
            List<String> exclude = parseJsonArray(s.getKeywordsExclude());
            for (String kw : exclude) {
                excludeIdx.computeIfAbsent(kw.toLowerCase(), k -> new ArrayList<>()).add(s.getScenario());
            }
        }

        this.scenarioCache = Collections.unmodifiableMap(cache);
        this.domainIndex = domainIdx.entrySet().stream()
                .collect(Collectors.toUnmodifiableMap(Map.Entry::getKey, e -> Collections.unmodifiableList(e.getValue())));
        this.mustKeywordIndex = mustIdx.entrySet().stream()
                .collect(Collectors.toUnmodifiableMap(Map.Entry::getKey, e -> Collections.unmodifiableList(e.getValue())));
        this.shouldKeywordIndex = shouldIdx.entrySet().stream()
                .collect(Collectors.toUnmodifiableMap(Map.Entry::getKey, e -> Collections.unmodifiableList(e.getValue())));
        this.excludeKeywordIndex = excludeIdx.entrySet().stream()
                .collect(Collectors.toUnmodifiableMap(Map.Entry::getKey, e -> Collections.unmodifiableList(e.getValue())));

        log.info("场景仓库已刷新: scenarios={}, domains={}", cache.size(), domainIdx.size());
    }

    /**
     * 按 scenario 编码查找。
     */
    public IntentScenario getByScenario(String scenario) {
        return scenarioCache.get(scenario);
    }

    /**
     * 按 domain 查找所有场景。
     */
    public List<IntentScenario> getByDomain(String domain) {
        return domainIndex.getOrDefault(domain, List.of());
    }

    /**
     * 获取所有已发布场景。
     */
    public Collection<IntentScenario> getAll() {
        return scenarioCache.values();
    }

    /**
     * 获取所有 domain 列表。
     */
    public Set<String> getDomains() {
        return domainIndex.keySet();
    }

    /**
     * 通过 MUST 关键词找到匹配的 scenario。
     */
    public List<String> findScenariosByMustKeyword(String keyword) {
        return mustKeywordIndex.getOrDefault(keyword.toLowerCase(), List.of());
    }

    /**
     * 通过 SHOULD 关键词找到匹配的 scenario。
     */
    public List<String> findScenariosByShouldKeyword(String keyword) {
        return shouldKeywordIndex.getOrDefault(keyword.toLowerCase(), List.of());
    }

    /**
     * 检查关键词是否被 EXCLUDE 列表覆盖。
     */
    public boolean isExcluded(String keyword) {
        return excludeKeywordIndex.containsKey(keyword.toLowerCase());
    }

    /**
     * 获取所有 MUST 关键词。
     */
    public Set<String> getAllMustKeywords() {
        return mustKeywordIndex.keySet();
    }

    public boolean isEnabled() {
        return intentProperties.isEnabled();
    }

    // ========== 辅助方法 ==========

    private List<String> parseJsonArray(String json) {
        if (json == null || json.isBlank() || "[]".equals(json)) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<List<String>>() {});
        } catch (Exception e) {
            log.warn("解析关键词JSON失败: {}", e.getMessage());
            return List.of();
        }
    }
}
