package com.ailite.service.impl;

import com.ailite.common.ResultCode;
import com.ailite.common.exception.BusinessException;
import com.ailite.dto.TestConnectionResult;
import com.ailite.mapper.McpPluginInstanceMapper;
import com.ailite.mapper.McpPluginMapper;
import com.ailite.mapper.McpServerMapper;
import com.ailite.mapper.McpMyToolMapper;
import com.ailite.model.entity.McpPlugin;
import com.ailite.model.entity.McpPluginInstance;
import com.ailite.model.entity.McpServer;
import com.ailite.model.entity.McpMyTool;
import com.ailite.harness.mcp.McpClientManager;
import com.ailite.service.McpServerService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import com.alibaba.fastjson2.JSON;
import io.modelcontextprotocol.spec.McpSchema;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Slf4j
@Service
@RequiredArgsConstructor
public class McpServerServiceImpl extends ServiceImpl<McpServerMapper, McpServer> implements McpServerService {

    private final McpServerMapper serverMapper;
    private final McpMyToolMapper myToolMapper;
    private final McpPluginInstanceMapper instanceMapper;
    private final McpPluginMapper pluginMapper;
    private final McpClientManager clientManager;
    private final ObjectMapper objectMapper;

    @Value("${ailite.mcp.internal-token:}")
    private String internalToken;

    @Value("${ailite.callback.base-url:http://localhost:8080/api}")
    private String callbackBaseUrl;

    @Override
    public IPage<McpServer> getList(String keyword, String category, String status, Page<McpServer> page) {
        LambdaQueryWrapper<McpServer> wrapper = new LambdaQueryWrapper<>();
        if (keyword != null && !keyword.isBlank()) {
            wrapper.and(w -> w.like(McpServer::getName, keyword)
                    .or().like(McpServer::getDescription, keyword));
        }
        if (category != null && !category.isBlank()) {
            wrapper.eq(McpServer::getCategory, category);
        }
        if (status != null && !status.isBlank()) {
            wrapper.eq(McpServer::getStatus, status);
        }
        wrapper.orderByDesc(McpServer::getCreatedAt);
        return serverMapper.selectPage(page, wrapper);
    }

    @Override
    public McpServer create(McpServer server, Long userId) {
        // 同一用户下 MCP Server 名称唯一（mcp_server 表 (name, created_by) UNIQUE）
        Long existCount = serverMapper.selectCount(
                new LambdaQueryWrapper<McpServer>()
                        .eq(McpServer::getName, server.getName())
                        .eq(McpServer::getCreatedBy, userId));
        if (existCount != null && existCount > 0) {
            throw new BusinessException(com.ailite.common.ResultCode.DUPLICATE_NAME,
                    "MCP Server 名称已存在: " + server.getName());
        }
        server.setStatus("stopped");
        server.setCreatedBy(userId);
        serverMapper.insert(server);
        log.info("创建MCP Server: {} (type: {})", server.getName(), server.getTransportType());
        return server;
    }

    @Override
    public McpServer update(Long id, McpServer server) {
        McpServer existing = serverMapper.selectById(id);
        if (existing == null) {
            throw new BusinessException(com.ailite.common.ResultCode.NOT_FOUND, "mcp.server.notFound");
        }
        if (server.getName() != null) existing.setName(server.getName());
        if (server.getDescription() != null) existing.setDescription(server.getDescription());
        if (server.getTransportType() != null) existing.setTransportType(server.getTransportType());
        if (server.getCommand() != null) existing.setCommand(server.getCommand());
        if (server.getWorkingDir() != null) existing.setWorkingDir(server.getWorkingDir());
        if (server.getEnvVars() != null) existing.setEnvVars(server.getEnvVars());
        if (server.getServerUrl() != null) existing.setServerUrl(server.getServerUrl());
        if (server.getAuthType() != null) existing.setAuthType(server.getAuthType());
        if (server.getAuthConfig() != null) existing.setAuthConfig(server.getAuthConfig());
        if (server.getCategory() != null) existing.setCategory(server.getCategory());
        if (server.getRateLimit() != null) existing.setRateLimit(server.getRateLimit());
        if (server.getTimeoutMs() != null) existing.setTimeoutMs(server.getTimeoutMs());
        if (server.getRetryCount() != null) existing.setRetryCount(server.getRetryCount());
        if (server.getRetryInterval() != null) existing.setRetryInterval(server.getRetryInterval());
        if (server.getVisibility() != null) existing.setVisibility(server.getVisibility());
        if (server.getTags() != null) existing.setTags(server.getTags());
        if (server.getIcon() != null) existing.setIcon(server.getIcon());
        serverMapper.updateById(existing);
        // 配置变更后销毁旧连接
        clientManager.destroyClient(id);
        return existing;
    }

    @Override
    public void delete(Long id) {
        McpServer server = serverMapper.selectById(id);
        if (server == null) {
            throw new BusinessException(com.ailite.common.ResultCode.NOT_FOUND, "mcp.server.notFound");
        }
        if ("system".equals(server.getSourceType())) {
            throw new BusinessException(com.ailite.common.ResultCode.FAIL, "系统预置的 MCP Server 不允许删除");
        }
        clientManager.destroyClient(id);
        // 删除关联的工具
        myToolMapper.delete(new LambdaQueryWrapper<McpMyTool>().eq(McpMyTool::getServerId, id));
        serverMapper.deleteById(id);
        log.info("删除MCP Server: {}", server.getName());
    }

    @Override
    public McpServer getDetail(Long id) {
        McpServer server = serverMapper.selectById(id);
        if (server == null) {
            throw new BusinessException(com.ailite.common.ResultCode.NOT_FOUND, "mcp.server.notFound");
        }
        return server;
    }

    @Override
    public McpServer testConnection(Long id) {
        McpServer server = serverMapper.selectById(id);
        if (server == null) {
            throw new BusinessException(com.ailite.common.ResultCode.NOT_FOUND, "mcp.server.notFound");
        }
        try {
            var client = clientManager.getOrCreateClient(server);
            client.initialize().block();
            server.setStatus("running");
            server.setErrorMessage(null);
            log.info("MCP Server连接测试成功: {}", server.getName());
        } catch (Exception e) {
            log.error("MCP Server连接测试失败: {} - {}", server.getName(), e.getMessage());
            server.setStatus("error");
            server.setErrorMessage(e.getMessage());
        }
        serverMapper.updateById(server);
        return server;
    }

    @Override
    public TestConnectionResult testConnectionByConfig(McpServer config) {
        // 不查 DB、不写库：直接基于传入配置构造临时 client 测连通性
        return clientManager.testConnection(config);
    }

    @Override
    @Transactional
    public int syncTools(Long id) {
        McpServer server = serverMapper.selectById(id);
        if (server == null) {
            throw new BusinessException(com.ailite.common.ResultCode.NOT_FOUND, "mcp.server.notFound");
        }
        try {
            var client = clientManager.getOrCreateClient(server);
            List<McpSchema.Tool> tools = client.listTools().block();

            // 获取该 server 的所有实例
            List<McpPluginInstance> instances = instanceMapper.selectList(
                    new LambdaQueryWrapper<McpPluginInstance>()
                            .eq(McpPluginInstance::getServerId, id));

            // 检查是否有实例的预制工具缺失（如 jhost 重启后实例丢失）
            boolean needsReRegister = false;
            if (!instances.isEmpty()) {
                for (McpPluginInstance instance : instances) {
                    String prefix = instance.getId() + ".";
                    boolean hasMatch = tools.stream().anyMatch(t -> t.name().startsWith(prefix));
                    if (!hasMatch) {
                        needsReRegister = true;
                        break;
                    }
                }
            }

            // 如有缺失，尝试重新注册实例到宿主
            if (needsReRegister && !instances.isEmpty()) {
                log.info("检测到实例工具缺失，尝试重新注册 {} 个实例到宿主...", instances.size());
                for (McpPluginInstance instance : instances) {
                    reRegisterOnHost(instance);
                }
                // 重新获取工具列表（现在应包含 instanceId. 前缀的工具）
                tools = client.listTools().block();
                log.info("重新获取工具列表: {} 个", tools.size());
            }

            // 删除旧工具定义
            myToolMapper.delete(new LambdaQueryWrapper<McpMyTool>().eq(McpMyTool::getServerId, id));

            int totalInserted = 0;
            if (instances.isEmpty()) {
                // 无实例时只创建 server 级工具记录（兼容旧逻辑）
                for (McpSchema.Tool t : tools) {
                    McpMyTool tool = buildTool(t, id, null);
                    myToolMapper.insert(tool);
                    totalInserted++;
                }
            } else {
                // 工具名已带 ownerId: 前缀，为每个实例只匹配其拥有的工具
                for (McpPluginInstance instance : instances) {
                    String prefix = instance.getId() + ".";
                    for (McpSchema.Tool t : tools) {
                        if (t.name().startsWith(prefix)) {
                            McpMyTool tool = buildTool(t, id, instance.getId());
                            myToolMapper.insert(tool);
                            totalInserted++;
                        }
                    }
                }
            }

            server.setStatus("running");
            server.setErrorMessage(null);
            serverMapper.updateById(server);

            log.info("同步MCP Server工具: {} → {} 个工具（{} 个实例）", server.getName(), totalInserted, instances.size());
            return totalInserted;
        } catch (Exception e) {
            log.error("同步MCP Server工具失败: {} - {}", server.getName(), e.getMessage());
            server.setStatus("error");
            server.setErrorMessage(e.getMessage());
            serverMapper.updateById(server);
            String msg = e.getMessage();
            if (msg != null && (msg.contains("Connection refused") || msg.contains("connect refused") || msg.contains("Failed to initialize") || msg.contains("Connection reset"))) {
                throw new BusinessException(ResultCode.NETWORK_ERROR, "服务「" + server.getName() + "」未启动，请先启动服务");
            }
            throw new BusinessException(ResultCode.MCP_PLUGIN_ERROR, "同步「" + server.getName() + "」工具失败: " + e.getMessage());
        }
    }

    /**
     * 重新注册实例到远程宿主（jhost）。
     * 当 jhost 重启后实例丢失时自动调用。
     */
    private void reRegisterOnHost(McpPluginInstance instance) {
        try {
            McpPlugin plugin = pluginMapper.selectById(instance.getPluginId());
            if (plugin == null) {
                log.warn("重新注册实例失败: 插件不存在, instanceId={}", instance.getId());
                return;
            }

            String pluginKey = plugin.getPluginKey() != null && !plugin.getPluginKey().isBlank()
                    ? plugin.getPluginKey() : String.valueOf(plugin.getId());

            // 找到宿主 server 获取 URL
            String launchType = instance.getServerType() != null ? instance.getServerType() : "jar";
            McpServer host = findHostByLaunchType(launchType);
            if (host == null || host.getServerUrl() == null) {
                log.warn("重新注册实例失败: 未找到宿主, launchType={}", launchType);
                return;
            }

            // 解析 config
            Map<String, String> config = new LinkedHashMap<>();
            if (instance.getConfigJson() != null && !instance.getConfigJson().isBlank()) {
                try {
                    Map<String, String> parsed = objectMapper.readValue(
                            instance.getConfigJson(), new TypeReference<Map<String, String>>() {});
                    config.putAll(parsed);
                } catch (Exception e) {
                    log.warn("解析实例 configJson 失败: {}", e.getMessage());
                }
            }
            // 注入后端连接信息
            String baseUrl = callbackBaseUrl.replaceAll("/api$", "");
            config.putIfAbsent("backend_base_url", baseUrl);
            config.putIfAbsent("backend_internal_token", internalToken != null ? internalToken : "");

            var uri = new URI(host.getServerUrl() + "/api/plugins/instances");
            var requestPayload = new LinkedHashMap<String, Object>();
            requestPayload.put("instanceId", String.valueOf(instance.getId()));
            requestPayload.put("pluginKey", pluginKey);
            requestPayload.put("config", config);

            var requestBody = objectMapper.writeValueAsString(requestPayload);
            var requestBuilder = HttpRequest.newBuilder()
                    .uri(uri)
                    .header("Content-Type", "application/json");
            if (internalToken != null && !internalToken.isBlank()) {
                requestBuilder.header("Authorization", "Bearer " + internalToken);
            }

            HttpClient httpClient = HttpClient.newHttpClient();
            var response = httpClient.send(
                    requestBuilder.POST(HttpRequest.BodyPublishers.ofString(requestBody)).build(),
                    HttpResponse.BodyHandlers.ofString());
            log.info("重新注册实例响应: instanceId={}, status={}", instance.getId(), response.statusCode());
        } catch (Exception e) {
            log.warn("重新注册实例失败（跳过，不影响后续同步）: instanceId={}, error={}", instance.getId(), e.getMessage());
        }
    }

    private McpMyTool buildTool(McpSchema.Tool t, Long serverId, Long instanceId) {
        McpMyTool tool = new McpMyTool();
        tool.setServerId(serverId);
        tool.setInstanceId(instanceId);
        tool.setName(t.name());
        tool.setDescription(t.description());
        tool.setInputSchema(t.inputSchema() != null ? JSON.toJSONString(t.inputSchema()) : "{}");
        tool.setSourceType("self_registered");
        tool.setIsEnabled(1);
        return tool;
    }

    @Override
    public McpServer findHostByLaunchType(String launchType) {
        String sourceId = "python".equals(launchType) ? "python-host" : "java-host";
        McpServer host = lambdaQuery()
                .eq(McpServer::getSourceType, "system")
                .eq(McpServer::getSourceId, sourceId)
                .one();
        if (host == null) {
            log.warn("未找到系统 MCP 宿主: sourceId={}", sourceId);
        }
        return host;
    }

}
