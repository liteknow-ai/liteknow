package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.exception.BusinessException;
import com.ailite.model.entity.McpMyTool;
import com.ailite.model.entity.McpPlugin;
import com.ailite.model.entity.McpPluginInstance;
import com.ailite.model.entity.McpServer;
import com.ailite.service.McpMyToolService;
import com.ailite.service.McpPluginInstanceService;
import com.ailite.service.McpPluginService;
import com.ailite.service.McpServerService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * MCP 插件实例管理
 * <p>
 * 同一个插件可以安装多个实例，每个实例有不同的配置，绑定不同的 agent。
 */
@Slf4j
@RestController
@RequestMapping("/v1/mcp/plugin-instance")
@RequirePermission("sys:config")
public class McpPluginInstanceController {

    private final McpPluginInstanceService instanceService;
    private final McpPluginService pluginService;
    private final McpServerService mcpServerService;
    private final McpMyToolService myToolService;
    private final ObjectMapper objectMapper;

    public McpPluginInstanceController(McpPluginInstanceService instanceService,
                                        McpPluginService pluginService,
                                        McpServerService mcpServerService,
                                        McpMyToolService myToolService,
                                        ObjectMapper objectMapper) {
        this.instanceService = instanceService;
        this.pluginService = pluginService;
        this.mcpServerService = mcpServerService;
        this.myToolService = myToolService;
        this.objectMapper = objectMapper;
    }

    /**
     * 查询某个插件的所有实例
     */
    @GetMapping
    public Result<List<Map<String, Object>>> list(@RequestParam Long pluginId) {
        McpPlugin plugin = pluginService.getById(pluginId);
        if (plugin == null) {
            throw BusinessException.notFound("插件", String.valueOf(pluginId));
        }

        List<McpPluginInstance> instances = instanceService.getByPluginId(pluginId);
        var result = instances.stream().map(inst -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", String.valueOf(inst.getId()));
            m.put("pluginId", String.valueOf(inst.getPluginId()));
            m.put("name", inst.getName());
            m.put("status", inst.getStatus());

            // 解析 config_json 展示配置项（脱敏）
            String configJson = inst.getConfigJson();
            if (configJson != null && !configJson.isBlank()) {
                try {
                    Map<String, Object> configMap = objectMapper.readValue(configJson,
                            new TypeReference<Map<String, Object>>() {});
                    m.put("config", configMap);
                } catch (Exception e) {
                    m.put("config", Map.of());
                }
            } else {
                m.put("config", Map.of());
            }

            // 查找关联的 mcp_server
            McpServer server = inst.getServerId() != null
                    ? mcpServerService.getById(inst.getServerId())
                    : null;
            if (server != null) {
                m.put("serverId", String.valueOf(server.getId()));
                m.put("serverStatus", server.getStatus());
                m.put("transportType", server.getTransportType());
            } else {
                m.put("serverId", null);
                m.put("serverStatus", null);
                m.put("transportType", null);
            }

            m.put("createdAt", inst.getCreatedAt() != null ? inst.getCreatedAt().toString() : null);
            return m;
        }).toList();

        return Result.success(result);
    }

    /**
     * 查询已安装的 MCP 插件列表（含实例、工具、宿主信息）
     * <p>
     * 供创建/编辑智能体的 MCP 选择页面使用。
     * 返回所有已安装插件（isMarket=1 官方市场 + isMarket=0 企业自建），
     * 附带每个插件的实例列表和工具定义。
     */
    @GetMapping("/installed-plugins")
    public Result<List<Map<String, Object>>> listInstalledPlugins() {
        List<McpPlugin> plugins = pluginService.listInstalled();
        var result = plugins.stream().map(p -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", String.valueOf(p.getId()));
            m.put("name", p.getName() != null ? p.getName() : "");
            m.put("description", p.getDescription() != null ? p.getDescription() : "");
            m.put("icon", p.getIcon() != null ? p.getIcon() : "🔌");
            m.put("version", p.getVersion() != null ? p.getVersion() : "1.0.0");
            m.put("pluginKey", p.getPluginKey());
            m.put("launchType", p.getLaunchType());
            m.put("isMarket", p.getIsMarket());
            // 来源标识：官方应用市场 vs 企业自建
            m.put("sourceLabel", Integer.valueOf(1).equals(p.getIsMarket()) ? "官方应用市场" : "企业自建");

            // 工具定义（从 plugin.json 中声明）
            String toolDefsJson = p.getToolDefinitions();
            if (toolDefsJson != null && !toolDefsJson.isBlank()) {
                try {
                    List<Map<String, Object>> toolDefs = objectMapper.readValue(toolDefsJson,
                            new TypeReference<List<Map<String, Object>>>() {});
                    m.put("toolDefinitions", toolDefs);
                } catch (Exception e) {
                    m.put("toolDefinitions", List.of());
                }
            } else {
                m.put("toolDefinitions", List.of());
            }

            // 获取实例列表（含 serverId 和 serverStatus）
            List<McpPluginInstance> instances = instanceService.getByPluginId(p.getId());
            m.put("instances", instances.stream().map(inst -> {
                Map<String, Object> im = new LinkedHashMap<>();
                im.put("id", String.valueOf(inst.getId()));
                im.put("name", inst.getName());
                im.put("status", inst.getStatus());
                // 每个实例关联的 server
                McpServer instServer = inst.getServerId() != null
                        ? mcpServerService.getById(inst.getServerId())
                        : null;
                im.put("serverId", instServer != null ? String.valueOf(instServer.getId()) : null);
                im.put("serverName", instServer != null ? instServer.getName() : null);
                im.put("serverStatus", instServer != null ? instServer.getStatus() : null);
                return im;
            }).toList());

            // 获取宿主 server：优先从实例的 serverId，否则按 launchType 查找
            McpServer hostServer = null;
            if (!instances.isEmpty()) {
                McpPluginInstance first = instances.get(0);
                if (first.getServerId() != null) {
                    hostServer = mcpServerService.getById(first.getServerId());
                }
            }
            if (hostServer == null) {
                String launchType = p.getLaunchType() != null ? p.getLaunchType() : "jar";
                hostServer = mcpServerService.findHostByLaunchType(launchType);
            }
            m.put("serverId", hostServer != null ? String.valueOf(hostServer.getId()) : null);
            m.put("serverName", hostServer != null ? hostServer.getName() : null);
            m.put("serverStatus", hostServer != null ? hostServer.getStatus() : null);

            // 获取该插件的工具（按实例 ID 查找 mcp_my_tool 表）
            if (!instances.isEmpty()) {
                List<Long> instanceIds = instances.stream().map(McpPluginInstance::getId).toList();
                List<McpMyTool> tools = myToolService.list(
                        new LambdaQueryWrapper<McpMyTool>()
                                .in(McpMyTool::getInstanceId, instanceIds));
                m.put("tools", tools.stream().map(t -> {
                    Map<String, Object> tm = new LinkedHashMap<>();
                    tm.put("id", String.valueOf(t.getId()));
                    tm.put("name", t.getName());
                    tm.put("description", t.getDescription() != null ? t.getDescription() : "");
                    tm.put("serverId", t.getServerId() != null ? String.valueOf(t.getServerId()) : null);
                    return tm;
                }).toList());
            } else {
                m.put("tools", List.of());
            }

            return m;
        }).toList();

        log.debug("查询已安装插件列表: 共 {} 个", result.size());
        for (var p : result) {
            log.debug("  - plugin={}, serverId={}, tools={}",
                    p.get("name"), p.get("serverId"),
                    ((List<?>) p.get("tools")).size());
        }
        return Result.success(result);
    }

    /**
     * 查询实例详情
     */
    @GetMapping("/{id}")
    public Result<Map<String, Object>> get(@PathVariable Long id) {
        McpPluginInstance instance = instanceService.getById(id);
        if (instance == null) {
            throw BusinessException.notFound("插件实例", String.valueOf(id));
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", String.valueOf(instance.getId()));
        result.put("pluginId", String.valueOf(instance.getPluginId()));
        result.put("name", instance.getName());
        result.put("status", instance.getStatus());

        String configJson = instance.getConfigJson();
        if (configJson != null && !configJson.isBlank()) {
            try {
                result.put("config", objectMapper.readValue(configJson,
                        new TypeReference<Map<String, Object>>() {}));
            } catch (Exception e) {
                result.put("config", Map.of());
            }
        } else {
            result.put("config", Map.of());
        }

        McpServer server = instance.getServerId() != null
                ? mcpServerService.getById(instance.getServerId())
                : null;
        if (server != null) {
            result.put("serverId", String.valueOf(server.getId()));
            result.put("serverStatus", server.getStatus());
        }

        result.put("createdAt", instance.getCreatedAt() != null ? instance.getCreatedAt().toString() : null);
        return Result.success(result);
    }

    /**
     * 删除实例（级联删除关联的 server、tools、bindings）
     */
    @DeleteMapping("/{id}")
    public Result<Void> delete(@PathVariable Long id) {
        instanceService.delete(id);
        return Result.success();
    }

    /**
     * 更新实例配置（名称、配置项）
     */
    @PutMapping("/{id}/config")
    public Result<Void> updateConfig(@PathVariable Long id,
                                     @RequestBody Map<String, Object> body) {
        McpPluginInstance instance = instanceService.getById(id);
        if (instance == null) {
            throw BusinessException.notFound("插件实例", String.valueOf(id));
        }

        String name = body.containsKey("name") ? (String) body.get("name") : instance.getName();

        @SuppressWarnings("unchecked")
        Map<String, String> config = body.containsKey("config")
                ? (Map<String, String>) body.get("config")
                : Map.of();
        String configJson = config.isEmpty() ? null : toJsonString(config);

        instanceService.update(id, name, configJson);
        log.info("更新插件实例配置: id={}, name={}", id, name);
        return Result.success();
    }

    private String toJsonString(Map<String, String> map) {
        try {
            return objectMapper.writeValueAsString(map);
        } catch (Exception e) {
            return null;
        }
    }

    private Long getCurrentUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getPrincipal() == null) {
            return 1L;
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof Long) {
            return (Long) principal;
        }
        if (principal instanceof String) {
            try {
                return Long.parseLong((String) principal);
            } catch (NumberFormatException e) {
                return 1L;
            }
        }
        return 1L;
    }
}
