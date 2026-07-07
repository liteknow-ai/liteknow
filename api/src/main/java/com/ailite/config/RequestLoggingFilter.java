package com.ailite.config;

import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.Ordered;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.AbstractRequestLoggingFilter;

/**
 * HTTP 请求日志过滤器
 *
 * 基于 Spring 内置 AbstractRequestLoggingFilter，自动拼接请求地址、参数、客户端信息。
 */
@Slf4j
@Component
public class RequestLoggingFilter extends AbstractRequestLoggingFilter {

    public RequestLoggingFilter() {
        setIncludeQueryString(true);
        setIncludeClientInfo(true);
        setIncludeHeaders(false);
        setIncludePayload(false);
        setAfterMessagePrefix("");

        // 设置日志级别（before 请求时不记录，只在 after 记录）
        setBeforeMessagePrefix("");
        setBeforeMessageSuffix("");
    }

    @Override
    protected boolean shouldLog(HttpServletRequest request) {
        String path = request.getRequestURI();
        return !path.startsWith("/health")
                && !path.startsWith("/actuator")
                && !path.startsWith("/h2-console");
    }

    @Override
    protected void beforeRequest(HttpServletRequest request, String message) {
        // 不记录请求前日志，减少输出量
    }

    @Override
    protected void afterRequest(HttpServletRequest request, String message) {
        // 只记录非静态资源请求
        String uri = request.getRequestURI();
        if (isStaticResource(uri)) {
            return;
        }

        Object userIdAttr = request.getAttribute("userId");
        String userId = userIdAttr != null ? userIdAttr.toString() : "-";
        log.info("[{}] {} user={}", request.getMethod(), message, userId);
    }

    private boolean isStaticResource(String uri) {
        return uri.matches(".*\\.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$");
    }
}
