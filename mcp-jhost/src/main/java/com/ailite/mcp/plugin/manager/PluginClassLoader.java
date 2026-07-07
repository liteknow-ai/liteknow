package com.ailite.mcp.plugin.manager;

import com.ailite.mcp.plugin.api.McpPlugin;

import java.net.URL;
import java.net.URLClassLoader;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/**
 * 插件专用的 URLClassLoader。
 * <p>
 * 负责加载插件 JAR 及其依赖（如 JDBC 驱动 JAR），
 * 以 {@link McpPlugin} 的 ClassLoader 为父加载器。
 */
public class PluginClassLoader extends URLClassLoader {

    public PluginClassLoader(Path pluginJar, List<Path> driverJars) {
        super(buildUrls(pluginJar, driverJars), McpPlugin.class.getClassLoader());
    }

    public PluginClassLoader(Path pluginJar) {
        this(pluginJar, List.of());
    }

    private static URL[] buildUrls(Path pluginJar, List<Path> driverJars) {
        List<URL> urls = new ArrayList<>();
        try {
            urls.add(pluginJar.toUri().toURL());
            for (Path driverJar : driverJars) {
                urls.add(driverJar.toUri().toURL());
            }
        } catch (Exception e) {
            throw new RuntimeException("构建 ClassLoader URL 失败", e);
        }
        return urls.toArray(new URL[0]);
    }
}
