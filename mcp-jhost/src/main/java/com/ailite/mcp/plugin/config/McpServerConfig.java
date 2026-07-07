package com.ailite.mcp.plugin.config;

import com.ailite.mcp.plugin.manager.DynamicToolRegistry;
import com.ailite.mcp.plugin.manager.ToolListChangedEvent;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.modelcontextprotocol.json.jackson2.JacksonMcpJsonMapper;
import io.modelcontextprotocol.server.McpServer;
import io.modelcontextprotocol.server.McpServerFeatures;
import io.modelcontextprotocol.server.McpSyncServer;
import io.modelcontextprotocol.server.transport.HttpServletStreamableServerTransportProvider;
import io.modelcontextprotocol.spec.McpSchema;
import jakarta.servlet.http.HttpServlet;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.mcp.McpToolUtils;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.boot.web.servlet.ServletRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.event.EventListener;

import java.util.List;

/**
 * MCP Server 配置 — Streamable HTTP 传输。
 * <p>
 * 从 DynamicToolRegistry 获取已注册的 ToolCallback，
 * 转换为 MCP 协议规范的 SyncToolSpecification 供 McpSyncServer 使用。
 * 通过 {@link HttpServletStreamableServerTransportProvider} 以 Streamable HTTP 协议对外提供服务。
 */
@Configuration
public class McpServerConfig {

    private static final Logger log = LoggerFactory.getLogger(McpServerConfig.class);

    @Bean
    public HttpServletStreamableServerTransportProvider transportProvider(ObjectMapper objectMapper) {
        return HttpServletStreamableServerTransportProvider.builder()
                .jsonMapper(new JacksonMcpJsonMapper(objectMapper))
                .build();
    }

    /**
     * 将 HttpServletStreamableServerTransportProvider 注册为 Servlet，
     * 使其在 /mcp/* 路径上接收 MCP Streamable HTTP 请求。
     */
    @Bean
    public ServletRegistrationBean<HttpServlet> mcpServletRegistration(
            HttpServletStreamableServerTransportProvider transportProvider) {
        return new ServletRegistrationBean<>(transportProvider, "/mcp/*");
    }

        /** 持有 McpSyncServer 引用，用于运行时动态增减工具 */
    private McpSyncServer mcpSyncServer;
    private final DynamicToolRegistry registry;

    public McpServerConfig(DynamicToolRegistry registry) {
        this.registry = registry;
    }

    @Bean
    public McpSyncServer mcpSyncServer(HttpServletStreamableServerTransportProvider transport,
                                       DynamicToolRegistry registry) {
        var serverInfo = new McpSchema.Implementation("liteknow-mcp-jhost", "1.0.0");
        var toolSpecs = buildToolSpecifications(registry.getAllTools());

        this.mcpSyncServer = McpServer.sync(transport)
                .serverInfo(serverInfo)
                .tools(toolSpecs)
                .capabilities(McpSchema.ServerCapabilities.builder()
                        .tools(true)
                        .build())
                .build();

        log.info("MCP Streamable HTTP Server started at /mcp/* with {} tools", toolSpecs.size());
        return this.mcpSyncServer;
    }

    /**
     * 当插件安装/卸载/实例注册时，热刷新 McpSyncServer 的工具列表。
     * 利用 MCP SDK 的 addTool/removeTool 动态调整，无需重启服务。
     */
    @EventListener
    public void onToolListChanged(ToolListChangedEvent event) {
        if (mcpSyncServer == null) return;

        // 用注册表中的 ownerId:toolName 唯一键直接重建
        var allTools = registry.getAllTools();

        // 移除不再存在的工具
        var currentTools = mcpSyncServer.listTools().stream()
                .map(McpSchema.Tool::name)
                .collect(java.util.stream.Collectors.toSet());
        var newToolNames = allTools.stream()
                .map(cb -> cb.getToolDefinition().name())
                .collect(java.util.stream.Collectors.toSet());
        for (String name : currentTools) {
            if (!newToolNames.contains(name)) {
                mcpSyncServer.removeTool(name);
            }
        }

        // 添加新增或变更的工具
        for (ToolCallback cb : allTools) {
            String name = cb.getToolDefinition().name();
            if (!currentTools.contains(name)) {
                mcpSyncServer.addTool(McpToolUtils.toSyncToolSpecification(cb));
            }
        }

        mcpSyncServer.notifyToolsListChanged();
        log.info("MCP 工具列表已刷新，当前 {} 个工具", allTools.size());
    }

    private List<McpServerFeatures.SyncToolSpecification> buildToolSpecifications(
            List<ToolCallback> callbacks) {
        if (callbacks == null || callbacks.isEmpty()) return List.of();
        return McpToolUtils.toSyncToolSpecification(callbacks);
    }
}
