package com.ailite.mcp.plugin.market;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.InputStream;
import java.util.jar.JarEntry;
import java.util.jar.JarFile;

/**
 * 从 JAR 中读取 plugin.json 的工具类。
 * <p>
 * 对称于 Python BasePlugin._load_plugin_json()。
 */
public class PluginJsonReader {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    /**
     * 从 JAR 文件中读取 plugin.json 的 JSON 根节点。
     *
     * @param jarPath JAR 文件路径
     * @return plugin.json 的根节点，未找到时返回空对象
     */
    public static JsonNode readPluginJson(java.nio.file.Path jarPath) {
        try (JarFile jar = new JarFile(jarPath.toFile())) {
            JarEntry entry = jar.getJarEntry("plugin.json");
            if (entry == null) {
                // 也检查 META-INF 目录
                entry = jar.getJarEntry("META-INF/plugin.json");
            }
            if (entry == null) {
                return MAPPER.createObjectNode();
            }
            try (InputStream is = jar.getInputStream(entry)) {
                return MAPPER.readTree(is);
            }
        } catch (Exception e) {
            return MAPPER.createObjectNode();
        }
    }

    /**
     * 从 JAR 中读取插件 ID。
     */
    public static String getPluginId(java.nio.file.Path jarPath) {
        JsonNode root = readPluginJson(jarPath);
        JsonNode val = root.get("pluginId");
        return val != null ? val.asText("") : "";
    }

    /**
     * 从 JAR 中读取插件名称。
     */
    public static String getPluginName(java.nio.file.Path jarPath) {
        JsonNode root = readPluginJson(jarPath);
        JsonNode val = root.get("name");
        return val != null ? val.asText("") : "";
    }

    /**
     * 从 JAR 中读取插件版本。
     */
    public static String getPluginVersion(java.nio.file.Path jarPath) {
        JsonNode root = readPluginJson(jarPath);
        JsonNode val = root.get("version");
        return val != null ? val.asText("") : "1.0.0";
    }

    /**
     * 从 JAR 中读取配置 Schema 的 JSON 字符串。
     */
    public static String getConfigSchemaJson(java.nio.file.Path jarPath) {
        JsonNode root = readPluginJson(jarPath);
        JsonNode schema = root.get("configSchema");
        if (schema == null || schema.isNull()) {
            return "[]";
        }
        try {
            return MAPPER.writeValueAsString(schema);
        } catch (Exception e) {
            return "[]";
        }
    }
}
