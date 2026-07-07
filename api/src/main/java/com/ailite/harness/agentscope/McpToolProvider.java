package com.ailite.harness.agentscope;

import com.ailite.harness.mcp.McpToolEngine;
import com.ailite.harness.skill.SkillManager;
import com.ailite.harness.tools.LiteKnowAgentTool;
import com.alibaba.fastjson2.JSON;
import io.agentscope.core.tool.AgentTool;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * LiteKnow MCP 工具提供者 — 每次 Agent 构建时从 DB 加载最新工具列表。
 * <p>
 * 替代在 LiteKnowAgentFactory 中手动遍历 McpToolEngine.listAvailableTools()
 * 并逐条 registerAgentTool() 的硬编码方式。
 * 查询数据库启用状态 → 转为标准 AgentTool 对象返回。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class McpToolProvider {

    /** Agent Core 级别工具名集合（已作为 ToolBase 直接注册，不走 MCP） */
    private static final Set<String> CORE_TOOL_NAMES = Set.of(
            "kb_search",
            "context_get",
            "plan_create", "plan_update",
            "schedule_list", "schedule_stop"
    );

    private final McpToolEngine mcpToolEngine;
    private final SkillManager skillManager;

    /**
     * 加载指定 Agent 的可用 MCP 工具列表。
     * <p>
     * 查询数据库启用状态 → 反射实例化 MCP 工具类 → 转为标准 AgentTool 对象。
     *
     * @param agentId Agent ID
     * @return 可用工具列表
     */
    public List<AgentTool> loadAllAvailableTools(Long agentId) {
        List<McpToolEngine.McpToolVO> mcpTools = mcpToolEngine.listAvailableTools(agentId);
        List<AgentTool> tools = new ArrayList<>(mcpTools.size());

        for (McpToolEngine.McpToolVO vo : mcpTools) {
            String name = stripPrefix(vo.name());

            // 跳过 Agent Core 级别工具（已作为 ToolBase 直接注册，不走 MCP）
            if (CORE_TOOL_NAMES.contains(name)) {
                continue;
            }
            // 补充检查：system.core skill 中的工具也跳过
            if (skillManager.isSystemCoreTool(vo.id())) {
                continue;
            }
            Map<String, Object> schema = vo.inputSchema() != null
                    ? JSON.parseObject(vo.inputSchema())
                    : Map.of();

            tools.add(new LiteKnowAgentTool(
                    name,
                    vo.description() != null ? vo.description() : "",
                    schema,
                    mcpToolEngine,
                    agentId,
                    vo.serverId()));
        }

        log.debug("ToolProvider 加载完成: agentId={}, tools={}", agentId, tools.size());
        return tools;
    }

    /**
     * 去除 MCP 工具名的实例名前缀（如 "instance1.knowledge_retrieve" → "knowledge_retrieve"）。
     */
    private static String stripPrefix(String name) {
        if (name == null) return "";
        int dot = name.indexOf('.');
        if (dot > 0 && dot < name.length() - 1) {
            return name.substring(dot + 1);
        }
        return name;
    }
}
