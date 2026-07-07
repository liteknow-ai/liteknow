package com.ailite.config;

import com.alibaba.fastjson2.JSON;
import com.ailite.common.Result;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.io.IOException;

/**
 * 游客权限拦截器
 *
 * 游客角色(guest)只能查看系统，不能执行任何修改操作。
 * 此拦截器拦截所有 POST/PUT/DELETE 请求，如果用户角色为 guest 则拒绝访问。
 *
 * 允许游客访问的接口:
 * - GET 请求 (所有查看操作)
 * - POST /auth/login (登录接口)
 */
@Slf4j
@Component
public class GuestPermissionInterceptor implements HandlerInterceptor {

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws IOException {
        // 只拦截写操作
        String method = request.getMethod();
        if (!"POST".equals(method) && !"PUT".equals(method) && !"DELETE".equals(method)) {
            return true; // GET 等读操作放行
        }

        // 获取用户角色
        String role = (String) request.getAttribute("role");
        if (role == null) {
            return true; // 未登录用户由 SecurityConfig 处理，这里放行
        }

        // 游客角色不能执行写操作
        if ("guest".equals(role)) {
            log.warn("游客用户尝试执行写操作被拦截: method={}, uri={}", method, request.getRequestURI());

            response.setStatus(HttpServletResponse.SC_FORBIDDEN);
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write(JSON.toJSONString(Result.fail(403, "游客用户无修改权限，只能查看系统")));
            return false;
        }

        return true; // 其他角色放行
    }
}