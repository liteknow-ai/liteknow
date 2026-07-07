package com.ailite.common.aspect;

import com.ailite.common.annotation.RequiresRole;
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

/**
 * 角色校验切面：拦截 @RequiresRole 注解，检查当前用户的角色。
 */
@Slf4j
@Aspect
@Component
public class RoleAspect {

    @Before("@annotation(com.ailite.common.annotation.RequiresRole) || @within(com.ailite.common.annotation.RequiresRole)")
    public void checkRole(JoinPoint point) {
        RequiresRole annotation = null;

        // 优先方法注解，再类注解
        MethodSignature sig = (MethodSignature) point.getSignature();
        if (sig.getMethod().isAnnotationPresent(RequiresRole.class)) {
            annotation = sig.getMethod().getAnnotation(RequiresRole.class);
        } else if (point.getTarget().getClass().isAnnotationPresent(RequiresRole.class)) {
            annotation = point.getTarget().getClass().getAnnotation(RequiresRole.class);
        }

        if (annotation == null || annotation.value().length == 0) return;

        ServletRequestAttributes attrs = (ServletRequestAttributes) RequestContextHolder.getRequestAttributes();
        if (attrs == null) return;

        HttpServletRequest request = attrs.getRequest();
        String role = (String) request.getAttribute("role");
        if (role == null) {
            throw new BusinessException(ResultCode.UNAUTHORIZED, "未登录或角色信息缺失");
        }

        List<String> allowed = Arrays.asList(annotation.value());
        if (allowed.stream().noneMatch(r -> r.equalsIgnoreCase(role))) {
            log.warn("角色权限不足: role={}, required={}", role, allowed);
            throw new BusinessException(ResultCode.OPERATION_FORBIDDEN, "权限不足，需要角色: " + String.join(", ", allowed));
        }
    }
}
