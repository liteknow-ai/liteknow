package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.service.AiEmployeeService;
import com.ailite.service.ConnectorService;
import com.ailite.service.KnowledgeBaseService;
import com.ailite.service.UserService;
import com.ailite.service.WorkflowService;
import com.ailite.model.entity.*;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.lang.management.ManagementFactory;
import java.lang.management.MemoryMXBean;
import java.lang.management.OperatingSystemMXBean;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/dashboard")
@RequiredArgsConstructor
@RequirePermission("dashboard")
public class DashboardController {

    private final AiEmployeeService agentService;
    private final KnowledgeBaseService knowledgeBaseService;
    private final WorkflowService workflowService;
    private final ConnectorService connectorService;
    private final UserService userService;

    /**
     * 获取仪表盘总览统计
     */
    @GetMapping("/overview")
    public Result<DashboardOverviewVO> getOverview() {
        long agentCount = agentService.count();
        long knowledgeCount = knowledgeBaseService.count();
        long workflowCount = workflowService.count();
        long connectorCount = connectorService.count();
        long userCount = userService.count();
        
        // Get document count from knowledge bases (approximation)
        // In a real implementation, you would have a document mapper
        
        return Result.success(new DashboardOverviewVO(
                (int) agentCount,
                (int) knowledgeCount,
                (int) workflowCount,
                (int) connectorCount,
                (int) userCount,
                0,  // todayChatCount - would need chat session mapper
                (int) agentCount,  // activeAgentCount - simplified
                0   // documentCount - would need document mapper
        ));
    }

    /**
     * 获取最近活动
     */
    @GetMapping("/recent-activities")
    public Result<List<RecentActivityVO>> getRecentActivities(@RequestParam(defaultValue = "10") int limit) {
        List<RecentActivityVO> activities = new ArrayList<>();
        
        // Get recent agents
        List<AiEmployee> agents = agentService.list();
        agents.stream()
                .limit(limit)
                .forEach(agent -> activities.add(new RecentActivityVO(
                        String.valueOf(agent.getId()),
                        "agent",
                        "创建智能体",
                        "创建了智能体: " + agent.getName(),
                        agent.getCreatorId() != null ? agent.getCreatorId().toString() : "0",
                        agent.getCreatedAt() != null ? agent.getCreatedAt().toString() : ""
                )));
        
        // Get recent knowledge bases
        List<KbKnowledgeBase> spaces = knowledgeBaseService.list();
        spaces.stream()
                .limit(limit)
                .forEach(space -> activities.add(new RecentActivityVO(
                        String.valueOf(space.getId()),
                        "knowledge",
                        "创建知识库",
                        "创建了知识库: " + space.getName(),
                        space.getUserId() != null ? space.getUserId().toString() : "0",
                        space.getCreatedAt() != null ? space.getCreatedAt().toString() : ""
                )));
        
        // Get recent workflows
        List<WfWorkflow> workflows = workflowService.list();
        workflows.stream()
                .limit(limit)
                .forEach(wf -> activities.add(new RecentActivityVO(
                        String.valueOf(wf.getId()),
                        "workflow",
                        "创建工作流",
                        "创建了工作流: " + wf.getName(),
                        wf.getCreatorId() != null ? wf.getCreatorId().toString() : "0",
                        wf.getCreatedAt() != null ? wf.getCreatedAt().toString() : ""
                )));
        
        // Sort by timestamp and limit
        return Result.success(activities.stream()
                .sorted((a, b) -> {
                    if (a.timestamp() == null || a.timestamp().isEmpty()) return 1;
                    if (b.timestamp() == null || b.timestamp().isEmpty()) return -1;
                    return b.timestamp().compareTo(a.timestamp());
                })
                .limit(limit)
                .collect(Collectors.toList()));
    }

    /**
     * 获取系统状态
     */
    @GetMapping("/system-status")
    public Result<SystemStatusVO> getSystemStatus() {
        // Get system metrics
        OperatingSystemMXBean osBean = ManagementFactory.getOperatingSystemMXBean();
        MemoryMXBean memoryBean = ManagementFactory.getMemoryMXBean();
        
        // CPU usage (simplified)
        double cpuUsage = osBean.getSystemLoadAverage() / osBean.getAvailableProcessors() * 100;
        cpuUsage = Math.min(100, Math.max(0, cpuUsage));
        
        // Memory usage
        long totalMemory = memoryBean.getHeapMemoryUsage().getMax();
        long usedMemory = memoryBean.getHeapMemoryUsage().getUsed();
        double memoryUsage = totalMemory > 0 ? (double) usedMemory / totalMemory * 100 : 0;
        
        // Disk usage (simplified - would need actual filesystem query)
        double diskUsage = 45.5; // Mock value
        
        // Calculate uptime
        long uptimeMillis = ManagementFactory.getRuntimeMXBean().getUptime();
        long uptimeSeconds = uptimeMillis / 1000;
        
        // Service statuses
        List<ServiceStatusVO> services = Arrays.asList(
                new ServiceStatusVO("MySQL", "running", null, null),
                new ServiceStatusVO("Redis", "running", null, null),
                new ServiceStatusVO("AI Service", "running", null, null),
                new ServiceStatusVO("Vector DB", "running", null, null)
        );
        
        return Result.success(new SystemStatusVO(
                cpuUsage,
                memoryUsage,
                diskUsage,
                0.0,  // gpuUsage - would need GPU monitoring
                0.0,  // gpuMemory - would need GPU monitoring
                uptimeSeconds,
                "1.0.0",
                "normal",
                services
        ));
    }

    /**
     * 获取可用模型列表
     */
    @GetMapping("/models")
    public Result<List<ModelVO>> getModels() {
        List<ModelVO> models = Arrays.asList(
                new ModelVO("qwen-7b", "Qwen-7B", "通义千问7B参数模型", "阿里云", true),
                new ModelVO("qwen-14b", "Qwen-14B", "通义千问14B参数模型", "阿里云", true),
                new ModelVO("qwen-2.5-7b", "Qwen-2.5-7B", "通义千问2.5 7B指令模型", "阿里云", true),
                new ModelVO("qwen-2.5-14b", "Qwen-2.5-14B", "通义千问2.5 14B指令模型", "阿里云", true),
                new ModelVO("deepseek-7b", "DeepSeek-7B", "DeepSeek 7B对话模型", "深度求索", true),
                new ModelVO("deepseek-14b", "DeepSeek-14B", "DeepSeek 14B对话模型", "深度求索", true),
                new ModelVO("llama-2-7b", "Llama-2-7B", "Meta Llama 2 7B对话模型", "Meta", true),
                new ModelVO("llama-2-13b", "Llama-2-13B", "Meta Llama 2 13B对话模型", "Meta", false)
        );
        return Result.success(models);
    }

    // VO Classes
    public record DashboardOverviewVO(
            int agentCount,
            int knowledgeCount,
            int workflowCount,
            int connectorCount,
            int userCount,
            int todayChatCount,
            int activeAgentCount,
            int documentCount
    ) {}

    public record RecentActivityVO(
            String id,
            String type,
            String action,
            String description,
            String operator,
            String timestamp
    ) {}

    public record SystemStatusVO(
            double cpuUsage,
            double memoryUsage,
            double diskUsage,
            double gpuUsage,
            double gpuMemory,
            long uptime,
            String version,
            String status,
            List<ServiceStatusVO> services
    ) {}

    public record ServiceStatusVO(
            String name,
            String status,
            Long uptime,
            String message
    ) {}

    public record ModelVO(
            String id,
            String name,
            String description,
            String provider,
            boolean available
    ) {}
}
