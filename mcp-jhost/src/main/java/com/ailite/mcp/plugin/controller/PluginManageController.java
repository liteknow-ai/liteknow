package com.ailite.mcp.plugin.controller;

import com.ailite.mcp.plugin.manager.PluginManager;
import com.ailite.mcp.plugin.market.MarketPluginDef;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/plugins")
public class PluginManageController {

    private static final Logger log = LoggerFactory.getLogger(PluginManageController.class);

    private final PluginManager pluginManager;
    private final Path pluginStoreDir;
    private final String backendBaseUrl;

    public PluginManageController(PluginManager pluginManager,
                                  @Value("${plugin.store-dir:plugins}") String storeDir,
                                  @Value("${backend.base-url:http://localhost:8080}") String backendBaseUrl) {
        this.pluginManager = pluginManager;
        this.pluginStoreDir = Path.of(storeDir);
        this.backendBaseUrl = backendBaseUrl;
        log.info("插件存储目录: {}", this.pluginStoreDir.toAbsolutePath());
        log.info("后端服务地址: {}", this.backendBaseUrl);
    }

    /**
     * 获取插件市场列表
     */
    @GetMapping("/market")
    public ResponseEntity<List<Map<String, Object>>> listMarket() {
        var installedIds = pluginManager.listInstalled().stream()
                .map(PluginManager.PluginInfo::id)
                .collect(Collectors.toSet());

        var list = MarketPluginDef.BUILTIN.stream().map(def -> {
            boolean installed = installedIds.contains(def.id());
            return Map.<String, Object>of(
                    "id", def.id(),
                    "name", def.name(),
                    "description", def.description(),
                    "version", def.version(),
                    "author", def.author(),
                    "category", def.category(),
                    "icon", def.icon(),
                    "tags", def.tags(),
                    "installed", installed,
                    "installable", true
            );
        }).toList();

        log.debug("查询市场插件列表: 内置 {} 个, 已安装 {} 个", MarketPluginDef.BUILTIN.size(), installedIds.size());
        return ResponseEntity.ok(list);
    }

    /**
     * 从插件市场安装插件
     * <p>
     * 从后端存储服务下载 JAR 后安装，不再依赖本地市场目录。
     */
    @PostMapping("/{id}/install-from-market")
    public ResponseEntity<?> installFromMarket(@PathVariable String id) {
        log.info("从市场安装插件: id={}", id);
        try {
            MarketPluginDef def = MarketPluginDef.getById(id);
            if (def == null) {
                log.warn("市场插件不存在: id={}", id);
                return ResponseEntity.badRequest().body(Map.of("error", "插件不存在: " + id));
            }
            log.debug("市场插件定义: id={}, name={}, jar={}", def.id(), def.name(), def.jarName());

            // 从后端存储服务下载 JAR
            var client = HttpClient.newHttpClient();
            var downloadUrl = backendBaseUrl + "/api/mcp/market/plugins/" + def.id() + "/download";
            log.info("从后端下载 JAR: url={}", downloadUrl);

            Files.createDirectories(pluginStoreDir);
            Path jarFile = pluginStoreDir.resolve(def.id() + ".jar");

            var jarRequest = HttpRequest.newBuilder()
                    .uri(URI.create(downloadUrl))
                    .GET()
                    .build();
            var jarResponse = client.send(jarRequest, HttpResponse.BodyHandlers.ofInputStream());

            if (jarResponse.statusCode() != 200) {
                log.error("下载 JAR 失败: HTTP {}", jarResponse.statusCode());
                return ResponseEntity.badRequest().body(Map.of("error", "下载 JAR 失败: HTTP " + jarResponse.statusCode()));
            }

            Files.copy(jarResponse.body(), jarFile, StandardCopyOption.REPLACE_EXISTING);
            log.info("JAR 下载成功, path={}, size={}", jarFile, Files.size(jarFile));

            var info = pluginManager.install(jarFile, Map.of());
            log.info("从市场安装插件成功: id={}, name={}", id, def.name());
            return ResponseEntity.ok(info);
        } catch (Throwable e) {
            log.error("从市场安装插件失败: {}", id, e);
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    /**
     * 通过 pluginKey 安装（从存储服务下载 JAR 后安装）
     * <p>
     * 请求体: {"pluginKey": "datetime", "config": {"api_key": "xxx", ...}}
     * 流程: 查询后端获取插件信息 + JAR 下载 URL → 下载 JAR → 安装
     * <p>
     * 如果插件已安装，先卸载旧版本（关闭 ClassLoader 释放文件锁），再安装新版本。
     */
    @PostMapping("/install-by-key")
    public ResponseEntity<?> installByKey(@RequestBody Map<String, Object> body) {
        String pluginKey = (String) body.get("pluginKey");
        if (pluginKey == null || pluginKey.isBlank()) {
            log.warn("install-by-key 请求缺少 pluginKey, body={}", body);
            return ResponseEntity.badRequest().body(Map.of("error", "pluginKey is required"));
        }

        @SuppressWarnings("unchecked")
        Map<String, String> config = body.containsKey("config")
                ? (Map<String, String>) body.get("config")
                : Map.of();

        long startTime = System.currentTimeMillis();
        log.info("===== 开始安装插件: pluginKey={}, configKeys={} =====", pluginKey, config.keySet());

        try {
            // 0. 如果插件已安装，先卸载（关闭 ClassLoader 释放 JAR 文件锁）
            try {
                PluginManager.PluginInfo existing = pluginManager.getInfo(pluginKey);
                if (existing != null) {
                    log.info("插件已安装，先卸载旧版本: pluginKey={}, oldVersion={}", pluginKey, existing.version());
                    pluginManager.uninstall(pluginKey);
                    log.info("旧版本已卸载，JAR 文件锁已释放");
                }
            } catch (Exception e) {
                log.warn("卸载旧版本时出现异常（继续执行安装）: {}", e.getMessage());
            }

            // 1. 查询后端获取插件信息（含 JAR 下载 URL）
            var client = HttpClient.newHttpClient();
            var downloadUrl = backendBaseUrl + "/api/mcp/market/plugins/" + pluginKey + "/download";
            log.info("步骤1/4: 请求后端获取 JAR, url={}", downloadUrl);

            // 2. 验证（预留：license 校验）
            // TODO: license 验证

            // 3. 下载 JAR 到插件存储目录（旧版本已卸载，文件锁已释放，可以直接写入）
            Files.createDirectories(pluginStoreDir);
            Path jarFile = pluginStoreDir.resolve(pluginKey + ".jar");
            var jarRequest = HttpRequest.newBuilder()
                    .uri(URI.create(downloadUrl))
                    .GET()
                    .build();
            log.debug("步骤2/4: 开始下载 JAR...");
            var jarResponse = client.send(jarRequest, HttpResponse.BodyHandlers.ofInputStream());

            if (jarResponse.statusCode() != 200) {
                log.error("步骤2/4 失败: 后端返回 HTTP {}", jarResponse.statusCode());
                return ResponseEntity.badRequest().body(Map.of("error", "下载 JAR 失败: HTTP " + jarResponse.statusCode()));
            }

            Files.copy(jarResponse.body(), jarFile, StandardCopyOption.REPLACE_EXISTING);
            long jarSize = Files.size(jarFile);

            // 计算下载文件的 MD5，与后端记录的 MD5 比对（校验完整性）
            String expectedMd5 = (String) body.get("md5");
            if (expectedMd5 != null && !expectedMd5.isBlank()) {
                java.security.MessageDigest md = java.security.MessageDigest.getInstance("MD5");
                byte[] digest = md.digest(Files.readAllBytes(jarFile));
                String actualMd5 = bytesToHex(digest);
                if (!expectedMd5.equalsIgnoreCase(actualMd5)) {
                    log.error("MD5 校验失败: expected={}, actual={}, jar={}", expectedMd5, actualMd5, jarFile);
                    return ResponseEntity.badRequest().body(Map.of("error", "插件 JAR 完整性校验失败"));
                }
                log.info("MD5 校验通过: {}", actualMd5);
            } else {
                log.warn("后端未提供 MD5，跳过完整性校验");
            }

            log.info("步骤2/4 完成: JAR 下载成功, size={}, md5={}", jarSize, expectedMd5);

            // 4. 安装插件（jarFile 路径与 pluginStoreDir 相同，PluginManager 会跳过复制）
            log.debug("步骤3/4: 开始安装插件...");
            var info = pluginManager.install(jarFile, config);
            // 保存配置 sidecar（重启恢复用）
            pluginManager.saveConfigSidecar(pluginKey, config);
            long elapsed = System.currentTimeMillis() - startTime;
            log.info("步骤4/4 完成: 插件安装成功! pluginKey={}, id={}, name={}, 总耗时={}ms",
                    pluginKey, info.id(), info.name(), elapsed);
            log.info("===== 插件安装完成: {} =====", pluginKey);
            return ResponseEntity.ok(info);
        } catch (Throwable e) {
            log.error("===== 插件安装失败: pluginKey={}, 原因: {} ({}) =====",
                    pluginKey, e.getMessage(), e.getClass().getSimpleName(), e);
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    /**
     * 从市场安装（兼容旧版路径）
     */
    @PostMapping("/install/{marketId}")
    public ResponseEntity<?> installFromMarketOld(@PathVariable String marketId,
                                                   @RequestParam(required = false) String version) {
        return installFromMarket(marketId);
    }

    /**
     * 卸载插件
     * <p>
     * 如果插件未安装（JAR 未加载），也视为卸载成功，不删除 JAR 文件。
     */
    @PostMapping("/{id}/uninstall")
    public ResponseEntity<?> uninstall(@PathVariable String id) {
        log.info("请求卸载插件: id={}", id);
        try {
            pluginManager.uninstall(id);
            log.info("卸载插件成功: id={}", id);
            return ResponseEntity.ok(Map.of("status", "uninstalled"));
        } catch (IllegalArgumentException e) {
            log.warn("插件未安装, 视为卸载成功: id={}", id);
            return ResponseEntity.ok(Map.of("status", "uninstalled"));
        } catch (Throwable e) {
            log.error("卸载插件异常: id={}, error={}", id, e.getMessage(), e);
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    /**
     * 获取已安装插件列表
     */
    @GetMapping
    public ResponseEntity<List<PluginManager.PluginInfo>> list() {
        List<PluginManager.PluginInfo> list = pluginManager.listInstalled();
        log.debug("查询已安装插件列表: 共 {} 个", list.size());
        return ResponseEntity.ok(list);
    }

    // ==================== 实例管理 ====================

    /**
     * 注册插件实例（同个 JAR 不同配置）
     * <p>
     * 请求体: {"instanceId": "123", "pluginKey": "datetime", "config": {"key": "val"}}
     */
    @PostMapping("/instances")
    public ResponseEntity<?> registerInstance(@RequestBody Map<String, Object> body) {
        String instanceId = (String) body.get("instanceId");
        String pluginKey = (String) body.get("pluginKey");
        if (instanceId == null || pluginKey == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "instanceId and pluginKey are required"));
        }

        @SuppressWarnings("unchecked")
        Map<String, String> config = body.containsKey("config")
                ? (Map<String, String>) body.get("config")
                : Map.of();

        log.info("注册插件实例: instanceId={}, pluginKey={}", instanceId, pluginKey);
        try {
            var info = pluginManager.registerInstance(instanceId, pluginKey, config);
            return ResponseEntity.ok(info);
        } catch (Exception e) {
            log.error("注册实例失败: {}", e.getMessage(), e);
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    /**
     * 移除插件实例
     */
    @DeleteMapping("/instances/{instanceId}")
    public ResponseEntity<?> removeInstance(@PathVariable String instanceId) {
        log.info("移除插件实例: instanceId={}", instanceId);
        try {
            pluginManager.removeInstance(instanceId);
            return ResponseEntity.ok(Map.of("status", "removed"));
        } catch (Exception e) {
            log.error("移除实例失败: {}", e.getMessage(), e);
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    /**
     * 列出所有实例
     */
    @GetMapping("/instances")
    public ResponseEntity<List<PluginManager.PluginInfo>> listInstances() {
        return ResponseEntity.ok(pluginManager.listInstances());
    }

    private static String bytesToHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }
}
