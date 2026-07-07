package com.ailite.common.aspect;

import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.ResultCode;
import com.ailite.common.exception.BusinessException;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.aspectj.lang.JoinPoint;
import org.aspectj.lang.annotation.Aspect;
import org.aspectj.lang.annotation.Before;
import org.aspectj.lang.reflect.MethodSignature;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 权限码校验切面：从 JWT 中取出登录时缓存的权限码，检查当前用户是否拥有指定的权限码。
 * 权限码在登录时写入 JWT，无需每次请求查库。
 */
@Slf4j
@Aspect
@Component
public class PermissionAspect {

    @Before("@annotation(com.ailite.common.annotation.RequirePermission) || @within(com.ailite.common.annotation.RequirePermission)")
    public void checkPermission(JoinPoint point) {
        RequirePermission annotation = null;

        MethodSignature sig = (MethodSignature) point.getSignature();
        if (sig.getMethod().isAnnotationPresent(RequirePermission.class)) {
            annotation = sig.getMethod().getAnnotation(RequirePermission.class);
        } else if (point.getTarget().getClass().isAnnotationPresent(RequirePermission.class)) {
            annotation = point.getTarget().getClass().getAnnotation(RequirePermission.class);
        }

        if (annotation == null || annotation.value().length == 0) return;

        ServletRequestAttributes attrs = (ServletRequestAttributes) RequestContextHolder.getRequestAttributes();
        if (attrs == null) return;

        HttpServletRequest request = attrs.getRequest();
        Object userIdAttr = request.getAttribute("userId");
        if (userIdAttr == null) {
            throw new BusinessException(ResultCode.UNAUTHORIZED, "未登录或用户信息缺失");
        }
        Long userId = (Long) userIdAttr;

        // 从 JWT 中取权限码，无需查库
        String permissionsAttr = (String) request.getAttribute("permissions");
        Set<String> userCodes = permissionsAttr != null && !permissionsAttr.isEmpty()
                ? Arrays.stream(permissionsAttr.split(","))
                        .map(String::trim)
                        .filter(s -> !s.isEmpty())
                        .collect(Collectors.toSet())
                : Set.of();

        List<String> required = Arrays.asList(annotation.value());
        RequirePermission.Logical logical = annotation.logical();

        boolean hasPermission;
        if (logical == RequirePermission.Logical.AND) {
            hasPermission = userCodes.containsAll(required);
        } else {
            hasPermission = required.stream().anyMatch(userCodes::contains);
        }

        if (!hasPermission) {
            log.warn("权限不足: userId={}, required={}, owned={}", userId, required, userCodes);
            throw new BusinessException(ResultCode.ACCESS_DENIED,
                    "权限不足，需要权限码: " + String.join(", ", required));
        }
    }
}
