package com.ailite.harness.skill;

import com.ailite.mapper.McpMyToolMapper;
import com.ailite.model.entity.McpMyTool;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.stream.Collectors;

/**
 * 工具推荐器：基于关键词匹配推荐可用工具。
 * 当 Agent 需要的工具不在已绑定 Skill 中时，通过名称/描述匹配推荐。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ToolRecommender {

    private final McpMyToolMapper myToolMapper;

    /**
     * 根据关键词推荐可用工具（排除已绑定的工具 ID）。
     */
    public List<McpMyTool> recommend(String keyword, List<Long> excludeToolIds, int limit) {
        List<McpMyTool> allTools = myToolMapper.selectList(null);

        if (keyword == null || keyword.isBlank()) {
            return allTools.stream()
                    .filter(t -> !excludeToolIds.contains(t.getId()))
                    .limit(limit)
                    .collect(Collectors.toList());
        }

        String lower = keyword.toLowerCase();
        return allTools.stream()
                .filter(t -> !excludeToolIds.contains(t.getId()))
                .filter(t -> (t.getName() != null && t.getName().toLowerCase().contains(lower))
                        || (t.getDescription() != null && t.getDescription().toLowerCase().contains(lower)))
                .limit(limit)
                .collect(Collectors.toList());
    }

    /**
     * 根据 Agent 意图关键词推荐 Skill 中可用的未绑定工具。
     */
    public List<McpMyTool> recommendForAgent(Long agentId, String intentKeyword, List<Long> boundToolIds, int limit) {
        return recommend(intentKeyword, boundToolIds, limit);
    }
}
