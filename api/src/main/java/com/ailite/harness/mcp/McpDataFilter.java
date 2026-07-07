package com.ailite.harness.mcp;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * MCP 工具结果数据过滤器
 * <p>
 * 根据数据敏感级别对工具调用结果进行过滤处理，
 * 支持 PUBLIC（完全可见）/ AGGREGATED（仅聚合）/ SENSITIVE（脱敏）三级管控。
 */
@Slf4j
@Component
public class McpDataFilter {

    /**
     * 数据敏感级别
     */
    public enum DataLevel {
        /**
         * 公开数据 — 可完整返回，可发送到云端
         */
        PUBLIC,
        /**
         * 聚合数据 — 仅返回聚合统计（条数、汇总），不返回明细
         */
        AGGREGATED,
        /**
         * 敏感数据 — 不返回实际内容，仅提示已获取
         */
        SENSITIVE
    }

    // 默认的敏感字段名模式
    private static final List<Pattern> DEFAULT_SENSITIVE_PATTERNS = List.of(
            Pattern.compile("(?i).*(password|pwd|secret|token|api_key|apikey|auth|credential).*"),
            Pattern.compile("(?i).*(id_card|idcard|ssn|phone|mobile|email|bank_card).*")
    );

    // 默认的聚合字段名模式（只保留以下类型字段用于聚合展示）
    private static final List<Pattern> AGGREGATE_ALLOWED_PATTERNS = List.of(
            Pattern.compile("(?i).*(count|total|sum|avg|average|max|min|rate|ratio|percent).*"),
            Pattern.compile("(?i).*(name|id|key|type|status|date|time).*")
    );

    private final List<Pattern> sensitivePatterns;
    private final List<Pattern> aggregatePatterns;

    public McpDataFilter() {
        this.sensitivePatterns = DEFAULT_SENSITIVE_PATTERNS;
        this.aggregatePatterns = AGGREGATE_ALLOWED_PATTERNS;
    }

    public McpDataFilter(List<Pattern> sensitivePatterns, List<Pattern> aggregatePatterns) {
        this.sensitivePatterns = sensitivePatterns;
        this.aggregatePatterns = aggregatePatterns;
    }

    /**
     * 过滤工具调用结果
     *
     * @param toolResult 原始工具结果（JSON 字符串）
     * @param level      数据敏感级别
     * @return 过滤后的结果
     */
    public String filterResult(String toolResult, DataLevel level) {
        if (toolResult == null || toolResult.isEmpty()) return toolResult;
        if (level == null) level = DataLevel.PUBLIC;

        return switch (level) {
            case PUBLIC -> toolResult;
            case AGGREGATED -> aggregateResult(toolResult);
            case SENSITIVE -> sensitiveResult(toolResult);
        };
    }

    /**
     * 聚合模式：尝试统计行数/条目数，替换明细数据
     */
    private String aggregateResult(String toolResult) {
        try {
            Object parsed = JSON.parse(toolResult);

            if (parsed instanceof JSONArray) {
                JSONArray arr = (JSONArray) parsed;
                JSONObject summary = new JSONObject();
                summary.put("total_count", arr.size());
                summary.put("displayed", "由于数据敏感性，仅展示统计数量");
                return summary.toJSONString();
            }

            if (parsed instanceof JSONObject) {
                JSONObject obj = (JSONObject) parsed;
                JSONObject filtered = new JSONObject();

                for (String key : obj.keySet()) {
                    Object value = obj.get(key);

                    // 数组字段 → 聚合为数量
                    if (value instanceof JSONArray || value instanceof List) {
                        int size = value instanceof JSONArray
                                ? ((JSONArray) value).size()
                                : ((List<?>) value).size();
                        filtered.put(key + "_count", size);
                        continue;
                    }

                    // 嵌套对象 → 递归聚合
                    if (value instanceof JSONObject || value instanceof Map) {
                        String nestedJson = value instanceof JSONObject
                                ? ((JSONObject) value).toJSONString()
                                : JSON.toJSONString(value);
                        String aggregated = aggregateResult(nestedJson);
                        try {
                            filtered.put(key, JSON.parseObject(aggregated));
                        } catch (Exception e) {
                            filtered.put(key, aggregated);
                        }
                        continue;
                    }

                    // 基本类型字段 → 仅保留白名单字段
                    if (isAggregateAllowed(key)) {
                        filtered.put(key, value);
                    }
                }

                return filtered.toJSONString();
            }

            // 基本类型直接返回
            return toolResult;

        } catch (Exception e) {
            log.warn("聚合处理失败，返回原始结果: {}", e.getMessage());
            return toolResult;
        }
    }

    /**
     * 敏感模式：替换所有数据为提示信息
     */
    private String sensitiveResult(String toolResult) {
        try {
            Object parsed = JSON.parse(toolResult);

            if (parsed instanceof JSONArray) {
                JSONArray arr = (JSONArray) parsed;
                return JSON.toJSONString(Map.of(
                        "total_count", arr.size(),
                        "message", "【敏感数据，已获取相关信息】"
                ));
            }

            if (parsed instanceof JSONObject) {
                JSONObject obj = (JSONObject) parsed;
                JSONObject result = new JSONObject();
                result.put("message", "【敏感数据，已获取相关信息】");

                // 只保留 count/total 等统计数据
                for (String key : obj.keySet()) {
                    Object value = obj.get(key);
                    if (isNumeric(value)) {
                        result.put(key, value);
                    }
                }

                return result.toJSONString();
            }

            return "【敏感数据，已获取相关信息】";

        } catch (Exception e) {
            log.warn("敏感数据过滤失败: {}", e.getMessage());
            return "【敏感数据，已获取相关信息】";
        }
    }

    /**
     * 判断字段名是否为聚合白名单字段
     */
    private boolean isAggregateAllowed(String fieldName) {
        return aggregatePatterns.stream().anyMatch(p -> p.matcher(fieldName).matches());
    }

    /**
     * 判断字段名是否为敏感字段
     */
    public boolean isSensitiveField(String fieldName) {
        return sensitivePatterns.stream().anyMatch(p -> p.matcher(fieldName).matches());
    }

    /**
     * 判断值是否为数字类型
     */
    private boolean isNumeric(Object value) {
        return value instanceof Number;
    }
}
