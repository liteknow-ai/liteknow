package com.ailite.harness.tools;

import com.ailite.service.AgentPlanService;
import io.agentscope.core.agent.RuntimeContext;
import io.agentscope.core.tool.Tool;
import io.agentscope.core.tool.ToolParam;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * agent.core.plan.create — 创建内部计划步骤。
 */
@Slf4j
@Component
public class PlanCreateTool {

    private final AgentPlanService agentPlanService;

    public PlanCreateTool(AgentPlanService agentPlanService) {
        this.agentPlanService = agentPlanService;
    }

    @Tool(
            name = "plan_create",
            description = "创建内部计划步骤，用于规划多步任务执行顺序")
    public String planCreate(
            RuntimeContext runtimeContext,
            @ToolParam(name = "goal", description = "计划目标") String goal,
            @ToolParam(name = "steps", description = "步骤列表") List<String> steps) {

        if (goal == null || goal.isBlank()) {
            return "错误: 缺少必填参数 goal";
        }
        if (steps == null || steps.isEmpty()) {
            return "错误: 缺少必填参数 steps";
        }

        StringBuilder stepsJson = new StringBuilder("[");
        for (int i = 0; i < steps.size(); i++) {
            if (i > 0) stepsJson.append(",");
            stepsJson.append("{\"step\":").append(i + 1)
                    .append(",\"desc\":\"").append(escapeJson(steps.get(i))).append("\"}");
        }
        stepsJson.append("]");

        Long agentId = runtimeContext != null && runtimeContext.get("agentId") instanceof Number n
                ? n.longValue() : null;
        Long userId = runtimeContext != null && runtimeContext.getUserId() != null
                ? Long.parseLong(runtimeContext.getUserId()) : null;
        String sessionId = runtimeContext != null ? runtimeContext.getSessionId() : null;

        var plan = agentPlanService.createPlan(agentId, userId, 0L, sessionId, goal, stepsJson.toString());

        log.info("计划已创建: planId={}, goal={}, steps={}", plan.getId(), goal, steps.size());

        return "计划已创建，共 " + steps.size() + " 个步骤\n计划 ID: " + plan.getId();
    }

    private static String escapeJson(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r")
                .replace("\t", "\\t");
    }
}
