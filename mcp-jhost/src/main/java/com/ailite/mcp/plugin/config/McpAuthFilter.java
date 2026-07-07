package com.ailite.mcp.plugin.config;

import jakarta.servlet.*;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import java.io.IOException;

/**
 * MCP 内部认证 Filter — Bearer Token 校验。
 * <p>
 * 校验所有 /mcp/* 和 /api/plugins/* 请求的 {@code Authorization: Bearer <token>} 头，
 * token 由配置项 {@code ailite.mcp.internal-token} 设定（与后端共享）。
 */
@Component
@Order(1)
public class McpAuthFilter implements Filter {

    private static final Logger log = LoggerFactory.getLogger(McpAuthFilter.class);

    private final String expectedToken;

    public McpAuthFilter(@Value("${ailite.mcp.internal-token:}") String internalToken) {
        this.expectedToken = internalToken;
        if (internalToken != null && !internalToken.isBlank()) {
            log.info("MCP 内部认证已启用（token={}…）",
                    internalToken.length() > 8 ? internalToken.substring(0, 8) : internalToken);
        } else {
            log.warn("MCP 内部认证未配置（ailite.mcp.internal-token 为空），仅适用于开发环境");
        }
    }

    @Override
    public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain)
            throws IOException, ServletException {

        HttpServletRequest req = (HttpServletRequest) request;
        HttpServletResponse resp = (HttpServletResponse) response;
        String path = req.getRequestURI();

        // 只保护 MCP 和插件管理 API
        if (!path.startsWith("/mcp/") && !path.startsWith("/api/plugins/")) {
            chain.doFilter(request, response);
            return;
        }

        // 如果没有配置 token，跳过认证（开发模式）
        if (expectedToken == null || expectedToken.isBlank()) {
            chain.doFilter(request, response);
            return;
        }

        String authHeader = req.getHeader("Authorization");
        String expected = "Bearer " + expectedToken;

        if (!expected.equals(authHeader)) {
            log.warn("认证失败: method={} path={} remote={}", req.getMethod(), path, req.getRemoteAddr());
            resp.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            resp.setContentType("text/plain;charset=UTF-8");
            resp.getWriter().write("Unauthorized");
            return;
        }

        chain.doFilter(request, response);
    }
}
