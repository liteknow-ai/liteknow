package com.ailite.mcp.plugin.orchestration;

import com.ailite.mcp.plugin.api.McpPlugin;
import com.ailite.mcp.plugin.api.Result;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.lang.Nullable;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class OrchestrationPlugin implements McpPlugin {

    private String apiBaseUrl;
    private String internalToken;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Override
    public void init(Map<String, String> config) {
        this.apiBaseUrl = config.getOrDefault("api_base_url", "http://localhost:8080");
        this.internalToken = config.getOrDefault("internal_token", "");
    }

    @Tool(description = "将子任务委派给专门的子 Agent 处理。适合需要独立上下文的子任务。")
    public Result sub_agent(
            @ToolParam(description = "要委派的具体任务描述") String task,
            @ToolParam(description = "子 Agent 角色定义") String agentProfile,
            @ToolParam(description = "子 Agent 可用工具白名单") @Nullable List<String> tools,
            @ToolParam(description = "子 Agent 结果是否需要主 Agent 审核") @Nullable Boolean requiresReview) {
        try {
            Map<String, Object> body = new HashMap<>();
            body.put("task", task);
            body.put("agentProfile", agentProfile);
            body.put("tools", tools != null ? tools : List.of());
            body.put("requiresReview", requiresReview != null ? requiresReview : false);
            return postInternal("/api/internal/tools/agent/sub-agent", body);
        } catch (Exception e) {
            return Result.error("sub_agent 调用失败: " + e.getMessage());
        }
    }

    @SuppressWarnings("unchecked")
    @Tool(description = "调用指定名称的 MCP 工具。当需要调用某个具体工具时使用。")
    public Result call_mcp_tool(
            @ToolParam(description = "要调用的 MCP 工具名称") String toolName,
            @ToolParam(description = "工具参数") Map<String, Object> arguments) {
        try {
            Map<String, Object> body = new HashMap<>();
            body.put("toolName", toolName);
            body.put("arguments", arguments != null ? arguments : Map.of());
            return postInternal("/api/internal/tools/mcp/call", body);
        } catch (Exception e) {
            return Result.error("call_mcp_tool 调用失败: " + e.getMessage());
        }
    }

    @Tool(description = "触发并执行预定义的工作流模板。适合多步骤、多角色协作的复杂任务。")
    public Result run_workflow(
            @ToolParam(description = "工作流模板名称") String workflowName,
            @ToolParam(description = "任务输入描述") String input) {
        try {
            Map<String, Object> body = new HashMap<>();
            body.put("workflowName", workflowName);
            body.put("input", input);
            return postInternal("/api/internal/tools/workflow/run", body);
        } catch (Exception e) {
            return Result.error("run_workflow 调用失败: " + e.getMessage());
        }
    }

    private Result postInternal(String path, Map<String, Object> body) throws Exception {
        String json = objectMapper.writeValueAsString(body);
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(apiBaseUrl + path))
                .header("Content-Type", "application/json")
                .header("X-Internal-Token", internalToken)
                .timeout(Duration.ofSeconds(60))
                .POST(HttpRequest.BodyPublishers.ofString(json))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() == 200) {
            return objectMapper.readValue(response.body(), Result.class);
        }
        return Result.error("HTTP " + response.statusCode() + ": " + response.body());
    }
}
