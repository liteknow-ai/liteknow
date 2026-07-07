package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.annotation.RequiresRole;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;

/**
 * 可观测性监控 Dashboard API。
 */
@RestController
@RequestMapping("/v1/monitor")
@RequiredArgsConstructor
@RequiresRole({"admin", "operator"})
@RequirePermission("sys:config")
public class MonitorController {

    @GetMapping("/dashboard")
    public Result<DashboardVO> getDashboard() {
        DashboardVO vo = new DashboardVO();
        // 基础数据聚合 — 实际数据由定时任务写入统计表后聚合
        vo.setTodayCalls(0);
        vo.setToolSuccessRate(BigDecimal.valueOf(100.0));
        vo.setActiveAgents(0);
        vo.setTopTools(List.of());
        vo.setAlerts(List.of());
        vo.setTopSkills(List.of());
        return Result.success(vo);
    }

    @Data
    public static class DashboardVO {
        private long todayCalls;
        private BigDecimal toolSuccessRate;
        private int activeAgents;
        private List<?> topTools;
        private List<?> alerts;
        private List<?> topSkills;
    }
}
