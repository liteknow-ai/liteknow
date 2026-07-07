package com.ailite.harness.tools;

import com.ailite.dto.SearchHit;
import com.ailite.dto.SearchResponse;
import com.ailite.service.client.AiRagService;
import io.agentscope.core.agent.RuntimeContext;
import io.agentscope.core.tool.Tool;
import io.agentscope.core.tool.ToolParam;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * agent.core.knowledge.retrieve — 对 Agent 绑定知识库做检索。
 */
@Slf4j
@Component
public class KnowledgeRetrieveTool {

    private final AiRagService aiRagService;

    public KnowledgeRetrieveTool(AiRagService aiRagService) {
        this.aiRagService = aiRagService;
    }

    @Tool(
            name = "kb_search",
            description = "搜索企业知识库，获取业务政策、制度规范、流程说明、操作手册等内容。",
            readOnly = true)
    public String knowledgeRetrieve(
            RuntimeContext runtimeContext,
            @ToolParam(name = "query", description = "搜索关键词") String query,
            @ToolParam(name = "kbIds", description = "知识库 ID 列表；为空时自动搜索 Agent 绑定的所有知识库",
                    required = false) List<Long> kbIds,
            @ToolParam(name = "topK", description = "每个知识库返回的最大结果数，默认 5",
                    required = false) Integer topK) {

        if (query == null || query.isBlank()) {
            return "错误: 缺少搜索关键词";
        }

        int k = topK != null ? topK : 5;

        if (kbIds == null || kbIds.isEmpty()) {
            // 从 RuntimeContext 获取 Agent 绑定的知识库 ID
            Object ctxKbIds = runtimeContext.get("kbIds");
            if (ctxKbIds instanceof List<?> rawList && !rawList.isEmpty()) {
                kbIds = rawList.stream()
                        .filter(Number.class::isInstance)
                        .map(n -> ((Number) n).longValue())
                        .toList();
            }
        }

        if (kbIds == null || kbIds.isEmpty()) {
            return "未配置知识库，请先绑定知识库后再检索";
        }

        List<String> allContexts = new ArrayList<>();
        for (Long kbId : kbIds) {
            try {
                SearchResponse resp = aiRagService.searchKnowledge(query, kbId, k);
                if (resp != null && resp.results() != null) {
                    resp.results().stream()
                            .map(SearchHit::content)
                            .filter(c -> c != null && !c.isBlank())
                            .forEach(allContexts::add);
                }
            } catch (Exception e) {
                log.warn("知识库 {} 检索失败: {}", kbId, e.getMessage());
            }
        }

        if (allContexts.isEmpty()) {
            return "知识库检索无结果";
        }

        log.debug("知识检索完成: query={}, kbIds={}, hits={}", query, kbIds, allContexts.size());
        return String.join("\n\n---\n\n", allContexts);
    }
}
