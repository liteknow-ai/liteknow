package com.ailite.mcp.plugin.manager.wrapper;

import com.ailite.mcp.plugin.manager.DynamicToolRegistry;
import org.springframework.ai.chat.model.ToolContext;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.definition.DefaultToolDefinition;
import org.springframework.ai.tool.definition.ToolDefinition;
import org.springframework.ai.tool.metadata.ToolMetadata;

import java.util.Objects;

/**
 * 带前缀的 ToolCallback 包装器。
 * <p>
 * 将原始工具的 {@code getToolDefinition()} 返回的工具名前加上 {@code ownerId:} 前缀，
 * 使得在 MCP 协议层面所有工具名全局唯一，从而支持多实例同名工具的正确路由。
 * {@code call()} 方法直接委托给原始 callback，工具执行逻辑不受前缀影响。
 */
public class PrefixedToolCallback implements ToolCallback {

    private final ToolCallback delegate;
    private final ToolDefinition prefixedDefinition;

    public PrefixedToolCallback(ToolCallback delegate, String ownerId) {
        this.delegate = Objects.requireNonNull(delegate);
        ToolDefinition orig = delegate.getToolDefinition();
        String prefixedName = DynamicToolRegistry.buildUniqueName(ownerId, orig.name());
        this.prefixedDefinition = new DefaultToolDefinition(prefixedName, orig.description(), orig.inputSchema());
    }

    @Override
    public ToolDefinition getToolDefinition() {
        return prefixedDefinition;
    }

    @Override
    public ToolMetadata getToolMetadata() {
        return delegate.getToolMetadata();
    }

    @Override
    public String call(String input) {
        return delegate.call(input);
    }

    @Override
    public String call(String input, ToolContext context) {
        return delegate.call(input, context);
    }

    @Override
    public String toString() {
        return "PrefixedToolCallback{" + prefixedDefinition.name() + " -> " + delegate + "}";
    }
}
