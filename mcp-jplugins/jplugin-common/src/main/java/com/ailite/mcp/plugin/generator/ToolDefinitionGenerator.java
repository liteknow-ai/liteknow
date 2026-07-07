package com.ailite.mcp.plugin.generator;

import com.ailite.mcp.plugin.api.ConfigFieldDef;
import com.ailite.mcp.plugin.api.McpPlugin;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.method.MethodToolCallbackProvider;

import java.net.URL;
import java.net.URLClassLoader;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.ServiceLoader;

/**
 * 构建时工具定义生成器。
 * <p>
 * 扫描编译后的 class 文件中 @McpTool 注解的方法，自动推导 input_schema/output_schema，
 * 写入 plugin.json 的 toolDefinitions 字段。
 * <p>
 * 在插件项目的 pom.xml 中配置 exec-maven-plugin 在 process-classes 阶段调用此类：
 * <pre>{@code
 * <plugin>
 *     <groupId>org.codehaus.mojo</groupId>
 *     <artifactId>exec-maven-plugin</artifactId>
 *     <executions>
 *         <execution>
 *             <phase>process-classes</phase>
 *             <goals><goal>java</goal></goals>
 *             <configuration>
 *                 <mainClass>com.ailite.mcp.plugin.generator.ToolDefinitionGenerator</mainClass>
 *                 <arguments>
 *                     <argument>${project.build.outputDirectory}</argument>
 *                     <argument>${project.basedir}/src/main/resources/plugin.json</argument>
 *                 </arguments>
 *             </configuration>
 *         </execution>
 *     </executions>
 * </plugin>
 * }</pre>
 * <p>
 * 运行流程：compile → process-classes (生成 toolDefinitions) → package (打包含完整 plugin.json 的 JAR)
 */
public class ToolDefinitionGenerator {

    public static void main(String[] args) throws Exception {
        if (args.length < 2) {
            System.err.println("Usage: ToolDefinitionGenerator <classesDir> <pluginJsonPath>");
            System.exit(1);
        }

        Path classesDir = Path.of(args[0]);
        Path pluginJsonPath = Path.of(args[1]);
        ObjectMapper mapper = new ObjectMapper();

        // 1. 加载编译后的 class
        try (URLClassLoader loader = new URLClassLoader(
                new URL[]{classesDir.toUri().toURL()},
                ToolDefinitionGenerator.class.getClassLoader())) {

            // 2. 通过 ServiceLoader 发现 McpPlugin 实现
            ServiceLoader<McpPlugin> plugins = ServiceLoader.load(McpPlugin.class, loader);
            ArrayNode toolsArray = mapper.createArrayNode();
            ArrayNode configArray = mapper.createArrayNode();

            for (McpPlugin plugin : plugins) {
                // 3. 通过 MethodToolCallbackProvider 扫描 @Tool 方法生成 ToolCallback
                ToolCallback[] callbacks = MethodToolCallbackProvider.builder()
                        .toolObjects(plugin)
                        .build()
                        .getToolCallbacks();
                for (ToolCallback cb : callbacks) {
                    ObjectNode toolNode = mapper.createObjectNode();
                    toolNode.put("name", cb.getToolDefinition().name());
                    toolNode.put("description", cb.getToolDefinition().description());

                    // 4. input_schema 由 MethodToolCallbackProvider 自动推导，以 JSON 字符串形式提供
                    //    需要解析为 JsonNode，通过 .set() 设置为子节点以保证序列化为 JSON 对象而非转义字符串
                    String schemaStr = cb.getToolDefinition().inputSchema();
                    if (schemaStr != null && !schemaStr.isBlank()) {
                        toolNode.set("input_schema", mapper.readTree(schemaStr));
                    } else {
                        toolNode.set("input_schema", mapper.createObjectNode());
                    }

                    toolsArray.add(toolNode);
                }

                // 6. 调用 getConfigSchema() 生成 configSchema
                List<ConfigFieldDef> configFields = plugin.getConfigSchema();
                for (ConfigFieldDef field : configFields) {
                    ObjectNode fieldNode = mapper.createObjectNode();
                    fieldNode.put("key", field.key());
                    fieldNode.put("label", field.label());
                    fieldNode.put("type", field.type());
                    fieldNode.put("required", field.required());
                    if (field.defaultValue() != null) fieldNode.put("default_value", field.defaultValue());
                    if (field.description() != null) fieldNode.put("description", field.description());
                    if (field.options() != null && !field.options().isEmpty()) {
                        ArrayNode opts = mapper.createArrayNode();
                        for (ConfigFieldDef.Option opt : field.options()) {
                            ObjectNode o = mapper.createObjectNode();
                            o.put("label", opt.label());
                            o.put("value", opt.value());
                            opts.add(o);
                        }
                        fieldNode.set("options", opts);
                    }
                    if (field.visibleWhen() != null) {
                        ObjectNode vw = mapper.createObjectNode();
                        vw.put("field", field.visibleWhen().field());
                        vw.put("equals", field.visibleWhen().equals());
                        fieldNode.set("visibleWhen", vw);
                    }
                    configArray.add(fieldNode);
                }
            }

            // 7. 读取已有 plugin.json，写入 toolDefinitions + configSchema
            if (!pluginJsonPath.toFile().exists()) {
                System.err.println("plugin.json not found at: " + pluginJsonPath);
                System.exit(1);
            }

            JsonNode root = mapper.readTree(pluginJsonPath.toFile());
            ((ObjectNode) root).set("toolDefinitions", toolsArray);
            ((ObjectNode) root).set("configSchema", configArray);

            // 递归排序所有 ObjectNode 的键名，确保每次构建输出完全一致
            JsonNode sorted = sortObjectNode((ObjectNode) root);

            // 写入源目录（版本管理用）
            mapper.writerWithDefaultPrettyPrinter().writeValue(pluginJsonPath.toFile(), sorted);

            // 同时写入构建输出目录（打包用，因为 resources:resources 在 process-classes 之前已执行）
            Path outputPluginJson = classesDir.resolve("plugin.json");
            mapper.writerWithDefaultPrettyPrinter().writeValue(outputPluginJson.toFile(), sorted);

            System.out.println("Generated " + toolsArray.size() + " tool definitions + "
                    + configArray.size() + " config fields → " + pluginJsonPath);
        }
    }

    /**
     * 递归排序 ObjectNode 的所有键名（字母序），
     * 确保每次生成的 plugin.json 字段顺序完全一致，避免 git 无效变更。
     */
    static JsonNode sortObjectNode(ObjectNode node) {
        ObjectNode sorted = JsonNodeFactory.instance.objectNode();
        List<String> keys = new ArrayList<>();
        node.fieldNames().forEachRemaining(keys::add);
        Collections.sort(keys);
        for (String key : keys) {
            JsonNode value = node.get(key);
            if (value instanceof ObjectNode on) {
                sorted.set(key, sortObjectNode(on));
            } else if (value instanceof ArrayNode an) {
                sorted.set(key, sortArrayNode(an));
            } else {
                sorted.set(key, value);
            }
        }
        return sorted;
    }

    private static ArrayNode sortArrayNode(ArrayNode array) {
        ArrayNode sorted = JsonNodeFactory.instance.arrayNode();
        for (JsonNode element : array) {
            if (element instanceof ObjectNode on) {
                sorted.add(sortObjectNode(on));
            } else if (element instanceof ArrayNode an) {
                sorted.add(sortArrayNode(an));
            } else {
                sorted.add(element);
            }
        }
        return sorted;
    }
}
