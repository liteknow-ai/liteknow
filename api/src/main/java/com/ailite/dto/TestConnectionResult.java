package com.ailite.dto;

/**
 * MCP Server 测试连接结果（无副作用测试，不写库）
 */
public record TestConnectionResult(
        boolean ok,
        String message,
        Integer toolCount,
        String serverName
) {}
