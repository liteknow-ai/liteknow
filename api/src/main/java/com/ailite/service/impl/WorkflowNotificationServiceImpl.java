package com.ailite.service.impl;

import com.ailite.model.entity.WfExecution;
import com.ailite.model.entity.WfWorkflow;
import com.ailite.service.WorkflowNotificationService;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * 工作流执行通知服务实现
 *
 * 执行完成后根据工作流 config.notification 配置发送通知。
 * 当前仅输出日志，预留飞书/邮件等渠道扩展点。
 */
@Slf4j
@Service
public class WorkflowNotificationServiceImpl implements WorkflowNotificationService {

    @Override
    public void notifyExecutionCompleted(WfWorkflow workflow, WfExecution execution) {
        JSONObject notificationConfig = getNotificationConfig(workflow);
        log.info("工作流执行完成: workflowId={}, executionId={}, duration={}ms, notificationConfig={}",
                workflow.getId(), execution.getId(), execution.getDurationMs(), notificationConfig);

        if (notificationConfig == null || notificationConfig.isEmpty()) {
            return; // 未配置通知，跳过
        }

        // TODO: 对接飞书/邮件/Webhook 等通知渠道
        // String channel = notificationConfig.getString("channel"); // feishu / email / webhook
        // sendFeishu(channel, buildMessage(workflow, execution, true));
    }

    @Override
    public void notifyExecutionFailed(WfWorkflow workflow, WfExecution execution) {
        JSONObject notificationConfig = getNotificationConfig(workflow);
        log.warn("工作流执行失败: workflowId={}, executionId={}, error={}, notificationConfig={}",
                workflow.getId(), execution.getId(), execution.getErrorMessage(), notificationConfig);

        if (notificationConfig == null || notificationConfig.isEmpty()) {
            return; // 未配置通知，跳过
        }

        // TODO: 对接飞书/邮件/Webhook 等通知渠道
    }

    private JSONObject getNotificationConfig(WfWorkflow workflow) {
        if (workflow.getConfig() == null) {
            return null;
        }
        try {
            JSONObject config = JSON.parseObject(workflow.getConfig());
            return config.getJSONObject("notification");
        } catch (Exception e) {
            log.warn("解析工作流通知配置失败: workflowId={}", workflow.getId());
            return null;
        }
    }
}
