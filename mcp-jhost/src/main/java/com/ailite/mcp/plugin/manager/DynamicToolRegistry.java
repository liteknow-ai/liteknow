package com.ailite.mcp.plugin.manager;

import com.ailite.mcp.plugin.manager.wrapper.PrefixedToolCallback;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

/**
 * 动态工具注册表。
 * 管理通过 MethodToolCallbackProvider 扫描 {@code @Tool} 注解注册的工具。
 * 按 owner（pluginId 或 instanceId）分组，支持按 owner 批量注销。
 * <p>
 * 工具名自动加上 ownerId 前缀（格式：{ownerId}.{toolName}），确保多实例同名工具不冲突。
 */
@Component
public class DynamicToolRegistry {

    private static final Logger log = LoggerFactory.getLogger(DynamicToolRegistry.class);

    /** 完整注册键 → callback（key = ownerId.toolName） */
    private final ConcurrentMap<String, ToolCallback> tools = new ConcurrentHashMap<>();
    /** 完整注册键 → ownerId */
    private final ConcurrentMap<String, String> toolOwners = new ConcurrentHashMap<>();

    /**
     * 注册一个 owner（插件/实例）的全部工具。
     * 工具名自动加上 ownerId 前缀，避免多实例同名工具相互覆盖。
     */
    public void register(String ownerId, ToolCallback[] callbacks) {
        for (ToolCallback cb : callbacks) {
            String origName = cb.getToolDefinition().name();
            String uniqueName = buildUniqueName(ownerId, origName);
            // 包装 ToolCallback，使其 getToolDefinition() 返回带前缀的工具名，
            // 这样 MCP 协议层面的 tools/list 和 tools/call 都能正确路由
            ToolCallback prefixed = new PrefixedToolCallback(cb, ownerId);
            toolOwners.put(uniqueName, ownerId);
            tools.put(uniqueName, prefixed);
        }
        if (callbacks.length > 0) {
            log.info("注册工具: ownerId={}, tools={}", ownerId,
                    java.util.Arrays.stream(callbacks)
                            .map(c -> c.getToolDefinition().name())
                            .toList());
        }
    }

    /**
     * 注销一个 owner 的全部工具。
     * 根据注册键前缀匹配：ownerId → 匹配 ownerId.toolName 格式的所有键。
     */
    public void unregister(String ownerId) {
        List<String> removed = tools.keySet().stream()
                .filter(key -> key.startsWith(ownerId + "."))
                .toList();
        removed.forEach(key -> {
            toolOwners.remove(key);
            tools.remove(key);
        });
        if (!removed.isEmpty()) {
            log.info("注销工具: ownerId={}, tools={}", ownerId, removed);
        }
    }

    /**
     * 获取所有注册的工具（包装后，工具名已包含前缀）。
     */
    public List<ToolCallback> getAllTools() {
        return List.copyOf(tools.values());
    }

    /**
     * 按完整注册键获取 ToolCallback（键格式：ownerId.toolName）。
     */
    public ToolCallback getTool(String uniqueName) {
        return tools.get(uniqueName);
    }

    /**
     * 根据原始工具名（无前缀）查找 ToolCallback。
     * 遍历所有已注册工具，匹配去除前缀后的工具名。
     * 适用于已知 ownerId 的场景。
     */
    public ToolCallback getToolByOwnerAndName(String ownerId, String toolName) {
        return tools.get(buildUniqueName(ownerId, toolName));
    }

    /**
     * 获取工具所属的 owner 标识。
     */
    public String getOwner(String uniqueName) {
        return toolOwners.get(uniqueName);
    }

    /**
     * 获取指定 owner 的所有工具名（完整注册键列表）。
     */
    public List<String> getToolNamesByOwner(String ownerId) {
        return tools.keySet().stream()
                .filter(key -> key.startsWith(ownerId + "."))
                .toList();
    }

    /**
     * 构建唯一注册键。
     */
    public static String buildUniqueName(String ownerId, String toolName) {
        return ownerId + "." + toolName;
    }

    /**
     * 从唯一注册键中提取原始工具名（去掉 ownerId: 前缀）。
     */
    public static String extractToolName(String uniqueName) {
        int idx = uniqueName.indexOf('.');
        return idx >= 0 ? uniqueName.substring(idx + 1) : uniqueName;
    }

    /**
     * 从唯一注册键中提取 ownerId。
     */
    public static String extractOwnerId(String uniqueName) {
        int idx = uniqueName.indexOf('.');
        return idx >= 0 ? uniqueName.substring(0, idx) : uniqueName;
    }
}
