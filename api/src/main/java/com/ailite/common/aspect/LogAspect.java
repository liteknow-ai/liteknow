package com.ailite.common.aspect;

import com.ailite.common.annotation.OperationLog;
import com.ailite.common.util.JwtUtil;
import com.ailite.mapper.SysLogMapper;
import com.ailite.model.entity.SysLog;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONWriter;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.aspectj.lang.reflect.MethodSignature;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.multipart.MultipartFile;

import java.lang.reflect.Array;
import java.util.Objects;

@Slf4j
@Aspect
@Component
@RequiredArgsConstructor
public class LogAspect {

    private final SysLogMapper sysLogMapper;
    private final JwtUtil jwtUtil;

    @Around("@annotation(operationLog)")
    public Object around(ProceedingJoinPoint point, OperationLog operationLog) throws Throwable {
        long startTime = System.currentTimeMillis();

        SysLog sysLog = new SysLog();
        sysLog.setOperation(operationLog.value());

        MethodSignature signature = (MethodSignature) point.getSignature();
        String className = point.getTarget().getClass().getName();
        String methodName = signature.getName();
        sysLog.setMethod(className + "." + methodName + "()");

        try {
            Object[] args = point.getArgs();
            String params = serializeParams(args);
            if (params.length() > 2000) {
                params = params.substring(0, 2000) + "...[truncated]";
            }
            sysLog.setParams(params);
        } catch (Exception e) {
            log.warn("记录参数失败", e);
            sysLog.setParams("[serialization failed]");
        }

        ServletRequestAttributes attributes =
                (ServletRequestAttributes) RequestContextHolder.getRequestAttributes();
        if (Objects.nonNull(attributes)) {
            HttpServletRequest request = attributes.getRequest();
            sysLog.setIp(getIpAddress(request));

            String token = extractToken(request);
            if (token != null) {
                try {
                    sysLog.setUserId(jwtUtil.getUserId(token));
                    sysLog.setUsername(jwtUtil.getUsername(token));
                } catch (Exception e) {
                    log.warn("解析token获取用户信息失败", e);
                }
            }
        }

        Object result;
        try {
            result = point.proceed();
            sysLog.setStatus(1);
        } catch (Exception e) {
            sysLog.setStatus(0);
            sysLog.setErrorMsg(e.getMessage());
            throw e;
        } finally {
            sysLog.setDuration(System.currentTimeMillis() - startTime);
            try {
                sysLogMapper.insert(sysLog);
            } catch (Exception e) {
                log.error("保存操作日志失败", e);
            }
        }

        return result;
    }

    private String getIpAddress(HttpServletRequest request) {
        String ip = request.getHeader("X-Forwarded-For");
        if (ip == null || ip.isEmpty() || "unknown".equalsIgnoreCase(ip)) {
            ip = request.getHeader("Proxy-Client-IP");
        }
        if (ip == null || ip.isEmpty() || "unknown".equalsIgnoreCase(ip)) {
            ip = request.getHeader("WL-Proxy-Client-IP");
        }
        if (ip == null || ip.isEmpty() || "unknown".equalsIgnoreCase(ip)) {
            ip = request.getHeader("X-Real-IP");
        }
        if (ip == null || ip.isEmpty() || "unknown".equalsIgnoreCase(ip)) {
            ip = request.getRemoteAddr();
        }
        if (ip != null && ip.contains(",")) {
            ip = ip.split(",")[0].trim();
        }
        return ip;
    }

    private String extractToken(HttpServletRequest request) {
        String bearerToken = request.getHeader("Authorization");
        if (bearerToken != null && bearerToken.startsWith("Bearer ")) {
            return bearerToken.substring(7);
        }
        return null;
    }

    /**
     * 序列化参数 - 处理大文件和数组，截断大内容
     */
    private String serializeParams(Object[] args) {
        if (args == null || args.length == 0) {
            return "[]";
        }

        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < args.length; i++) {
            if (i > 0) sb.append(", ");
            sb.append(serializeParamValue(args[i]));
        }
        sb.append("]");
        return sb.toString();
    }

    /**
     * 序列化单个参数值 - 处理大文件、数组、截断大内容
     */
    private String serializeParamValue(Object arg) {
        if (arg == null) {
            return "null";
        }

        Class<?> clazz = arg.getClass();

        // MultipartFile - 只记录文件名和大小
        if (arg instanceof MultipartFile) {
            MultipartFile file = (MultipartFile) arg;
            return "MultipartFile[" + file.getOriginalFilename() + ", size=" + file.getSize() + "]";
        }

        // 所有数组类型 - 只记录类型和长度
        if (clazz.isArray()) {
            int length = Array.getLength(arg);
            String typeName = clazz.getComponentType().getSimpleName();
            return typeName + "[" + length + "]";
        }

        // 简单类型直接显示
        if (arg instanceof String || arg instanceof Number ||
            arg instanceof Boolean || arg instanceof Character) {
            String str = arg.toString();
            if (str.length() > 100) {
                return str.substring(0, 100) + "...";
            }
            return str;
        }

        // 其他对象使用JSON序列化，截断大内容
        try {
            String json = JSON.toJSONString(arg, JSONWriter.Feature.IgnoreNoneSerializable);
            if (json.length() > 200) {
                return json.substring(0, 200) + "...";
            }
            return json;
        } catch (Exception e) {
            // 序列化失败时返回类名
            return clazz.getSimpleName() + "[serialization failed]";
        }
    }
}