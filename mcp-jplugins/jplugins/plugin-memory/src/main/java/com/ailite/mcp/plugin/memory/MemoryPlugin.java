package com.ailite.mcp.plugin.memory;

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
import java.util.Map;

public class MemoryPlugin implements McpPlugin {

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

    @Tool(description = "搜索之前记住的信息。适合：回忆用户偏好、查看历史事实、查找之前讨论的内容。")
    public Result memory_read(
            @ToolParam(description = "搜索关键词，必填") String query,
            @ToolParam(description = "过滤类型：preference/fact/business_rule/空=全部") @Nullable String memoryType,
            @ToolParam(description = "最多返回条数，默认5") @Nullable Integer limit) {
        try {
            Map<String, Object> body = new HashMap<>();
            body.put("query", query);
            body.put("memoryType", memoryType != null ? memoryType : "");
            body.put("limit", limit != null ? limit : 5);
            return postInternal("/api/internal/tools/memory/read", body);
        } catch (Exception e) {
            return Result.error("memory_read 调用失败: " + e.getMessage());
        }
    }

    @Tool(description = "记住一个重要信息，供未来对话使用。适合：用户偏好、关键事实、业务规则。")
    public Result memory_write(
            @ToolParam(description = "要记住的内容") String content,
            @ToolParam(description = "记忆类型：preference/fact/business_rule") String memoryType,
            @ToolParam(description = "重要性 1-10，>=8 每次对话自动注入") @Nullable Integer importance) {
        try {
            Map<String, Object> body = new HashMap<>();
            body.put("content", content);
            body.put("memoryType", memoryType);
            body.put("importance", importance != null ? importance : 5);
            return postInternal("/api/internal/tools/memory/write", body);
        } catch (Exception e) {
            return Result.error("memory_write 调用失败: " + e.getMessage());
        }
    }

    @Tool(description = "搜索当前用户的历史对话记录，用于回答「上次提到的 XX 是什么」这类问题。")
    public Result session_search(
            @ToolParam(description = "搜索关键词，必填") String query,
            @ToolParam(description = "返回条数，默认5") @Nullable Integer limit) {
        try {
            Map<String, Object> body = new HashMap<>();
            body.put("query", query);
            body.put("limit", limit != null ? limit : 5);
            return postInternal("/api/internal/tools/session/search", body);
        } catch (Exception e) {
            return Result.error("session_search 调用失败: " + e.getMessage());
        }
    }

    private Result postInternal(String path, Map<String, Object> body) throws Exception {
        String json = objectMapper.writeValueAsString(body);
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(apiBaseUrl + path))
                .header("Content-Type", "application/json")
                .header("X-Internal-Token", internalToken)
                .timeout(Duration.ofSeconds(30))
                .POST(HttpRequest.BodyPublishers.ofString(json))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() == 200) {
            return objectMapper.readValue(response.body(), Result.class);
        }
        return Result.error("HTTP " + response.statusCode() + ": " + response.body());
    }
}
