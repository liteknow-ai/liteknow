package com.ailite.mcp.plugin.manager;

import com.ailite.mcp.plugin.api.McpPlugin;
import com.ailite.mcp.plugin.market.PluginJsonReader;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.method.MethodToolCallbackProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URLClassLoader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.List;
import java.util.Map;
import java.util.ServiceLoader;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * 插件管理器。
 * <p>
 * 管理动态加载的 MCP 插件（外部 JAR），支持多实例：
 * <ul>
 *   <li>installed: pluginId → InstalledPlugin（JAR 级别安装）</li>
 *   <li>instanceMap: instanceId → InstalledPlugin（实例级别加载）</li>
 * </ul>
 * <p>
 * 工具通过 {@link MethodToolCallbackProvider} 扫描 {@code @Tool} 注解自动发现，
 * 无需插件手动注册工具。
 */
@Component
public class PluginManager {

    private static final Logger log = LoggerFactory.getLogger(PluginManager.class);

    private final DynamicToolRegistry registry;
    private final Path pluginStoreDir;
    private final ApplicationEventPublisher eventPublisher;
    private final ConcurrentMap<String, InstalledPlugin> installed = new ConcurrentHashMap<>();
    // instanceId → InstalledPlugin（多实例支持，每个实例独享 ClassLoader + config）
    private final ConcurrentMap<String, InstalledPlugin> instanceMap = new ConcurrentHashMap<>();

    public PluginManager(DynamicToolRegistry registry,
                         @Value("${plugin.store-dir:plugins}") String storeDir,
                         ApplicationEventPublisher eventPublisher) {
        this.registry = registry;
        this.pluginStoreDir = Path.of(storeDir);
        this.eventPublisher = eventPublisher;
    }

    public record PluginInfo(String id, String name, String version, String status) {}

    /**
     * 安装插件 JAR。
     * 从 JAR 中通过 ServiceLoader 加载 McpPlugin 实现，
     * 调用 init(config)，然后通过 MethodToolCallbackProvider 扫描 @Tool 注解注册工具。
     */
    public synchronized PluginInfo install(Path jarPath, Map<String, String> config) {
        URLClassLoader cl = null;
        try {
            long startTime = System.currentTimeMillis();
            String jarName = jarPath.getFileName().toString();
            log.info("开始安装插件, jar={}, size={}", jarName, Files.size(jarPath));

            Files.createDirectories(pluginStoreDir);
            Path storedJar = pluginStoreDir.resolve(jarName);
            if (!jarPath.toAbsolutePath().normalize().equals(storedJar.toAbsolutePath().normalize())) {
                Files.copy(jarPath, storedJar, StandardCopyOption.REPLACE_EXISTING);
                log.debug("JAR 已复制到持久化目录: {}", storedJar);
            } else {
                log.debug("JAR 已在持久化目录, 跳过复制: {}", storedJar);
            }

            cl = new PluginClassLoader(storedJar);
            log.debug("ClassLoader 创建完成");

            com.fasterxml.jackson.databind.JsonNode pluginMeta = PluginJsonReader.readPluginJson(jarPath);
            String pluginId = pluginMeta.has("pluginId")
                    ? pluginMeta.get("pluginId").asText()
                    : jarName.substring(0, jarName.length() - 4);
            String pluginName = pluginMeta.has("name")
                    ? pluginMeta.get("name").asText() : pluginId;
            String pluginVersion = pluginMeta.has("version")
                    ? pluginMeta.get("version").asText() : "0.0.0";

            log.info("plugin.json 元数据: id={}, name={}, version={}", pluginId, pluginName, pluginVersion);

            McpPlugin plugin = ServiceLoader.load(McpPlugin.class, cl)
                    .findFirst()
                    .orElseThrow(() -> new IllegalArgumentException("未找到 McpPlugin SPI 实现"));

            if (installed.containsKey(pluginId)) {
                throw new IllegalStateException("插件已安装: " + pluginId);
            }

            plugin.init(config);
            log.debug("插件 init() 调用完成");

            // 通过 MethodToolCallbackProvider 扫描 @Tool 注解注册工具
            ToolCallback[] callbacks = MethodToolCallbackProvider.builder()
                    .toolObjects(plugin)
                    .build()
                    .getToolCallbacks();
            registry.register(pluginId, callbacks);
            log.debug("已注册 {} 个工具 (通过 @Tool 注解)", callbacks.length);

            var info = new PluginInfo(pluginId, pluginName, pluginVersion, "installed");
            installed.put(pluginId, new InstalledPlugin(plugin, cl, info));

            notifyToolListChanged();
            long elapsed = System.currentTimeMillis() - startTime;
            log.info("插件安装成功: id={}, name={}, version={}, tools={}, 耗时={}ms",
                    pluginId, pluginName, pluginVersion, callbacks.length, elapsed);
            return info;
        } catch (Throwable e) {
            if (cl != null) {
                try { cl.close(); } catch (Exception ignored) {}
            }
            log.error("插件安装失败: {} ({}), 原因: {}", jarPath, e.getClass().getSimpleName(), e.getMessage());
            throw new RuntimeException("插件安装失败: " + e.getMessage(), e);
        }
    }

    public synchronized void uninstall(String pluginId) {
        long startTime = System.currentTimeMillis();
        log.info("开始卸载插件: id={}", pluginId);

        removeInstancesByPluginId(pluginId);

        InstalledPlugin ip = installed.remove(pluginId);
        if (ip == null) {
            log.warn("插件未安装, 无法卸载: id={}", pluginId);
            throw new IllegalArgumentException("插件未安装: " + pluginId);
        }

        try {
            registry.unregister(pluginId);
            ip.plugin().destroy();
            notifyToolListChanged();
            long elapsed = System.currentTimeMillis() - startTime;
            log.info("插件卸载成功: id={}, tools={}, 耗时={}ms",
                    pluginId, ip.info().name(), elapsed);
        } catch (Exception e) {
            log.error("插件卸载失败: {}, 原因: {}", pluginId, e.getMessage(), e);
        } finally {
            if (ip.refCount().get() > 0) {
                log.warn("插件 {} 仍有 {} 个调用在执行, 延迟关闭 ClassLoader", pluginId, ip.refCount().get());
                ip.setPendingRemoval(true);
                return;
            }
            closeClassLoader(ip);
        }
    }

    public PluginRef acquire(String toolName) {
        ToolCallback callback = registry.getTool(toolName);
        if (callback == null) {
            throw new IllegalArgumentException("tool not found: " + toolName);
        }
        String pluginId = registry.getOwner(toolName);
        if (pluginId == null) {
            throw new IllegalStateException("tool 无归属插件: " + toolName);
        }
        InstalledPlugin ip = installed.get(pluginId);
        if (ip == null) {
            throw new IllegalStateException("插件未安装: " + pluginId);
        }
        ip.refCount().incrementAndGet();
        return new PluginRef(ip, callback);
    }

    public void release(PluginRef ref) {
        int remains = ref.owner().refCount().decrementAndGet();
        if (remains == 0 && ref.owner().isPendingRemoval()) {
            closeClassLoader(ref.owner());
        }
    }

    public record PluginRef(InstalledPlugin owner, ToolCallback callback) {}

    /**
     * 注册一个插件实例（同一个 JAR 不同配置）。
     */
    public synchronized PluginInfo registerInstance(String instanceId, String pluginKey, Map<String, String> config) {
        InstalledPlugin baseIp = installed.values().stream()
                .filter(ip -> ip.info().id().equals(pluginKey))
                .findFirst()
                .orElse(null);
        if (baseIp == null) {
            throw new IllegalArgumentException("插件未安装: " + pluginKey);
        }

        String jarName = pluginKey + ".jar";
        Path jarPath = pluginStoreDir.resolve(jarName);
        if (!Files.exists(jarPath)) {
            throw new IllegalStateException("JAR 文件不存在: " + jarPath);
        }

        try {
            URLClassLoader cl = new PluginClassLoader(jarPath);

            McpPlugin plugin = ServiceLoader.load(McpPlugin.class, cl)
                    .findFirst()
                    .orElseThrow(() -> new IllegalArgumentException("未找到 McpPlugin SPI 实现"));

            plugin.init(config);

            // 通过 MethodToolCallbackProvider 扫描 @Tool 注解
            ToolCallback[] callbacks = MethodToolCallbackProvider.builder()
                    .toolObjects(plugin)
                    .build()
                    .getToolCallbacks();
            registry.register(instanceId, callbacks);

            var info = new PluginInfo(pluginKey, baseIp.info().name(), baseIp.info().version(), "instanced");
            var inst = new InstalledPlugin(plugin, cl, info);
            instanceMap.put(instanceId, inst);

            notifyToolListChanged();
            log.info("插件实例注册成功: instanceId={}, pluginKey={}, tools={}",
                    instanceId, pluginKey, callbacks.length);
            return info;
        } catch (Exception e) {
            log.error("插件实例注册失败: instanceId={}, pluginKey={}", instanceId, pluginKey, e);
            throw new RuntimeException("实例注册失败: " + e.getMessage(), e);
        }
    }

    public synchronized void removeInstance(String instanceId) {
        InstalledPlugin ip = instanceMap.remove(instanceId);
        if (ip == null) return;
        try {
            registry.unregister(instanceId);
            ip.plugin().destroy();
            notifyToolListChanged();
        } catch (Exception e) {
            log.error("移除实例失败: instanceId={}", instanceId, e);
        } finally {
            closeClassLoader(ip);
        }
    }

    private void removeInstancesByPluginId(String pluginId) {
        List<String> toRemove = instanceMap.entrySet().stream()
                .filter(e -> e.getValue().info().id().equals(pluginId))
                .map(Map.Entry::getKey)
                .toList();
        for (String iid : toRemove) removeInstance(iid);
    }

    public List<PluginInfo> listInstances() {
        return instanceMap.values().stream().map(InstalledPlugin::info).toList();
    }

    public static class InstalledPlugin {
        private final McpPlugin plugin;
        private final URLClassLoader classLoader;
        private final PluginInfo info;
        private final AtomicInteger refCount = new AtomicInteger(0);
        private volatile boolean pendingRemoval = false;

        public InstalledPlugin(McpPlugin plugin, URLClassLoader classLoader, PluginInfo info) {
            this.plugin = plugin;
            this.classLoader = classLoader;
            this.info = info;
        }

        public McpPlugin plugin() { return plugin; }
        public URLClassLoader classLoader() { return classLoader; }
        public PluginInfo info() { return info; }
        public AtomicInteger refCount() { return refCount; }
        public boolean isPendingRemoval() { return pendingRemoval; }
        public void setPendingRemoval(boolean v) { this.pendingRemoval = v; }
    }

    private void closeClassLoader(InstalledPlugin ip) {
        try { ip.classLoader().close(); }
        catch (IOException e) { log.warn("关闭 ClassLoader 失败: {}", ip.info().id(), e); }
    }

    private void notifyToolListChanged() {
        eventPublisher.publishEvent(new ToolListChangedEvent(this));
    }

    public List<PluginInfo> listInstalled() {
        return installed.values().stream().map(InstalledPlugin::info).toList();
    }

    public PluginInfo getInfo(String pluginId) {
        InstalledPlugin ip = installed.get(pluginId);
        return ip != null ? ip.info() : null;
    }

    @PostConstruct
    public void loadInstalledPlugins() {
        log.info("=== 插件系统初始化 ===");
        try {
            if (Files.exists(pluginStoreDir)) {
                List<Path> jars = Files.list(pluginStoreDir)
                        .filter(p -> p.toString().endsWith(".jar"))
                        .toList();
                ObjectMapper mapper = new ObjectMapper();
                for (Path jarPath : jars) {
                    try {
                        String pluginKey = PluginJsonReader.getPluginId(jarPath);
                        if (pluginKey.isEmpty()) {
                            String jarName = jarPath.getFileName().toString();
                            pluginKey = jarName.substring(0, jarName.length() - 4);
                        }
                        Path configPath = pluginStoreDir.resolve(pluginKey + ".config.json");
                        Map<String, String> config = Map.of();
                        if (Files.exists(configPath)) {
                            config = mapper.readValue(configPath.toFile(),
                                    new TypeReference<Map<String, String>>() {});
                        }
                        install(jarPath, config);
                    } catch (Exception e) {
                        log.warn("加载插件失败: {} ({})", jarPath, e.getMessage());
                    }
                }
            } else {
                Files.createDirectories(pluginStoreDir);
            }
        } catch (IOException e) {
            log.warn("扫描插件存储目录失败: {}", e.getMessage());
        }
        log.info("=== 插件系统初始化完成 ===");
    }

    public void saveConfigSidecar(String pluginKey, Map<String, String> config) {
        if (config == null || config.isEmpty()) return;
        try {
            ObjectMapper mapper = new ObjectMapper();
            Path configPath = pluginStoreDir.resolve(pluginKey + ".config.json");
            mapper.writerWithDefaultPrettyPrinter().writeValue(configPath.toFile(), config);
        } catch (IOException e) {
            log.warn("保存配置 sidecar 失败: pluginKey={}", pluginKey, e);
        }
    }
}
