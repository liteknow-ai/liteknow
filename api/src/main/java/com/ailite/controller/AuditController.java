package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.model.entity.SysLog;
import com.ailite.service.SysLogService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/audit")
@RequiredArgsConstructor
@RequirePermission("log:view")
public class AuditController {

    private final SysLogService sysLogService;

    @GetMapping("/logs")
    public Result<AuditLogPageVO> getLogs(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int pageSize,
            @RequestParam(required = false) String searchQuery,
            @RequestParam(required = false) String filterType,
            @RequestParam(required = false) String filterStatus,
            @RequestParam(required = false) String startTime,
            @RequestParam(required = false) String endTime) {

        Long userId = getCurrentUserId();
        
        // Build query conditions
        LambdaQueryWrapper<SysLog> queryWrapper = new LambdaQueryWrapper<>();
        
        if (userId != null && userId > 0) {
            queryWrapper.eq(SysLog::getUserId, userId);
        }
        
        if (searchQuery != null && !searchQuery.isEmpty()) {
            queryWrapper.and(w -> w
                    .like(SysLog::getOperation, searchQuery)
                    .or()
                    .like(SysLog::getMethod, searchQuery)
                    .or()
                    .like(SysLog::getParams, searchQuery));
        }
        
        if (filterType != null && !filterType.isEmpty()) {
            queryWrapper.like(SysLog::getOperation, filterType);
        }
        
        if (filterStatus != null && !filterStatus.isEmpty()) {
            queryWrapper.eq(SysLog::getStatus, filterStatus);
        }
        
        if (startTime != null && !startTime.isEmpty()) {
            queryWrapper.ge(SysLog::getCreatedAt, startTime);
        }
        
        if (endTime != null && !endTime.isEmpty()) {
            queryWrapper.le(SysLog::getCreatedAt, endTime);
        }
        
        queryWrapper.orderByDesc(SysLog::getCreatedAt);
        
        // Execute paginated query
        Page<SysLog> pageParam = new Page<>(page, pageSize);
        Page<SysLog> resultPage = sysLogService.page(pageParam, queryWrapper);
        
        // Convert to VO
        List<AuditLogVO> logs = resultPage.getRecords().stream()
                .map(this::convertToVO)
                .collect(Collectors.toList());
        
        return Result.success(new AuditLogPageVO(logs, (int) resultPage.getTotal(), page, pageSize));
    }

    @GetMapping("/logs/{id}")
    public Result<AuditLogVO> getLogDetail(@PathVariable Long id) {
        SysLog log = sysLogService.getById(id);
        if (log == null) {
            return Result.success(new AuditLogVO(id.toString(), "查询", "日志详情", "查询日志详情",
                    "log", "系统日志", new OperatorVO(log.getUserId().toString(), log.getUsername(), "用户"),
                    log.getCreatedAt().toString(), log.getIp(), "success"));
        }
        return Result.success(convertToVO(log));
    }

    @GetMapping("/export")
    public Result<ExportResultVO> exportLogs(
            @RequestParam(required = false) String startTime,
            @RequestParam(required = false) String endTime) {
        // TODO: Implement actual file export logic
        // For now, return a placeholder result
        String fileName = "audit_logs_" + System.currentTimeMillis() + ".zip";
        return Result.success(new ExportResultVO("/api/download/logs/" + fileName, fileName));
    }

    private AuditLogVO convertToVO(SysLog log) {
        String operation = log.getOperation() != null ? log.getOperation() : "未知操作";
        String details = log.getMethod() + " " + (log.getParams() != null ? log.getParams() : "");
        
        return new AuditLogVO(
                log.getId().toString(),
                getOperationType(operation),
                operation,
                details,
                "log",
                log.getMethod(),
                new OperatorVO(
                        log.getUserId() != null ? log.getUserId().toString() : "0",
                        log.getUsername() != null ? log.getUsername() : "未知用户",
                        "用户"
                ),
                log.getCreatedAt() != null ? log.getCreatedAt().toString() : "",
                log.getIp() != null ? log.getIp() : "",
                log.getStatus() != null ? log.getStatus().toString() : "success"
        );
    }
    
    private String getOperationType(String operation) {
        if (operation == null) return "query";
        if (operation.contains("创建") || operation.contains("新增")) return "create";
        if (operation.contains("更新") || operation.contains("修改")) return "update";
        if (operation.contains("删除")) return "delete";
        if (operation.contains("查询")) return "query";
        return "other";
    }

    private Long getCurrentUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getPrincipal() == null) {
            return null;
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof Long) {
            return (Long) principal;
        }
        if (principal instanceof String) {
            try {
                return Long.parseLong((String) principal);
            } catch (NumberFormatException e) {
                return null;
            }
        }
        return null;
    }

    public record AuditLogPageVO(List<AuditLogVO> data, int total, int page, int pageSize) {}

    public record AuditLogVO(String id, String operationType, String operation, String details,
                             String targetType, String targetName, OperatorVO operator,
                             String timestamp, String ip, String status) {}

    public record OperatorVO(String id, String name, String role) {}

    public record ExportResultVO(String url, String fileName) {}
}
