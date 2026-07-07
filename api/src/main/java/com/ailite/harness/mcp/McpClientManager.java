package com.ailite.harness.mcp;

import com.ailite.dto.TestConnectionResult;
import com.ailite.model.entity.McpServer;
import com.alibaba.fastjson2.JSON;
import io.agentscope.core.tool.mcp.McpClientBuilder;
import io.agentscope.core.tool.mcp.McpClientWrapper;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * MCP Client 连接管理器
 * <p>
 * 基于 AgentScope McpClientBuilder 构建 MCP 客户端连接，
 * 管理多个 MCP Server 的客户端连接生命周期，支持 stdio、SSE 和 Streamable HTTP 三种协议。
 */
@Slf4j
@Component
public class McpClientManager {

    private final Map<Long, McpClientWrapper> clientCache = new ConcurrentHashMap<>();

    /** 内部 MCP 通信令牌（pyhost/jhost 认证） */
    @Value("${ailite.mcp.internal-token}")
    private String internalToken;

    /**
     * 获取或创建 MCP 客户端连接
     */
    public McpClientWrapper getOrCreateClient(McpServer server) {
        return clientCache.computeIfAbsent(server.getId(), id -> {
            try {
                McpClientWrapper client = buildClient(server);
                client.initialize().block();
                log.info("MCP客户端已创建: serverId={}, name={}, transport={}",
                        id, server.getName(), server.getTransportType());
                return client;
            } catch (Exception e) {
                log.error("创建MCP客户端失败: serverId={}, name={}, url={}, transport={}",
                        id, server.getName(), server.getServerUrl(), server.getTransportType(), e);
                throw new RuntimeException("创建MCP客户端失败: " + e.getMessage()
                        + " [url=" + server.getServerUrl() + ", transport=" + server.getTransportType() + "]", e);
            }
        });
    }

    /**
     * 根据传输类型构建 MCP 客户端
     * <p>
     * 取值统一为 {@code stdio} / {@code sse} / {@code streamable_http}（MCP 规范名）。
     */
    private McpClientWrapper buildClient(McpServer server) {
        String type = server.getTransportType() != null ? server.getTransportType() : "sse";
        String clientName = "mcp-" + server.getId();
        return switch (type) {
            case "stdio" -> buildStdioClient(clientName, server);
            case "sse" -> buildSseClient(clientName, server);
            case "streamable_http" -> buildStreamableHttpClient(clientName, server);
            default -> throw new IllegalArgumentException("未知传输类型: " + type);
        };
    }

    /**
     * 构建 Streamable HTTP 客户端
     * <p>
     * AgentScope McpClientBuilder 内部通过 extractEndpoint() 将 URL 路径设为
     * SDK endpoint，覆盖缺省 /mcp 后缀，避免路径拼接错误。
     */
    private McpClientWrapper buildStreamableHttpClient(String name, McpServer server) {
        if (server.getServerUrl() == null || server.getServerUrl().isBlank()) {
            throw new IllegalArgumentException("Streamable HTTP传输类型需要配置服务地址");
        }
        var builder = McpClientBuilder.create(name)
                .streamableHttpTransport(server.getServerUrl())
                .timeout(Duration.ofMillis(
                        server.getTimeoutMs() != null ? server.getTimeoutMs() : 30000));
        applyAuth(builder, server);
        return builder.buildSync();
    }

    /**
     * 构建 SSE 客户端
     */
    private McpClientWrapper buildSseClient(String name, McpServer server) {
        if (server.getServerUrl() == null || server.getServerUrl().isBlank()) {
            throw new IllegalArgumentException("SSE传输类型需要配置服务地址");
        }
        var builder = McpClientBuilder.create(name)
                .sseTransport(server.getServerUrl())
                .timeout(Duration.ofMillis(
                        server.getTimeoutMs() != null ? server.getTimeoutMs() : 30000));
        applyAuth(builder, server);
        return builder.buildSync();
    }

    /**
     * 构建 stdio 客户端（本地子进程）
     */
    private McpClientWrapper buildStdioClient(String name, McpServer server) {
        if (server.getCommand() == null || server.getCommand().isBlank()) {
            throw new IllegalArgumentException("stdio传输类型需要配置启动命令");
        }

        String command;
        List<String> args;
        Map<String, String> env = parseJsonMap(server.getEnvVars());

        // Windows 上 ProcessBuilder 不继承用户 shell PATH，
        // 用 cmd /c 包装以正确解析 npx/uvx/pip 等命令
        if (isWindows()) {
            command = "cmd.exe";
            args = List.of("/c", server.getCommand().trim());
        } else {
            String[] parts = server.getCommand().trim().split("\\s+");
            command = parts[0];
            args = parts.length > 1
                    ? java.util.Arrays.asList(parts).subList(1, parts.length)
                    : List.of();
        }

        var builder = McpClientBuilder.create(name);
        if (env != null && !env.isEmpty()) {
            builder.stdioTransport(command, args, env);
        } else {
            builder.stdioTransport(command, args.toArray(new String[0]));
        }
        return builder
                .timeout(Duration.ofMillis(
                        server.getTimeoutMs() != null ? server.getTimeoutMs() : 30000))
                .buildSync();
    }

    private static boolean isWindows() {
        return System.getProperty("os.name").toLowerCase().contains("win");
    }

    // ==================== 认证配置 ====================

    /**
     * 统一为 HTTP Transport 配置认证请求头。
     * 内部系统服务自动注入 internal-token，外部服务使用 authConfig。
     */
    private void applyAuth(McpClientBuilder builder, McpServer server) {
        if (isInternalServer(server)) {
            if (internalToken != null && !internalToken.isBlank()) {
                builder.header("Authorization", "Bearer " + internalToken);
            }
            return;
        }
        applyExternalAuth(builder, server);
    }

    /**
     * 判断是否是系统内部 MCP Server（pyhost/jhost）。
     */
    private boolean isInternalServer(McpServer server) {
        return "system".equals(server.getSourceType())
                && ("java-host".equals(server.getSourceId()) || "python-host".equals(server.getSourceId()));
    }

    /**
     * 为 builder 配置外部服务的认证请求头。
     * 支持 bearer、api_key、basic、oauth2 四种类型。
     */
    private void applyExternalAuth(McpClientBuilder builder, McpServer server) {
        String authType = server.getAuthType();
        if (authType == null || "none".equals(authType)) return;

        try {
            Map<String, Object> config = parseAuthConfig(server.getAuthConfig());
            if (config == null) return;

            switch (authType) {
                case "bearer" -> {
                    String token = (String) config.get("token");
                    if (token != null && !token.isBlank()) {
                        builder.header("Authorization", "Bearer " + token);
                    }
                }
                case "api_key" -> {
                    String headerName = (String) config.getOrDefault("headerName", "X-Api-Key");
                    String apiKey = (String) config.get("apiKey");
                    if (apiKey != null && !apiKey.isBlank()) {
                        builder.header(headerName, apiKey);
                    }
                }
                case "basic" -> {
                    String username = (String) config.get("username");
                    String password = (String) config.get("password");
                    if (username != null && password != null) {
                        String encoded = Base64.getEncoder().encodeToString(
                                (username + ":" + password).getBytes(StandardCharsets.UTF_8));
                        builder.header("Authorization", "Basic " + encoded);
                    }
                }
                case "oauth2" -> {
                    String token = (String) config.get("accessToken");
                    if (token != null && !token.isBlank()) {
                        builder.header("Authorization", "Bearer " + token);
                    } else {
                        log.warn("OAuth2 configured but no accessToken for server: {}", server.getName());
                    }
                }
                default -> log.warn("Unsupported auth type: {} for server: {}", authType, server.getName());
            }
        } catch (Exception e) {
            log.warn("Failed to apply auth config for server: {}", server.getName(), e);
        }
    }

    /**
     * 解析 authConfig JSON 为 Map。
     */
    @SuppressWarnings("unchecked")
    private Map<String, Object> parseAuthConfig(String authConfig) {
        if (authConfig == null || authConfig.isBlank()) return null;
        try {
            return JSON.parseObject(authConfig, Map.class);
        } catch (Exception e) {
            log.warn("Failed to parse authConfig JSON: {}", e.getMessage());
            return null;
        }
    }

    /**
     * 解析 JSON 字符串为 {@code Map<String, String>}。
     */
    @SuppressWarnings("unchecked")
    private Map<String, String> parseJsonMap(String json) {
        if (json == null || json.isBlank()) return null;
        try {
            return JSON.parseObject(json, Map.class);
        } catch (Exception e) {
            log.warn("Failed to parse JSON map: {}", e.getMessage());
            return null;
        }
    }

    /**
     * 测试连接（无副作用）：构造临时客户端，initialize + listTools 后立即关闭，不入 cache。
     * 用于"测试连接"按钮——不写库，不依赖已存在的 server id。
     */
    public TestConnectionResult testConnection(McpServer server) {
        String name = server.getName() != null ? server.getName() : "(未命名)";
        McpClientWrapper client = null;
        try {
            client = buildClient(server);
            client.initialize().block();
            int toolCount = 0;
            try {
                toolCount = client.listTools().block().size();
            } catch (Exception ignore) {
                // 某些 server 不支持 listTools，忽略
            }
            log.info("MCP Server 测试连接成功: name={}, tools={}", name, toolCount);
            return new TestConnectionResult(true, "连接成功", toolCount, name);
        } catch (Exception e) {
            log.warn("MCP Server 测试连接失败: name={}, error={}", name, e.getMessage());
            return new TestConnectionResult(false, e.getMessage(), 0, name);
        } finally {
            if (client != null) {
                try {
                    client.close();
                } catch (Exception ignore) {
                }
            }
        }
    }

    /**
     * 销毁指定 Server 的客户端连接
     */
    public void destroyClient(Long serverId) {
        McpClientWrapper client = clientCache.remove(serverId);
        if (client != null) {
            try {
                client.close();
                log.info("MCP客户端已销毁: serverId={}", serverId);
            } catch (Exception e) {
                log.warn("关闭MCP客户端异常: serverId={}", serverId, e);
            }
        }
    }

    /**
     * 关闭所有客户端连接
     */
    @PreDestroy
    public void destroyAll() {
        clientCache.forEach((id, client) -> {
            try {
                client.close();
                log.info("MCP客户端已关闭: serverId={}", id);
            } catch (Exception e) {
                log.warn("关闭MCP客户端异常: serverId={}", id, e);
            }
        });
        clientCache.clear();
    }
}
