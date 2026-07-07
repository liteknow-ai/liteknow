package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.ResultCode;
import com.ailite.common.exception.BusinessException;
import com.ailite.model.entity.McpPlugin;
import com.ailite.model.entity.McpPluginInstance;
import com.ailite.model.entity.McpServer;
import com.ailite.service.McpPluginInstanceService;
import com.ailite.service.McpPluginService;
import com.ailite.service.McpServerService;
import com.ailite.service.StorageService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.jar.JarEntry;
import java.util.jar.JarFile;

/**
 * MCP 插件市场管理
 * <p>
 * 数据从数据库 mcp_plugin (is_market=1) 读取，不再硬编码。
 * JAR 文件存储到 {upload.path}/plugins/{pluginId}.jar，
 * 安装/卸载时通过 plugin_key 与 bootstrap 交互。
 */
@Slf4j
@RestController
@RequestMapping("/mcp/market")
public class McpMarketController {

    private final McpPluginService pluginService;
    private final McpServerService mcpServerService;
    private final McpPluginInstanceService instanceService;
    private final StorageService storageService;
    private final ObjectMapper objectMapper;
    private final String internalToken;
    private final String backendBaseUrl;

    public McpMarketController(McpPluginService pluginService,
                               McpServerService mcpServerService,
                               McpPluginInstanceService instanceService,
                               StorageService storageService,
                               ObjectMapper objectMapper,
                               @Value("${ailite.mcp.internal-token}") String internalToken,
                               @Value("${ailite.callback.base-url:http://localhost:8080/api}") String callbackBaseUrl) {
        this.pluginService = pluginService;
        this.mcpServerService = mcpServerService;
        this.instanceService = instanceService;
        this.storageService = storageService;
        this.objectMapper = objectMapper;
        this.internalToken = internalToken;
        this.backendBaseUrl = callbackBaseUrl.replaceAll("/api$", "");
    }

    // ==================== 宿主地址查询 ====================

    /**
     * 根据 launch_type 从 DB 获取 MCP 宿主基础 URL
     */
    private String getHostUrl(String launchType) {
        McpServer host = mcpServerService.findHostByLaunchType(launchType);
        return host.getServerUrl();
    }

    /**
     * 获取插件市场列表（数据来源于数据库）
     */
    @GetMapping("/plugins")
    public Result<List<Map<String, Object>>> list() {
        List<McpPlugin> plugins = pluginService.listMarketPlugins();
        var list = plugins.stream().map(p -> {
            String idStr = String.valueOf(p.getId());
            boolean jarExists = p.getJarKey() != null && !p.getJarKey().isBlank();
            // 通过实例数量判断是否已安装
            int instanceCount = instanceService.countByPluginId(p.getId());
            boolean installed = instanceCount > 0;
            Object tagsObj;
            try {
                tagsObj = objectMapper.readValue(p.getTags() != null ? p.getTags() : "[]", new TypeReference<List<String>>() {});
            } catch (Exception e) {
                tagsObj = List.of();
            }
            Object schemaObj;
            try {
                schemaObj = objectMapper.readValue(p.getConfigSchema() != null ? p.getConfigSchema() : "[]", new TypeReference<List<Map<String, Object>>>() {});
            } catch (Exception e) {
                schemaObj = List.of();
            }
            Object toolsObj;
            try {
                toolsObj = objectMapper.readValue(p.getToolDefinitions() != null ? p.getToolDefinitions() : "[]", new TypeReference<List<Map<String, Object>>>() {});
            } catch (Exception e) {
                toolsObj = List.of();
            }
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("id", idStr);
            result.put("name", p.getName() != null ? p.getName() : "");
            result.put("description", p.getDescription() != null ? p.getDescription() : "");
            result.put("version", p.getVersion() != null ? p.getVersion() : "1.0.0");
            result.put("author", p.getAuthor() != null ? p.getAuthor() : "LiteKnow官方");
            result.put("category", p.getCategory() != null ? p.getCategory() : "");
            result.put("icon", p.getIcon() != null ? p.getIcon() : "");
            result.put("tags", tagsObj);
            result.put("configSchema", schemaObj);
            result.put("installed", installed);
            result.put("installable", jarExists);
            result.put("system", "system".equals(p.getCategory())); // 系统内置插件，不可卸载
            result.put("launchType", p.getLaunchType() != null ? p.getLaunchType() : "jar");
            result.put("instanceCount", instanceCount);
            if (installed) {
                var instances = instanceService.getByPluginId(p.getId());
                result.put("instanceNames", instances.stream().map(McpPluginInstance::getName).toList());
            } else {
                result.put("instanceNames", List.of());
            }
            result.put("updateAvailable", false);
            result.put("toolDefinitions", toolsObj);
            result.put("readme", p.getReadme());
            return result;
        }).toList();
        return Result.success(list);
    }

    /**
     * 上架插件 JAR（上传到存储服务），同时更新 DB 中的 jar_key。
     * 如果插件记录不存在，自动从 JAR 的 plugin.json 解析元数据并注册。
     */
    @PostMapping("/upload")
    public Result<Map<String, Object>> upload(@RequestParam("file") MultipartFile file,
                                              @RequestParam("pluginId") String pluginId) {
        try {
            Path tempFile = Files.createTempFile("plugin-upload-", ".jar");
            try {
                file.transferTo(tempFile.toFile());

                McpPlugin plugin = pluginService.findByIdentifier(pluginId);
                if (plugin == null) {
                    // 插件不存在，从 JAR 的 plugin.json 自动注册
                    plugin = registerFromJar(tempFile, pluginId);
                }

                String key = plugin.getPluginKey() != null && !plugin.getPluginKey().isBlank()
                        ? plugin.getPluginKey() : pluginId;

                // 计算 MD5 和文件大小
                String md5 = org.springframework.util.DigestUtils.md5DigestAsHex(Files.readAllBytes(tempFile));
                long fileSize = Files.size(tempFile);

                String objectKey = storageService.uploadPlugin(key + ".jar", tempFile, "application/java-archive");

                // 解析 JAR 中的 plugin.json，刷新 toolDefinitions + configSchema
                parseMetadataFromJar(tempFile, plugin);

                // 版本有变化时无需特殊处理，安装时会自动使用最新版本
                log.info("插件 JAR 上架成功: pluginId={}, objectKey={}, size={}, md5={}", pluginId, objectKey, fileSize, md5);

                plugin.setJarKey(objectKey);
                plugin.setMd5(md5);
                plugin.setFileSize(fileSize);
                pluginService.updateById(plugin);

                return Result.success(Map.of("pluginId", pluginId, "objectKey", objectKey));
            } finally {
                Files.deleteIfExists(tempFile);
            }
        } catch (Exception e) {
            log.error("插件上架失败: pluginId={}", pluginId, e);
            throw new BusinessException(ResultCode.FAIL, "上架失败: " + resolveErrorMessage(e));
        }
    }

    /**
     * 供 bootstrap 下载插件 JAR（从存储服务拉取后流式返回）
     */
    @GetMapping("/plugins/{pluginKey}/download")
    public ResponseEntity<byte[]> downloadJar(@PathVariable String pluginKey) {
        McpPlugin plugin = pluginService.findByIdentifier(pluginKey);
        if (plugin == null) {
            throw BusinessException.notFound("插件", pluginKey);
        }
        if (plugin.getJarKey() == null || plugin.getJarKey().isBlank()) {
            throw new BusinessException(ResultCode.FAIL, "插件 JAR 未上架");
        }

        try {
            Path tempFile = storageService.downloadToTempFile(plugin.getJarKey());
            try {
                byte[] data = Files.readAllBytes(tempFile);
                return ResponseEntity.ok()
                        .header("Content-Type", "application/java-archive")
                        .header("Content-Disposition", "attachment; filename=\"" + pluginKey + ".jar\"")
                        .body(data);
            } finally {
                Files.deleteIfExists(tempFile);
            }
        } catch (Exception e) {
            log.error("插件 JAR 下载失败: pluginKey={}", pluginKey, e);
            throw new BusinessException(ResultCode.FAIL, "下载失败: " + resolveErrorMessage(e));
        }
    }

    /**
     * 安装插件（首次安装）
     * <p>
     * 先调用远程宿主安装插件代码，再创建实例和 mcp_server。
     * 远程宿主调用只在首次安装时执行（通过 instance 数量判断）。
     */
    @PostMapping("/{id}/install")
    public Result<Map<String, Object>> install(@PathVariable String id,
                                               @RequestBody(required = false) Map<String, Object> body) {
        McpPlugin plugin = pluginService.findByIdentifier(id);
        if (plugin == null) {
            throw BusinessException.notFound("插件", id);
        }
        // 系统内置插件标记为自动安装，不允许手动安装
        if ("system".equals(plugin.getCategory())) {
            return Result.success(Map.of("status", "already_installed", "pluginId", id));
        }

        String pluginKey = plugin.getPluginKey() != null && !plugin.getPluginKey().isBlank()
                ? plugin.getPluginKey() : id;

        @SuppressWarnings("unchecked")
        Map<String, String> config = body != null && body.containsKey("config")
                ? (Map<String, String>) body.get("config")
                : Map.of();

        String configJson = config.isEmpty() ? null : toJsonString(config);
        String instanceName = body != null && body.containsKey("name")
                ? (String) body.get("name")
                : plugin.getName() + " 实例-" + (instanceService.countByPluginId(plugin.getId()) + 1);

        String launchType = plugin.getLaunchType() != null ? plugin.getLaunchType() : "jar";
        log.info("安装插件: id={}, pluginKey={}, launchType={}, instanceName={}, configKeys={}",
                id, pluginKey, launchType, instanceName, config.keySet());

        // 仅在首次安装时调用远程宿主安装插件代码（通过实例数量判断）
        boolean isFirstInstall = instanceService.countByPluginId(plugin.getId()) == 0;
        if (isFirstInstall) {
            callHostInstall(plugin, pluginKey, launchType);
        }

        // 创建插件实例，关联到共享宿主 server
        McpPluginInstance instance = instanceService.create(plugin.getId(), instanceName, configJson, getCurrentUserId());
        McpServer hostServer = mcpServerService.findHostByLaunchType(launchType);
        if (hostServer != null) {
            instance.setServerId(hostServer.getId());
            instance.setServerType(launchType);
            instanceService.updateById(instance);
        }
        // 注册实例到远程宿主
        registerInstanceOnHost(plugin, instance.getId(), config);

        // 同步工具到 mcp_my_tool（确保新实例有对应的工具记录）
        if (hostServer != null) {
            try {
                mcpServerService.syncTools(hostServer.getId());
            } catch (Exception e) {
                log.warn("安装后同步工具失败，可稍后手动同步: {}", e.getMessage());
            }
        }

        log.info("插件安装完成: id={}, pluginKey={}, instanceId={}, instanceName={}",
                id, pluginKey, instance.getId(), instanceName);
        return Result.success(Map.of("status", "installed", "pluginId", id, "instanceId", String.valueOf(instance.getId())));
    }

    /**
     * 卸载插件
     * <p>
     * 删除所有实例和关联的 mcp_server，再调用远程宿主卸载插件代码。
     */
    @PostMapping("/{id}/uninstall")
    public Result<Map<String, Object>> uninstall(@PathVariable String id) {
        McpPlugin plugin = pluginService.findByIdentifier(id);
        if (plugin == null) {
            throw BusinessException.notFound("插件", id);
        }
        // 系统内置插件禁止卸载
        if ("system".equals(plugin.getCategory())) {
            throw new BusinessException(ResultCode.OPERATION_FORBIDDEN, "系统内置插件不可卸载");
        }

        String pluginKey = plugin.getPluginKey() != null && !plugin.getPluginKey().isBlank()
                ? plugin.getPluginKey() : id;

        String launchType = plugin.getLaunchType() != null ? plugin.getLaunchType() : "jar";
        log.info("卸载插件: id={}, pluginKey={}, launchType={}", id, pluginKey, launchType);

        // 删除所有实例（级联删除关联的 tools、bindings，共享 server 不删除）
        List<McpPluginInstance> instances = instanceService.getByPluginId(plugin.getId());
        for (McpPluginInstance instance : instances) {
            instanceService.delete(instance.getId());
        }

        // 远程调用插件宿主卸载（best-effort，失败不影响 DB 清理）
        try {
            if ("python".equals(launchType)) {
                var uri = new URI(getHostUrl("python") + "/api/plugins/uninstall");
                HttpClient client = HttpClient.newHttpClient();
                var requestPayload = Map.of("plugin_key", pluginKey);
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
                var uri = new URI(getHostUrl("jar") + "/api/plugins/" + pluginKey + "/uninstall");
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
        } catch (Exception e) {
            log.warn("远程卸载调用失败（不影响 DB 清理）: {}", e.toString());
        }

        log.info("插件卸载完成: id={}, pluginKey={}", id, pluginKey);
        return Result.success(Map.of("status", "uninstalled"));
    }

    /**
     * 为已安装的插件添加新实例（不重复安装代码）
     */
    @PostMapping("/{id}/instances")
    public Result<Map<String, Object>> addInstance(@PathVariable String id,
                                                   @RequestBody Map<String, Object> body) {
        McpPlugin plugin = pluginService.findByIdentifier(id);
        if (plugin == null) {
            throw BusinessException.notFound("插件", id);
        }
        if (instanceService.countByPluginId(plugin.getId()) == 0) {
            throw new BusinessException(ResultCode.FAIL, "插件未安装，请先安装");
        }

        @SuppressWarnings("unchecked")
        Map<String, String> config = body.containsKey("config")
                ? (Map<String, String>) body.get("config")
                : Map.of();

        String configJson = config.isEmpty() ? null : toJsonString(config);
        String instanceName = body.containsKey("name")
                ? (String) body.get("name")
                : plugin.getName() + " 实例-" + (instanceService.countByPluginId(plugin.getId()) + 1);

        McpPluginInstance instance = instanceService.create(plugin.getId(), instanceName, configJson, getCurrentUserId());
        McpServer hostServer = mcpServerService.findHostByLaunchType(plugin.getLaunchType());
        if (hostServer != null) {
            instance.setServerId(hostServer.getId());
            instance.setServerType(plugin.getLaunchType());
            instanceService.updateById(instance);
        }
        registerInstanceOnHost(plugin, instance.getId(), config);

        // 同步工具到 mcp_my_tool（确保新实例有对应的工具记录）
        if (hostServer != null) {
            try {
                mcpServerService.syncTools(hostServer.getId());
            } catch (Exception e) {
                log.warn("添加实例后同步工具失败，可稍后手动同步: {}", e.getMessage());
            }
        }

        log.info("已为插件添加新实例: pluginKey={}, instanceId={}, name={}", plugin.getPluginKey(), instance.getId(), instanceName);
        return Result.success(Map.of("status", "created", "instanceId", String.valueOf(instance.getId())));
    }

    /**
     * 升级插件（重新部署最新版本到远程宿主）
     */
    @PostMapping("/{id}/upgrade")
    public Result<Map<String, Object>> upgrade(@PathVariable String id) {
        McpPlugin plugin = pluginService.findByIdentifier(id);
        if (plugin == null) {
            throw BusinessException.notFound("插件", id);
        }
        // 检查是否有已安装的实例
        if (instanceService.countByPluginId(plugin.getId()) == 0) {
            throw new BusinessException(ResultCode.FAIL, "插件未安装，请先安装");
        }

        String pluginKey = plugin.getPluginKey() != null && !plugin.getPluginKey().isBlank()
                ? plugin.getPluginKey() : id;
        String launchType = plugin.getLaunchType() != null ? plugin.getLaunchType() : "jar";
        log.info("升级插件: id={}, pluginKey={}, launchType={}, version={}", id, pluginKey, launchType, plugin.getVersion());

        // 强制调用远程宿主重新安装（重新下载 JAR 部署）
        callHostInstall(plugin, pluginKey, launchType);

        log.info("插件升级完成: id={}, pluginKey={}, version={}", id, pluginKey, plugin.getVersion());
        return Result.success(Map.of("status", "upgraded", "version", plugin.getVersion()));
    }

    /**
     * 文档生成插件上传接口
     * <p>
     * 接收 DocGen 插件生成的 .docx 文件，保存到存储服务并返回下载链接。
     * 使用 MCP 内部令牌验证调用方身份。
     */
    @PostMapping("/docgen/upload")
    public Result<String> docgenUpload(
            @RequestHeader("Authorization") String auth,
            @RequestParam("file") MultipartFile file) {
        String expected = "Bearer " + internalToken;
        if (internalToken != null && !internalToken.isBlank() && !expected.equals(auth)) {
            log.warn("docgen 上传认证失败: token 不匹配");
            return Result.fail("Unauthorized");
        }
        if (file.isEmpty()) {
            return Result.fail("上传文件为空");
        }
        Path tempFile = null;
        try {
            tempFile = Files.createTempFile("docgen-", ".docx");
            file.transferTo(tempFile);
            String objectKey = storageService.uploadFromFile(0L,
                    file.getOriginalFilename() != null ? file.getOriginalFilename() : "document.docx",
                    tempFile, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
            String url = storageService.presignedGetUrl(objectKey, 3600 * 24 * 7);
            log.info("docgen 上传成功: objectKey={}, size={}", objectKey, Files.size(tempFile));
            return Result.success(url);
        } catch (BusinessException e) {
            throw e;
        } catch (Exception e) {
            log.error("docgen 上传失败", e);
            throw new BusinessException(ResultCode.SYSTEM_ERROR, "文档上传失败");
        } finally {
            if (tempFile != null) {
                try { Files.deleteIfExists(tempFile); } catch (Exception ignored) {}
            }
        }
    }

    // ==================== 内部方法 ====================

    /**
     * 调用远程宿主安装/升级插件代码（触发宿主下载 JAR 并部署）。
     * 供 install 和 upgrade 共同使用。
     */
    private void callHostInstall(McpPlugin plugin, String pluginKey, String launchType) {
        try {
            if ("python".equals(launchType)) {
                var uri = new URI(getHostUrl("python") + "/api/plugins/install");
                HttpClient client = HttpClient.newHttpClient();
                var requestPayload = new LinkedHashMap<String, Object>();
                requestPayload.put("plugin_key", pluginKey);
                if (plugin.getMd5() != null && !plugin.getMd5().isBlank()) {
                    requestPayload.put("md5", plugin.getMd5());
                }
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
                log.info("mcp-pyhost 响应: status={}, body={}", response.statusCode(), response.body());
                if (response.statusCode() != 200) {
                    throw new BusinessException(ResultCode.MCP_PLUGIN_ERROR, "Python插件激活失败: " + response.body());
                }
            } else {
                var uri = new URI(getHostUrl("jar") + "/api/plugins/install-by-key");
                HttpClient client = HttpClient.newHttpClient();
                var requestPayload = new LinkedHashMap<String, Object>();
                requestPayload.put("pluginKey", pluginKey);
                if (plugin.getMd5() != null && !plugin.getMd5().isBlank()) {
                    requestPayload.put("md5", plugin.getMd5());
                }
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
                log.info("bootstrap 响应: status={}, body={}", response.statusCode(), response.body());
                if (response.statusCode() != 200) {
                    throw new BusinessException(ResultCode.MCP_PLUGIN_ERROR, "安装失败: " + response.body());
                }
            }
        } catch (BusinessException e) {
            throw e;
        } catch (Exception e) {
            log.error("插件远程安装调用失败: pluginKey={}", pluginKey, e);
            throw new BusinessException(ResultCode.MCP_PLUGIN_ERROR, "安装失败: " + resolveErrorMessage(e));
        }
    }

    /**
     * 注册实例到远程宿主（pyhost/jhost），使宿主知道该实例的配置
     */
    private void registerInstanceOnHost(McpPlugin plugin, Long instanceId, Map<String, String> config) {
        String pluginKey = plugin.getPluginKey();
        String launchType = plugin.getLaunchType() != null ? plugin.getLaunchType() : "jar";

        // 注入后端连接信息，供插件（如 docgen）调用后端 API
        Map<String, String> enrichedConfig = new LinkedHashMap<>(config);
        enrichedConfig.putIfAbsent("backend_base_url", backendBaseUrl);
        enrichedConfig.putIfAbsent("backend_internal_token", internalToken != null ? internalToken : "");
        try {
            if ("python".equals(launchType)) {
                var uri = new URI(getHostUrl("python") + "/api/plugins/instances");
                HttpClient client = HttpClient.newHttpClient();
                var requestPayload = new LinkedHashMap<String, Object>();
                requestPayload.put("instance_id", String.valueOf(instanceId));
                requestPayload.put("plugin_key", pluginKey);
                if (!config.isEmpty()) {
                    requestPayload.put("config", config);
                }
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
                log.info("pyhost 注册实例响应: status={}, body={}", response.statusCode(), response.body());
            } else {
                var uri = new URI(getHostUrl("jar") + "/api/plugins/instances");
                HttpClient client = HttpClient.newHttpClient();
                var requestPayload = new LinkedHashMap<String, Object>();
                requestPayload.put("instanceId", String.valueOf(instanceId));
                requestPayload.put("pluginKey", pluginKey);
                if (!config.isEmpty()) {
                    requestPayload.put("config", enrichedConfig);
                }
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
                log.info("jhost 注册实例响应: status={}, body={}", response.statusCode(), response.body());
            }
        } catch (Exception e) {
            log.warn("注册实例到宿主失败（不影响 DB）: {}", e.toString());
        }
    }

    /**
     * 从 JAR 中读取 plugin.json，提取所有元数据并更新到 DB 记录
     */
    private void parseMetadataFromJar(Path jarPath, McpPlugin plugin) {
        try (JarFile jarFile = new JarFile(jarPath.toFile())) {
            JarEntry entry = jarFile.getJarEntry("plugin.json");
            if (entry == null) {
                log.debug("JAR 中未找到 plugin.json: {}", jarPath);
                return;
            }
            String content = new String(jarFile.getInputStream(entry).readAllBytes(), StandardCharsets.UTF_8);
            Map<String, Object> pluginData = objectMapper.readValue(content, new TypeReference<Map<String, Object>>() {});

            // 始终从 plugin.json 刷新所有元数据，使上传即同步最新版本
            setIfPresent(pluginData, "name", plugin::setName);
            setIfPresent(pluginData, "version", plugin::setVersion);
            setIfPresent(pluginData, "description", plugin::setDescription);
            setIfPresent(pluginData, "author", plugin::setAuthor);
            setIfPresent(pluginData, "category", plugin::setCategory);
            setIfPresent(pluginData, "icon", plugin::setIcon);
            if (pluginData.containsKey("tags")) {
                plugin.setTags(toJsonOrNull(pluginData.get("tags")));
            }

            Object toolDefs = pluginData.get("toolDefinitions");
            if (toolDefs != null) {
                String toolDefsJson = objectMapper.writeValueAsString(toolDefs);
                plugin.setToolDefinitions(toolDefsJson);
                log.info("从 plugin.json 刷新 toolDefinitions: {} 个工具",
                        toolDefs instanceof List ? ((List<?>) toolDefs).size() : "?");
            }

            Object configSchema = pluginData.get("configSchema");
            if (configSchema != null) {
                String configSchemaJson = objectMapper.writeValueAsString(configSchema);
                plugin.setConfigSchema(configSchemaJson);
                log.info("从 plugin.json 刷新 configSchema: {} 个字段",
                        configSchema instanceof List ? ((List<?>) configSchema).size() : "?");
            }

            // readme 从 README.md 文件读取
            plugin.setReadme(readReadmeFromJar(jarFile));
        } catch (Exception e) {
            log.warn("解析 JAR 内 plugin.json 失败（不影响上架）: {}", e.toString());
        }
    }

    @SuppressWarnings("unchecked")
    private void setIfPresent(Map<String, Object> data, String key, java.util.function.Consumer<String> setter) {
        Object value = data.get(key);
        if (value instanceof String) {
            setter.accept((String) value);
        }
    }

    /** 从 JAR 中读取 README.md 文件内容 */
    private String readReadmeFromJar(JarFile jarFile) {
        JarEntry entry = jarFile.getJarEntry("README.md");
        if (entry == null) return "";
        try {
            return new String(jarFile.getInputStream(entry).readAllBytes(), StandardCharsets.UTF_8);
        } catch (Exception e) {
            log.debug("读取 JAR 内 README.md 失败: {}", e.toString());
            return "";
        }
    }

    /**
     * 从 JAR 的 plugin.json 读取元数据，自动注册到 mcp_plugin 表
     */
    private McpPlugin registerFromJar(Path jarPath, String pluginId) {
        try (JarFile jarFile = new JarFile(jarPath.toFile())) {
            JarEntry entry = jarFile.getJarEntry("plugin.json");
            if (entry == null) {
                throw new BusinessException(ResultCode.FAIL,
                        "插件 [" + pluginId + "] 不存在且 JAR 中缺少 plugin.json，无法自动注册");
            }
            String content = new String(jarFile.getInputStream(entry).readAllBytes(), StandardCharsets.UTF_8);
            Map<String, Object> data = objectMapper.readValue(content, new TypeReference<Map<String, Object>>() {});

            McpPlugin plugin = new McpPlugin();
            plugin.setPluginKey((String) data.getOrDefault("pluginId", pluginId));
            plugin.setName((String) data.getOrDefault("name", pluginId));
            plugin.setDescription((String) data.getOrDefault("description", ""));
            plugin.setVersion((String) data.getOrDefault("version", "1.0.0"));
            plugin.setAuthor((String) data.getOrDefault("author", "LiteKnow官方"));
            plugin.setCategory((String) data.getOrDefault("category", ""));
            plugin.setIcon((String) data.getOrDefault("icon", "🔌"));
            plugin.setLaunchType((String) data.getOrDefault("launchType", "jar"));
            plugin.setTags(toJsonOrNull(data.get("tags")));
            plugin.setConfigSchema(toJsonOrNull(data.get("configSchema")));
            plugin.setToolDefinitions(toJsonOrNull(data.get("toolDefinitions")));
            plugin.setReadme(readReadmeFromJar(jarFile));
            plugin.setIsMarket(1);
            plugin.setIsFree(1);
            plugin.setSubscriptionType("free");
            plugin.setPrice(java.math.BigDecimal.ZERO);
            plugin.setStatus("active");

            pluginService.saveMarketPlugin(plugin);
            log.info("自动注册插件: pluginKey={}, name={}", plugin.getPluginKey(), plugin.getName());

            // 重新查询以获取完整数据（含 ID 等自动填充字段）
            return pluginService.findByIdentifier(plugin.getPluginKey());
        } catch (BusinessException e) {
            throw e;
        } catch (Exception e) {
            log.error("从 JAR 注册插件失败: pluginId={}", pluginId, e);
            throw new BusinessException(ResultCode.FAIL, "自动注册插件失败: " + resolveErrorMessage(e));
        }
    }

    private String toJsonOrNull(Object obj) {
        if (obj == null || obj instanceof List && ((List<?>) obj).isEmpty()) return null;
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            return null;
        }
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

    private static String resolveErrorMessage(Exception e) {
        String msg = e.getMessage();
        if (msg != null && !msg.isEmpty()) {
            return msg;
        }
        // 某些场景下 IOException 的 detailMessage 可能为空，尝试从 cause 中提取
        Throwable cause = e.getCause();
        if (cause != null) {
            msg = cause.getMessage();
            if (msg != null && !msg.isEmpty()) {
                return msg;
            }
        }
        return e.getClass().getSimpleName();
    }
}
