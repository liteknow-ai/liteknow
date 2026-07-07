package com.ailite.harness.tools;

import com.ailite.model.entity.AgentSchedule;
import com.ailite.service.AgentScheduleService;
import io.agentscope.core.agent.RuntimeContext;
import io.agentscope.core.tool.Tool;
import io.agentscope.core.tool.ToolParam;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/**
 * agent.core.schedule.stop — 停止当前用户/Agent 有权管理的定时任务。
 */
@Slf4j
@Component
public class ScheduleStopTool {

    private final AgentScheduleService agentScheduleService;

    public ScheduleStopTool(AgentScheduleService agentScheduleService) {
        this.agentScheduleService = agentScheduleService;
    }

    @Tool(
            name = "schedule_stop",
            description = "停止当前用户或 Admin 有权管理的定时任务")
    public String scheduleStop(
            RuntimeContext runtimeContext,
            @ToolParam(name = "scheduleId", description = "定时任务 ID") String scheduleId,
            @ToolParam(name = "reason", description = "停止原因", required = false) String reason) {

        if (scheduleId == null || scheduleId.isBlank()) {
            return "错误: 缺少必填参数 scheduleId";
        }

        Long id;
        try {
            id = Long.parseLong(scheduleId);
        } catch (NumberFormatException e) {
            return "错误: scheduleId 格式无效";
        }

        Long userId = runtimeContext != null && runtimeContext.getUserId() != null
                ? Long.parseLong(runtimeContext.getUserId()) : null;

        AgentSchedule schedule = agentScheduleService.stopSchedule(id, userId, reason);

        if (schedule == null) {
            return "错误: 定时任务不存在: " + scheduleId;
        }

        log.info("定时任务已停止: scheduleId={}, reason={}", id, reason);
        return "定时任务「" + schedule.getName() + "」已停止";
    }
}
