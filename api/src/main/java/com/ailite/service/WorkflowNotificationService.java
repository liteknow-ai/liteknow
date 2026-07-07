package com.ailite.service;

import com.ailite.model.entity.WfExecution;
import com.ailite.model.entity.WfWorkflow;

/**
 * 工作流执行通知服务
 *
 * 工作流执行完成或失败时，根据工作流配置发送通知（IM 消息等）。
 * 当前为骨架实现，后续可对接飞书、邮件等具体渠道。
 */
public interface WorkflowNotificationService {

    /**
     * 发送执行完成通知
     *
     * @param workflow  工作流
     * @param execution 执行记录
     */
    void notifyExecutionCompleted(WfWorkflow workflow, WfExecution execution);

    /**
     * 发送执行失败通知
     *
     * @param workflow  工作流
     * @param execution 执行记录
     */
    void notifyExecutionFailed(WfWorkflow workflow, WfExecution execution);
}
