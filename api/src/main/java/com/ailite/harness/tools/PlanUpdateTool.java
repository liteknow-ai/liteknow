package com.ailite.harness.tools;

import com.ailite.model.entity.AgentPlan;
import com.ailite.service.AgentPlanService;
import io.agentscope.core.tool.Tool;
import io.agentscope.core.tool.ToolParam;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.Set;

/**
 * agent.core.plan.update — 更新内部计划状态。
 */
@Slf4j
@Component
public class PlanUpdateTool {

    private static final Set<String> VALID_STATUSES = Set.of("in_progress", "completed", "failed");

    private final AgentPlanService agentPlanService;

    public PlanUpdateTool(AgentPlanService agentPlanService) {
        this.agentPlanService = agentPlanService;
    }

    @Tool(
            name = "plan_update",
            description = "更新内部计划的状态，如标记步骤完成、调整计划")
    public String planUpdate(
            @ToolParam(name = "planId", description = "计划 ID") String planId,
            @ToolParam(name = "status", description = "更新状态：in_progress/completed/failed") String status,
            @ToolParam(name = "completedStep", description = "已完成的步骤序号",
                    required = false) Integer completedStep) {

        if (planId == null || planId.isBlank()) {
            return "错误: 缺少必填参数 planId";
        }
        if (status == null || !VALID_STATUSES.contains(status)) {
            return "错误: status 必须为 in_progress/completed/failed";
        }

        Long id;
        try {
            id = Long.parseLong(planId);
        } catch (NumberFormatException e) {
            return "错误: planId 格式无效";
        }

        AgentPlan plan = agentPlanService.updateStatus(id, status, completedStep);
        if (plan == null) {
            return "错误: 计划不存在: " + planId;
        }

        log.info("计划已更新: planId={}, status={}, completedStep={}", id, status, completedStep);
        return "计划状态已更新为 " + status;
    }
}
