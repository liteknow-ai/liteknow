package com.ailite.harness.intent.repository;

import com.ailite.mapper.RetrievalRoutingMapper;
import com.ailite.model.entity.intent.RetrievalRouting;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Repository;

import java.util.*;
import java.util.stream.Collectors;

/**
 * 检索路由规则仓库 — 从 DB 加载路由规则并提供内存缓存。
 */
@Slf4j
@Repository
@RequiredArgsConstructor
public class RetrievalRoutingRepository {

    private final RetrievalRoutingMapper routingMapper;

    /** 全量规则缓存 */
    private volatile List<RetrievalRouting> allRules = List.of();

    /** 按 domain 分组的规则 */
    private volatile Map<String, List<RetrievalRouting>> domainRules = Map.of();

    @PostConstruct
    public void init() {
        refresh();
    }

    /**
     * 从 DB 重新加载。
     */
    public void refresh() {
        List<RetrievalRouting> rules = routingMapper.selectList(null);
        this.allRules = rules;

        Map<String, List<RetrievalRouting>> domainIdx = new LinkedHashMap<>();
        for (RetrievalRouting r : rules) {
            String state = r.getState();
            if (state == null || "published".equals(state)) {
                domainIdx.computeIfAbsent(r.getDomain(), k -> new ArrayList<>()).add(r);
            }
        }
        // 排序 priority
        domainIdx.forEach((k, list) -> list.sort(Comparator.comparingInt(
                r -> r.getPriority() != null ? r.getPriority() : 0)));

        this.domainRules = domainIdx.entrySet().stream()
                .collect(Collectors.toUnmodifiableMap(
                        Map.Entry::getKey, e -> Collections.unmodifiableList(e.getValue())));
        log.info("检索路由仓库已刷新: rules={}", rules.size());
    }

    /**
     * 根据 domain + scenario 查找最匹配的路由规则。
     */
    public RetrievalRouting findMatch(String domain, String scenario) {
        // 优先精确匹配 scenario
        List<RetrievalRouting> candidates = domainRules.getOrDefault(domain, List.of());
        for (RetrievalRouting r : candidates) {
            if (r.getScenario().equals(scenario)) {
                return r;
            }
        }
        // 其次匹配通配符 *
        for (RetrievalRouting r : candidates) {
            if ("*".equals(r.getScenario())) {
                return r;
            }
        }
        return null;
    }

    /**
     * 获取 domain 下的所有规则。
     */
    public List<RetrievalRouting> getByDomain(String domain) {
        return domainRules.getOrDefault(domain, List.of());
    }

    public List<RetrievalRouting> getAll() {
        return allRules;
    }
}
