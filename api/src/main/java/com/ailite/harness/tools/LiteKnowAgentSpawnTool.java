package com.ailite.harness.tools;

import com.ailite.harness.orchestration.SubAgentExecutor;
import io.agentscope.core.message.ToolResultBlock;
import io.agentscope.core.tool.AgentTool;
import io.agentscope.core.tool.ToolCallParam;
import lombok.extern.slf4j.Slf4j;
import reactor.core.publisher.Mono;

import java.util.Map;

/**
 * LiteKnow Agent Spawn 工具 — 供 LLM 在对话中动态召唤子 Agent。
 * <p>
 * 非 Spring Bean，由 LiteKnowAgentFactory 在构建 Toolkit 时手动实例化。
 * 注册到 HarnessAgent 的 Toolkit 后，LLM 可通过 {@code agent_spawn(agent_id, task)}
 * 调用任意已注册的数字员工（AiEmployee）执行任务。
 * 与 TemplateExecutor（模板驱动编排）互补，用于不确定场景的 LLM 驱动拆解。
 */
@Slf4j
public class LiteKnowAgentSpawnTool implements AgentTool {

    private final SubAgentExecutor subAgentExecutor;

    public LiteKnowAgentSpawnTool(SubAgentExecutor subAgentExecutor) {
        this.subAgentExecutor = subAgentExecutor;
    }

    @Override
    public String getName() {
        return "agent_spawn";
    }

    @Override
    public String getDescription() {
        return "召唤一个数字员工（子 Agent）执行特定任务。适用于需要专业技能或独立处理的子任务。";
    }

    @Override
    public Map<String, Object> getParameters() {
        return Map.of(
                "type", "object",
                "properties", Map.of(
                        "agent_id", Map.of(
                                "type", "integer",
                                "description", "要调用的数字员工 ID（AiEmployee.id）"
                        ),
                        "task", Map.of(
                                "type", "string",
                                "description", "分配给该员工的任务描述"
                        )
                ),
                "required", java.util.List.of("agent_id", "task")
        );
    }

    @Override
    public Mono<ToolResultBlock> callAsync(ToolCallParam param) {
        return Mono.fromCallable(() -> {
            Map<String, Object> args = param.getInput() != null ? param.getInput() : Map.of();

            Object agentIdRaw = args.get("agent_id");
            if (agentIdRaw == null) {
                return ToolResultBlock.error("缺少参数: agent_id");
            }
            long agentId = ((Number) agentIdRaw).longValue();

            String task = (String) args.get("task");
            if (task == null || task.isBlank()) {
                return ToolResultBlock.error("缺少参数: task");
            }

            // 从调用 Agent 的 ID 获取父 Agent ID
            long parentAgentId = 0L;
            if (param.getAgent() != null && param.getAgent().getAgentId() != null) {
                try {
                    parentAgentId = Long.parseLong(param.getAgent().getAgentId());
                } catch (NumberFormatException e) {
                    // 非数字 agentId，忽略
                }
            }

            log.info("Agent spawn 工具调用: agentId={}, parentAgentId={}, task={}",
                    agentId, parentAgentId, truncate(task, 100));

            String result = subAgentExecutor.execute(agentId, task, parentAgentId);
            return ToolResultBlock.text(result);
        });
    }

    private static String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max) + "...";
    }
}
