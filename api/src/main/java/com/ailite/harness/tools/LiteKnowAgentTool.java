package com.ailite.harness.tools;

import com.ailite.harness.mcp.McpToolEngine;
import io.agentscope.core.message.TextBlock;
import io.agentscope.core.message.ToolResultBlock;
import io.agentscope.core.tool.AgentTool;
import io.agentscope.core.tool.ToolCallParam;
import lombok.extern.slf4j.Slf4j;
import reactor.core.publisher.Mono;

import java.util.List;
import java.util.Map;

/**
 * AgentScope AgentTool 实现 — 将 LiteKnow MCP/ Core 工具桥接到 AgentScope。
 * <p>
 * 每个 LiteKnowAgentTool 实例对应一个可用的 MCP 或 Core 工具，
 * 调用时委托给 McpToolEngine 执行。
 */
@Slf4j
public class LiteKnowAgentTool implements AgentTool {

    private final String name;
    private final String description;
    private final Map<String, Object> parameters;
    private final McpToolEngine mcpToolEngine;
    private final Long agentId;
    private final Long serverId;

    public LiteKnowAgentTool(String name, String description,
                             Map<String, Object> parameters,
                             McpToolEngine mcpToolEngine,
                             Long agentId, Long serverId) {
        this.name = name;
        this.description = description;
        this.parameters = parameters;
        this.mcpToolEngine = mcpToolEngine;
        this.agentId = agentId;
        this.serverId = serverId;
    }

    @Override
    public String getName() {
        return name;
    }

    @Override
    public String getDescription() {
        return description;
    }

    @Override
    public Map<String, Object> getParameters() {
        return parameters;
    }

    @Override
    public Mono<ToolResultBlock> callAsync(ToolCallParam param) {
        return Mono.fromCallable(() -> {
            Map<String, Object> args = param.getInput() != null
                    ? param.getInput() : Map.of();

            log.debug("AgentScope 工具调用: tool={}, agentId={}, args={}",
                    name, agentId, args);

            McpToolEngine.McpCallRequest request = new McpToolEngine.McpCallRequest(
                    serverId,
                    name,
                    args,
                    "agent",
                    String.valueOf(agentId),
                    null
            );

            long toolStart = System.currentTimeMillis();
            McpToolEngine.McpCallResult result = mcpToolEngine.callTool(request);
            long toolCost = System.currentTimeMillis() - toolStart;

            // 转换为 AgentScope ToolResultBlock
            String content;
            if (result.success()) {
                content = result.data() != null ? result.data() : "{}";
            } else {
                content = "错误: " + result.errorMessage();
            }
            log.info("AgentScope 工具调用完成: tool={}, agentId={}, success={}, cost={}ms, resultLen={}",
                    name, agentId, result.success(), toolCost, content.length());

            return ToolResultBlock.builder()
                    .id("tool_" + name)
                    .output(List.of(TextBlock.builder().text(content).build()))
                    .build();
        });
    }
}
