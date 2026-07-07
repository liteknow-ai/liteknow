package com.ailite.mcp.plugin.httpclient;

import com.ailite.mcp.plugin.api.McpPlugin;
import com.ailite.mcp.plugin.api.Result;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.lang.Nullable;

import java.util.*;

public class HttpClientPlugin implements McpPlugin {

    @Tool(description = "发送 HTTP 请求调用外部 REST API")
    public Result http_request(
            @ToolParam(description = "请求 URL") String url,
            @ToolParam(description = "HTTP 方法：GET/POST/PUT/DELETE") @Nullable String method,
            @ToolParam(description = "请求头，键值对") @Nullable Map<String, String> headers,
            @ToolParam(description = "请求体（JSON 对象）") @Nullable Object body,
            @ToolParam(description = "超时秒数") @Nullable Integer timeout) {
        // TODO: implement
        return Result.error("not implemented");
    }
}
