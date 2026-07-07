package com.ailite.config;

import com.alibaba.fastjson2.JSON;
import com.ailite.common.Result;
import com.ailite.common.ResultCode;
import com.ailite.common.util.JwtUtil;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.stereotype.Component;

import java.io.IOException;

/**
 * 自定义认证入口点 - 处理未认证用户访问受保护资源的情况
 *
 * 区分两种场景:
 * 1. 未携带Token或Token无效: 返回401 UNAUTHORIZED
 * 2. Token已过期: 返回1005 TOKEN_EXPIRED，提示用户重新登录
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class CustomAuthenticationEntryPoint implements AuthenticationEntryPoint {

    private final JwtUtil jwtUtil;

    @Override
    public void commence(HttpServletRequest request,
                         HttpServletResponse response,
                         AuthenticationException authException) throws IOException {

        // 检查请求中是否携带了Token
        String token = extractToken(request);

        response.setContentType("application/json;charset=UTF-8");
        response.setStatus(HttpServletResponse.SC_OK); // HTTP状态码返回200，业务码区分错误

        Result<Void> result;

        if (token != null) {
            // 携带了Token但认证失败，检查是否过期
            try {
                if (jwtUtil.isExpired(token)) {
                    log.warn("禁止访问, [Token过期] {} | Token已过期，需要重新登录", getRequestInfo(request));
                    result = Result.fail(ResultCode.TOKEN_EXPIRED.getCode(), "登录已过期，请重新登录");
                } else {
                    // Token未过期但认证失败，可能是Token无效
                    log.warn("禁止访问, [Token无效] {} | Token格式无效或签名错误: {}",
                            getRequestInfo(request), authException.getMessage());
                    result = Result.fail(ResultCode.TOKEN_INVALID.getCode(), "Token无效或已过期");
                }
            } catch (Exception e) {
                log.warn("禁止访问, [Token解析失败] {} | 无法解析Token: {}", getRequestInfo(request), e.getMessage());
                result = Result.fail(ResultCode.TOKEN_INVALID.getCode(), "Token无效或已过期");
            }
        } else {
            // 未携带Token，需要先登录
            log.warn("禁止访问, [未认证访问] {} | 未携带Token访问受保护资源", getRequestInfo(request));
            result = Result.fail(ResultCode.UNAUTHORIZED.getCode(), "未认证，请先登录");
        }

        response.getWriter().write(JSON.toJSONString(result));
    }

    private String extractToken(HttpServletRequest request) {
        String bearerToken = request.getHeader("Authorization");
        if (bearerToken != null && bearerToken.startsWith("Bearer ")) {
            return bearerToken.substring(7);
        }
        return null;
    }

    private String getRequestInfo(HttpServletRequest request) {
        if (request == null) {
            return "[未知请求]";
        }
        return String.format("[%s %s]", request.getMethod(), request.getRequestURI());
    }
}