package com.ailite.service;

import com.ailite.model.entity.WfExecution;

/**
 * 工作流执行引擎
 *
 * 负责将自动化工作流配置（prompt + 模式）提交给 AI 执行，并记录执行结果。
 * 支持两种执行模式：
 * - work（轻量）：直接调用 LLM，纯文本生成
 * - code（Agent）：走 HarnessAgentService 完整 ReAct 循环
 */
public interface WorkflowExecutionService {

    /**
     * 执行工作流（创建执行记录后立即返回，异步执行 AI 调用）
     *
     * @param workflowId  工作流 ID
     * @param triggerType 触发方式（manual / scheduled）
     * @param userId      用户 ID
     * @return 执行记录（status=running）
     */
    WfExecution execute(Long workflowId, String triggerType, Long userId);
}
