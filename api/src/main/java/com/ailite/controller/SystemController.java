package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.model.entity.SysLog;
import com.ailite.model.vo.DashboardVO;
import com.ailite.model.vo.SystemInfoVO;
import com.ailite.service.SystemService;
import com.ailite.service.impl.SystemServiceImpl;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;

@RestController
@RequestMapping("/system")
@RequiredArgsConstructor
@RequirePermission("sys:config")
public class SystemController {

    private final SystemService systemService;
    private final SystemServiceImpl systemServiceImpl;

    /**
     * 获取系统基础信息（用于 Dashboard）
     */
    @GetMapping("/info")
    public Result<DashboardVO> info() {
        return Result.success(systemService.getSystemInfo());
    }

    /**
     * 获取完整系统信息（用于设置中心）
     */
    @GetMapping("/full-info")
    public Result<SystemInfoVO> fullInfo() {
        return Result.success(systemServiceImpl.getFullSystemInfo());
    }

    /**
     * 获取系统日志列表
     */
    @GetMapping("/logs")
    public Result<Page<SysLog>> logs(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) Long userId,
            @RequestParam(required = false) String operation,
            @RequestParam(required = false) @DateTimeFormat(pattern = "yyyy-MM-dd HH:mm:ss") LocalDateTime startDate,
            @RequestParam(required = false) @DateTimeFormat(pattern = "yyyy-MM-dd HH:mm:ss") LocalDateTime endDate) {
        return Result.success(systemService.getLogs(page, size, userId, operation, startDate, endDate));
    }
}