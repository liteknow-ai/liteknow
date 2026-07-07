package com.ailite.harness.orchestration;

import com.ailite.harness.intent.config.IntentProperties;
import com.ailite.harness.mcp.McpToolEngine;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.*;
import java.util.stream.Collectors;

/**
 * ToolSearch 机制 — 允许 LLM 动态发现未预加载的工具。
 * <p>
 * 借鉴 Claude Code 的设计：工具定义不全部预加载，
 * LLM 通过 tool_search 按需搜索，返回 3-5 个最相关的工具。
 * <p>
 * 与意图识别互补——意图识别决定"大概是什么场景"预加载 Top 工具，
 * ToolSearch 兜底让 LLM 自行发现更多。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ToolSearchService {

    private final McpToolEngine mcpToolEngine;
    private final IntentProperties intentProperties;

    /**
     * 搜索工具。
     *
     * @param query   搜索关键词
     * @param agentId Agent ID（用于获取可用工具列表）
     * @return 匹配的工具列表（OpenAI format）
     */
    public List<Map<String, Object>> searchTools(String query, Long agentId) {
        if (!intentProperties.getToolSearch().isEnabled()) {
            return List.of();
        }

        String lower = query.toLowerCase();
        int maxResults = intentProperties.getToolSearch().getMaxResults();
        List<String> searchFields = intentProperties.getToolSearch().getSearchFields();

        // 获取 Agent 绑定的全部工具
        List<Map<String, Object>> allTools = mcpToolEngine.listAvailableToolsAsOpenAiFormat(agentId);

        // 评分
        List<ScoredTool> scored = new ArrayList<>();
        for (Map<String, Object> tool : allTools) {
            @SuppressWarnings("unchecked")
            Map<String, Object> func = (Map<String, Object>) tool.get("function");
            if (func == null) continue;

            String name = (String) func.getOrDefault("name", "");
            String description = (String) func.getOrDefault("description", "");
            Object params = func.get("parameters");

            int score = 0;
            for (String field : searchFields) {
                String text = switch (field) {
                    case "name" -> name;
                    case "description" -> description;
                    case "param_names" -> extractParamNames(params);
                    default -> "";
                };
                if (text.toLowerCase().contains(lower)) {
                    score += 10;
                } else {
                    // 部分匹配
                    for (String word : lower.split("\\s+")) {
                        if (text.toLowerCase().contains(word)) {
                            score += 3;
                        }
                    }
                }
            }

            if (score > 0) {
                scored.add(new ScoredTool(tool, score));
            }
        }

        // 按得分排序，取 Top N
        scored.sort((a, b) -> Integer.compare(b.score, a.score));
        return scored.stream()
                .limit(maxResults)
                .map(s -> s.tool)
                .collect(Collectors.toList());
    }

    /**
     * 从参数 schema 中提取参数名。
     */
    private String extractParamNames(Object params) {
        if (params == null) return "";
        if (params instanceof Map<?, ?> paramMap) {
            @SuppressWarnings("unchecked")
            Map<String, Object> properties = (Map<String, Object>) paramMap.get("properties");
            if (properties != null) {
                return String.join(" ", properties.keySet());
            }
        }
        return "";
    }

    /**
     * 获取 tool_search 工具的定义（注入到 LLM 的工具列表）。
     */
    public Map<String, Object> getToolSearchToolDef() {
        if (!intentProperties.getToolSearch().isEnabled()) return null;

        Map<String, Object> func = new LinkedHashMap<>();
        func.put("name", "tool_search");
        func.put("description", "搜索更多可用工具。当你需要当前工具列表中没有的工具时，"
                + "使用此工具搜索。输入自然语言描述你要做什么，返回最相关的工具。");

        Map<String, Object> params = new LinkedHashMap<>();
        params.put("type", "object");
        Map<String, Object> properties = new LinkedHashMap<>();
        properties.put("query", Map.of(
                "type", "string",
                "description", "要搜索的工具描述，如「需要发送邮件」"));

        params.put("properties", properties);
        params.put("required", List.of("query"));
        func.put("parameters", params);

        return Map.of("type", "function", "function", func);
    }

    private record ScoredTool(Map<String, Object> tool, int score) {}
}
