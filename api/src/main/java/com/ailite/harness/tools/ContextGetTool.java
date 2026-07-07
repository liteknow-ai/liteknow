package com.ailite.harness.tools;

import io.agentscope.core.agent.RuntimeContext;
import io.agentscope.core.tool.Tool;
import io.agentscope.core.tool.ToolParam;
import org.springframework.stereotype.Component;

/**
 * agent.core.context.get — 获取当前运行上下文摘要。
 */
@Component
public class ContextGetTool {

    @Tool(
            name = "context_get",
            description = "获取当前运行上下文摘要，例如 agentId、tenantId、运行模式、可用能力",
            readOnly = true)
    public String contextGet(
            RuntimeContext runtimeContext,
            @ToolParam(name = "detail", description = "basic 返回基本信息，full 返回完整上下文",
                    required = false) String detail) {

        StringBuilder sb = new StringBuilder();
        sb.append("当前运行上下文：\n");
        sb.append("- Agent ID: ").append(runtimeContext != null ? runtimeContext.get("agentId") : "N/A").append("\n");
        sb.append("- User ID: ").append(runtimeContext != null ? runtimeContext.getUserId() : "N/A").append("\n");
        sb.append("- Session ID: ").append(runtimeContext != null ? runtimeContext.getSessionId() : "N/A").append("\n");
        sb.append("- 运行模式: chat\n");

        return sb.toString();
    }
}
