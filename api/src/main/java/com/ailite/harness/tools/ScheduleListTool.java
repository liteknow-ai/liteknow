package com.ailite.harness.tools;

import com.ailite.model.entity.AgentSchedule;
import com.ailite.service.AgentScheduleService;
import com.baomidou.mybatisplus.core.metadata.IPage;
import io.agentscope.core.agent.RuntimeContext;
import io.agentscope.core.tool.Tool;
import io.agentscope.core.tool.ToolParam;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.stream.Collectors;

/**
 * agent.core.schedule.list — 查询当前用户/Agent 有权查看的定时任务。
 */
@Slf4j
@Component
public class ScheduleListTool {

    private final AgentScheduleService agentScheduleService;

    public ScheduleListTool(AgentScheduleService agentScheduleService) {
        this.agentScheduleService = agentScheduleService;
    }

    @Tool(
            name = "schedule_list",
            description = "查询当前用户、Agent 或租户范围内的定时任务列表",
            readOnly = true)
    public String scheduleList(
            RuntimeContext runtimeContext,
            @ToolParam(name = "status", description = "按状态过滤：active/paused/completed",
                    required = false) String status,
            @ToolParam(name = "page", description = "页码，默认 1",
                    required = false) Integer page,
            @ToolParam(name = "pageSize", description = "每页条数，默认 10",
                    required = false) Integer pageSize) {

        int p = page != null ? Math.max(1, page) : 1;
        int ps = pageSize != null ? Math.max(1, Math.min(100, pageSize)) : 10;

        Long agentId = runtimeContext != null && runtimeContext.get("agentId") instanceof Number n
                ? n.longValue() : null;
        Long userId = runtimeContext != null && runtimeContext.getUserId() != null
                ? Long.parseLong(runtimeContext.getUserId()) : null;

        IPage<AgentSchedule> result = agentScheduleService.listSchedules(agentId, userId, status, p, ps);

        if (result.getRecords().isEmpty()) {
            return "暂无定时任务";
        }

        String content = result.getRecords().stream()
                .map(s -> String.format("- [%s] %s (cron: %s, 状态: %s, 运行次数: %d)",
                        s.getId(), s.getName(), s.getCronExpr(), s.getStatus(), s.getTotalRunCount()))
                .collect(Collectors.joining("\n"));

        log.debug("定时任务列表查询完成: agentId={}, total={}", agentId, result.getTotal());
        return content;
    }
}
