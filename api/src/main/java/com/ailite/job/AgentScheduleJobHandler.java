package com.ailite.job;

import com.ailite.mapper.AgentScheduleMapper;
import com.ailite.model.entity.AgentSchedule;
import com.xxl.job.core.context.XxlJobHelper;
import com.xxl.job.core.handler.annotation.XxlJob;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;

/**
 * XXL-Job 任务处理器 — 执行 Agent 定时任务。
 * <p>
 * executorParam 格式：agent_schedule 的 ID。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AgentScheduleJobHandler {

    private final AgentScheduleMapper scheduleMapper;

    @XxlJob("agentScheduleJobHandler")
    public void execute() {
        String param = XxlJobHelper.getJobParam();
        long scheduleId;
        try {
            scheduleId = Long.parseLong(param);
        } catch (NumberFormatException e) {
            XxlJobHelper.log("参数格式错误，期望 scheduleId: {}", param);
            return;
        }

        AgentSchedule schedule = scheduleMapper.selectById(scheduleId);
        if (schedule == null) {
            XxlJobHelper.log("任务不存在: scheduleId={}", scheduleId);
            return;
        }

        if (!"active".equals(schedule.getStatus())) {
            XxlJobHelper.log("任务非活跃状态，跳过执行: scheduleId={}, status={}", scheduleId, schedule.getStatus());
            return;
        }

        log.info("Agent 定时任务开始执行: scheduleId={}, name={}", scheduleId, schedule.getName());

        try {
            // 执行具体的任务逻辑
            // 根据 task_type 分发到不同的执行器
            String result = executeTask(schedule);

            // 更新运行记录
            schedule.setTotalRunCount(schedule.getTotalRunCount() != null ? schedule.getTotalRunCount() + 1 : 1);
            schedule.setLastRunAt(LocalDateTime.now());
            schedule.setLastRunResult("success");
            scheduleMapper.updateById(schedule);

            XxlJobHelper.log("任务执行完成: scheduleId={}, result={}", scheduleId, result);
        } catch (Exception e) {
            log.error("Agent 定时任务执行失败: scheduleId={}", scheduleId, e);

            schedule.setLastRunAt(LocalDateTime.now());
            schedule.setLastRunResult("failed");
            scheduleMapper.updateById(schedule);

            XxlJobHelper.log("任务执行失败: scheduleId={}, error={}", scheduleId, e.getMessage());
        }
    }

    private String executeTask(AgentSchedule schedule) {
        // 根据 task_type 分发任务
        // 当前只实现通用的 agent 任务类型
        String taskType = schedule.getTaskType();
        String taskParams = schedule.getTaskParams();

        XxlJobHelper.log("执行任务类型: {}, 参数: {}", taskType, taskParams);

        // TODO: 根据 task_type 调用对应的服务执行任务
        // 例如: "send_message" → 调用 ChatService
        //        "kb_sync" → 调用 KnowledgeBaseService 等
        return "任务执行完成: type=" + taskType;
    }
}
