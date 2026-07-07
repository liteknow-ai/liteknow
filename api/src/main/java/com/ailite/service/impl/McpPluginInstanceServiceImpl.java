package com.ailite.service.impl;

import com.ailite.mapper.McpMyToolMapper;
import com.ailite.mapper.McpPluginInstanceMapper;
import com.ailite.model.entity.McpAgentBinding;
import com.ailite.model.entity.McpPlugin;
import com.ailite.model.entity.McpPluginInstance;
import com.ailite.model.entity.McpMyTool;
import com.ailite.model.entity.McpServer;
import com.ailite.service.McpAgentBindingService;
import com.ailite.service.McpPluginInstanceService;
import com.ailite.service.McpPluginService;
import com.ailite.service.McpServerService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;

@Slf4j
@Service
public class McpPluginInstanceServiceImpl extends ServiceImpl<McpPluginInstanceMapper, McpPluginInstance> implements McpPluginInstanceService {

    private final McpPluginInstanceMapper instanceMapper;
    private final McpMyToolMapper myToolMapper;
    private final McpAgentBindingService bindingService;
    private final McpPluginService pluginService;
    private final McpServerService mcpServerService;
    private final ObjectMapper objectMapper;
    private final String internalToken;

    public McpPluginInstanceServiceImpl(
            McpPluginInstanceMapper instanceMapper,
            McpMyToolMapper myToolMapper,
            McpAgentBindingService bindingService,
            McpPluginService pluginService,
            McpServerService mcpServerService,
            ObjectMapper objectMapper,
            @Value("${ailite.mcp.internal-token:}") String internalToken) {
        this.instanceMapper = instanceMapper;
        this.myToolMapper = myToolMapper;
        this.bindingService = bindingService;
        this.pluginService = pluginService;
        this.mcpServerService = mcpServerService;
        this.objectMapper = objectMapper;
        this.internalToken = internalToken;
    }

    @Override
    public McpPluginInstance create(Long pluginId, String name, String configJson, Long userId) {
        McpPluginInstance instance = new McpPluginInstance();
        instance.setPluginId(pluginId);
        instance.setName(name);
        instance.setConfigJson(configJson);
        instance.setStatus("stopped");
        instance.setCreatedBy(userId);
        instanceMapper.insert(instance);
        log.info("创建插件实例: pluginId={}, name={}", pluginId, name);
        return instance;
    }

    @Override
    public void update(Long id, String name, String configJson) {
        McpPluginInstance instance = instanceMapper.selectById(id);
        if (instance == null) {
            throw new com.ailite.common.exception.BusinessException(
                    com.ailite.common.ResultCode.FAIL, "插件实例不存在");
        }
        if (name != null && !name.isBlank()) {
            instance.setName(name.trim());
        }
        instance.setConfigJson(configJson);
        instanceMapper.updateById(instance);
        log.info("更新插件实例配置: id={}, name={}", id, instance.getName());
    }

    @Override
    @Transactional
    public void delete(Long id) {
        McpPluginInstance instance = instanceMapper.selectById(id);
        if (instance == null) {
            log.warn("插件实例不存在: id={}", id);
            return;
        }

        Long pluginId = instance.getPluginId();
        String instanceName = instance.getName();

        // 先删除关联的工具
        myToolMapper.delete(new LambdaQueryWrapper<McpMyTool>().eq(McpMyTool::getInstanceId, id));

        // 删除 agent binding（通过 instanceId）
        List<McpAgentBinding> bindings = bindingService.getByInstanceId(id);
        for (McpAgentBinding binding : bindings) {
            bindingService.unbind(binding.getId());
        }

        // 删除实例记录
        instanceMapper.deleteById(id);
        log.info("删除插件实例: id={}, name={}", id, instanceName);

        // 检查是否还有其他实例
        int remainingCount = countByPluginId(pluginId);
        if (remainingCount == 0) {
            // 最后一个实例被删除，从 classloader 移除插件
            log.info("最后一个实例已删除，从宿主移除插件: pluginId={}", pluginId);
            callHostUninstall(pluginId);
        } else {
            log.info("插件还有 {} 个实例，保留 classloader: pluginId={}", remainingCount, pluginId);
        }
    }

    /**
     * 调用远程宿主卸载插件（从 classloader 移除）
     */
    private void callHostUninstall(Long pluginId) {
        try {
            McpPlugin plugin = pluginService.getById(pluginId);
            if (plugin == null) {
                log.warn("插件不存在，跳过远程卸载: pluginId={}", pluginId);
                return;
            }

            String pluginKey = plugin.getPluginKey() != null && !plugin.getPluginKey().isBlank()
                    ? plugin.getPluginKey() : String.valueOf(pluginId);
            String launchType = plugin.getLaunchType() != null ? plugin.getLaunchType() : "jar";

            if ("python".equals(launchType)) {
                McpServer pyhost = mcpServerService.findHostByLaunchType("python");
                if (pyhost == null || pyhost.getServerUrl() == null) {
                    log.warn("Python 宿主不存在，跳过远程卸载");
                    return;
                }
                var uri = new URI(pyhost.getServerUrl() + "/api/plugins/uninstall");
                HttpClient client = HttpClient.newHttpClient();
                var requestPayload = java.util.Map.of("plugin_key", pluginKey);
                var requestBody = objectMapper.writeValueAsString(requestPayload);
                var requestBuilder = HttpRequest.newBuilder()
                        .uri(uri)
                        .header("Content-Type", "application/json");
                if (internalToken != null && !internalToken.isBlank()) {
                    requestBuilder.header("Authorization", "Bearer " + internalToken);
                }
                var request = requestBuilder
                        .POST(HttpRequest.BodyPublishers.ofString(requestBody))
                        .build();
                var response = client.send(request, HttpResponse.BodyHandlers.ofString());
                log.info("mcp-pyhost 卸载响应: status={}, body={}", response.statusCode(), response.body());
            } else {
                // jar 类型
                McpServer jhost = mcpServerService.findHostByLaunchType("jar");
                if (jhost == null || jhost.getServerUrl() == null) {
                    log.warn("Java 宿主不存在，跳过远程卸载");
                    return;
                }
                var uri = new URI(jhost.getServerUrl() + "/api/plugins/" + pluginKey + "/uninstall");
                HttpClient client = HttpClient.newHttpClient();
                var requestBuilder = HttpRequest.newBuilder()
                        .uri(uri)
                        .header("Content-Type", "application/json");
                if (internalToken != null && !internalToken.isBlank()) {
                    requestBuilder.header("Authorization", "Bearer " + internalToken);
                }
                var request = requestBuilder
                        .POST(HttpRequest.BodyPublishers.noBody())
                        .build();
                var response = client.send(request, HttpResponse.BodyHandlers.ofString());
                log.info("bootstrap 卸载响应: status={}, body={}", response.statusCode(), response.body());
            }

            // 从宿主移除后无需更新 mcp_plugin.status — 安装状态由 instance 表体现
            log.info("插件已从宿主移除: pluginKey={}", pluginKey);

        } catch (Exception e) {
            log.warn("远程卸载调用失败: {}", e.toString());
        }
    }

    @Override
    public List<McpPluginInstance> getByPluginId(Long pluginId) {
        return instanceMapper.selectList(
                new LambdaQueryWrapper<McpPluginInstance>()
                        .eq(McpPluginInstance::getPluginId, pluginId)
                        .orderByDesc(McpPluginInstance::getCreatedAt));
    }

    @Override
    public int countByPluginId(Long pluginId) {
        return instanceMapper.selectCount(
                new LambdaQueryWrapper<McpPluginInstance>()
                        .eq(McpPluginInstance::getPluginId, pluginId)).intValue();
    }
}
