package com.ailite.service.impl;

import com.ailite.common.exception.BusinessException;
import com.ailite.harness.agentscope.HarnessAgentService;
import com.ailite.harness.agentscope.ModelFactory;
import com.ailite.mapper.WfExecutionMapper;
import com.ailite.mapper.WfWorkflowMapper;
import com.ailite.model.entity.WfExecution;
import com.ailite.model.entity.WfWorkflow;
import com.ailite.service.AgentSessionMessageService;
import com.ailite.service.AgentSessionService;
import com.ailite.service.WorkflowExecutionService;
import com.ailite.service.WorkflowNotificationService;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import io.agentscope.core.message.ContentBlock;
import io.agentscope.core.message.TextBlock;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class WorkflowExecutionServiceImpl implements WorkflowExecutionService {

    private final WfWorkflowMapper workflowMapper;
    private final WfExecutionMapper executionMapper;
    private final ModelFactory modelFactory;
    private final AgentSessionService agentSessionService;
    private final AgentSessionMessageService agentSessionMessageService;

    /** Agent 模式需注入 HarnessAgentService — 懒加载，仅在 code 模式需要 */
    @Autowired(required = false)
    @Lazy
    private HarnessAgentService harnessAgentService;

    /** 执行通知服务 */
    @Autowired
    @Lazy
    private WorkflowNotificationService notificationService;

    /** 执行超时：300 秒 */
    private static final long EXECUTION_TIMEOUT_MS = 300_000;

    /** 工作流执行使用的统一 agentId（不与特定专家绑定） */
    private static final Long WORKFLOW_AGENT_ID = -1L;

    @Override
    public WfExecution execute(Long workflowId, String triggerType, Long userId) {
        // 1. 加载工作流
        WfWorkflow workflow = workflowMapper.selectById(workflowId);
        if (workflow == null) {
            throw BusinessException.notFound("WfWorkflow", workflowId);
        }

        // 2. 解析配置
        JSONObject config = null;
        if (workflow.getConfig() != null) {
            try {
                config = JSON.parseObject(workflow.getConfig());
            } catch (Exception e) {
                log.warn("解析工作流配置JSON失败: workflowId={}", workflowId, e);
            }
        }
        String prompt = config != null ? config.getString("prompt") : "";
        String mode = config != null ? config.getString("mode") : "work";
        if (prompt == null || prompt.isBlank()) {
            throw BusinessException.paramError("工作流 prompt 为空");
        }

        // 3. 创建执行记录（同步生成 sessionId，前端可立即跳转）
        String sessionId = "wf-exec-" + UUID.randomUUID();
        WfExecution execution = new WfExecution();
        execution.setWorkflowId(workflowId);
        execution.setStatus("running");
        execution.setTriggerType(triggerType);
        execution.setStartTime(LocalDateTime.now());
        execution.setSessionId(sessionId);
        executionMapper.insert(execution);
        Long executionId = execution.getId();

        // 4. 异步执行
        asyncExecute(executionId, workflowId, prompt, mode, sessionId, userId);

        return execution;
    }

    @Async("workflowExecutor")
    public void asyncExecute(Long executionId, Long workflowId, String prompt, String mode,
                             String sessionId, Long userId) {
        long startTime = System.currentTimeMillis();
        try {
            log.info("工作流异步执行开始: executionId={}, mode={}, sessionId={}", executionId, mode, sessionId);

            // 加载工作流（用于后续统计更新和通知）
            WfWorkflow workflow = workflowMapper.selectById(workflowId);
            if (workflow == null) {
                updateExecution(executionId, "failed", null, "工作流不存在", startTime);
                return;
            }

            // 创建/更新会话记录，并持久化用户输入消息
            try {
                String userIdStr = userId != null ? String.valueOf(userId) : String.valueOf(workflow.getCreatorId());
                agentSessionService.recordSession(userIdStr, WORKFLOW_AGENT_ID, sessionId, prompt);
                agentSessionMessageService.saveUserMessage(sessionId, prompt);
            } catch (Exception e) {
                log.warn("工作流执行前保存会话消息失败（不影响主流程）: sessionId={}", sessionId, e);
            }

            String result = executeAgentMode(workflowId, prompt, sessionId);

            // 持久化助手回复消息
            try {
                if (result != null && !result.isBlank()) {
                    agentSessionMessageService.saveAssistantMessage(sessionId, result);
                }
            } catch (Exception e) {
                log.warn("工作流执行后保存助手消息失败（不影响主流程）: sessionId={}", sessionId, e);
            }

            // 检查是否超时（由 @Async 配合 Future 超时控制，此处做二次校验）
            long elapsed = System.currentTimeMillis() - startTime;
            if (elapsed > EXECUTION_TIMEOUT_MS) {
                updateExecution(executionId, "failed", null, "执行超时（超过300秒）", startTime);
                return;
            }

            updateExecution(executionId, "success", result, null, startTime);

            // 更新工作流统计
            updateWorkflowStats(workflowId, true);

            // 发送执行完成通知
            WfExecution execution = executionMapper.selectById(executionId);
            if (execution != null) {
                notificationService.notifyExecutionCompleted(workflow, execution);
            }

            log.info("工作流异步执行完成: executionId={}, elapsed={}ms", executionId, elapsed);
        } catch (Exception e) {
            log.error("工作流异步执行失败: executionId={}", executionId, e);
            updateExecution(executionId, "failed", null, e.getMessage(), startTime);
            updateWorkflowStats(workflowId, false);

            // 发送执行失败通知
            WfWorkflow workflow = workflowMapper.selectById(workflowId);
            if (workflow != null) {
                WfExecution execution = executionMapper.selectById(executionId);
                if (execution != null) {
                    notificationService.notifyExecutionFailed(workflow, execution);
                }
            }
        }
    }

    /** Agent 模式：走 HarnessAgentService 完整 ReAct 循环 */
    private String executeAgentMode(Long workflowId, String prompt, String sessionId) {
        try {
            HarnessAgentService.ExecuteRequest req = new HarnessAgentService.ExecuteRequest(
                    workflowId,        // agentId — 用 workflowId 作为 agent 标识
                    prompt,            // userInput
                    sessionId,         // sessionId — 使用工作流执行生成的唯一会话 ID
                    null,              // modelConfigId — 默认模型
                    null,              // agentRole
                    null,              // systemPrompt
                    null,              // userId
                    null               // kbIds
            );
            HarnessAgentService.ReActContext ctx = harnessAgentService.call(req);
            String answer = ctx != null ? ctx.finalAnswer() : "";
            return answer != null && !answer.isBlank() ? answer : "Agent 未返回结果";
        } catch (Exception e) {
            log.error("Agent 模式调用失败: workflowId={}", workflowId, e);
            throw new RuntimeException("Agent 执行失败: " + e.getMessage(), e);
        }
    }

    /** 更新执行记录 */
    private void updateExecution(Long executionId, String status, String outputData, String errorMessage, long startTimeMs) {
        WfExecution execution = executionMapper.selectById(executionId);
        if (execution == null) {
            log.warn("执行记录不存在: executionId={}", executionId);
            return;
        }
        execution.setStatus(status);
        execution.setOutputData(outputData != null ? outputData : "");
        execution.setErrorMessage(errorMessage);
        execution.setEndTime(LocalDateTime.now());
        execution.setDurationMs((int) (System.currentTimeMillis() - startTimeMs));
        executionMapper.updateById(execution);
    }

    /** 更新工作流统计 */
    private void updateWorkflowStats(Long workflowId, boolean success) {
        try {
            WfWorkflow workflow = workflowMapper.selectById(workflowId);
            if (workflow == null) return;
            workflow.setLastRunTime(LocalDateTime.now());
            int totalRuns = (workflow.getTotalRuns() != null ? workflow.getTotalRuns() : 0) + 1;
            workflow.setTotalRuns(totalRuns);
            double oldRate = workflow.getSuccessRate() != null ? workflow.getSuccessRate() : 0;
            // 加权移动平均：（旧值 * (n-1) + 新值）/ n
            double newRate = ((oldRate * (totalRuns - 1)) + (success ? 100 : 0)) / totalRuns;
            workflow.setSuccessRate(Math.round(newRate * 100.0) / 100.0);
            workflowMapper.updateById(workflow);
        } catch (Exception e) {
            log.warn("更新工作流统计失败: workflowId={}", workflowId, e);
        }
    }

    /** 从 ChatResponse 中提取文本 */
    private String extractText(io.agentscope.core.model.ChatResponse response) {
        if (response == null || response.getContent() == null) return "";
        StringBuilder sb = new StringBuilder();
        for (ContentBlock block : response.getContent()) {
            if (block instanceof TextBlock tb && tb.getText() != null) {
                sb.append(tb.getText());
            }
        }
        return sb.toString();
    }
}
