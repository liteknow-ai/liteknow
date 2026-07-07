package com.ailite.mcp.plugin.api;

import java.util.List;
import java.util.Map;

/**
 * MCP 插件 SPI 标记接口。
 * <p>
 * 工具由 {@code @Tool} 注解声明（{@code spring-ai-model}），
 * jhost 的 PluginManager 通过 ServiceLoader 加载此接口的实现后，
 * 调用 {@code MethodToolCallbackProvider.builder().toolObjects(plugin).build().getToolCallbacks()}
 * 扫描 {@code @Tool} 注解方法注册工具。
 * <p>
 * 示例：
 * <pre>{@code
 * public class MyPlugin implements McpPlugin {
 *     @Tool(description = "获取当前时间")
 *     public String getCurrentTime(
 *             @ToolParam(description = "时区") @Nullable String timezone) {
 *         return LocalDateTime.now().toString();
 *     }
 * }
 * }</pre>
 */
public interface McpPlugin {

    /**
     * 初始化插件，传入管理员配置。
     * 插件在此方法中根据配置创建客户端连接等。
     * 默认实现为空，不强制覆盖。
     */
    default void init(Map<String, String> config) {
    }

    /**
     * 销毁插件，释放资源。
     * 默认实现为空，不强制覆盖。
     */
    default void destroy() {
    }

    /**
     * 返回插件所需的配置字段定义列表。
     * 前端据此动态渲染安装配置表单，用户填写后通过 install API 传入。
     * 默认返回空列表（无需配置），不强制实现类覆盖。
     */
    default List<ConfigFieldDef> getConfigSchema() {
        return List.of();
    }
}
