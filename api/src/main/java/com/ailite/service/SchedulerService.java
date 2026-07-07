package com.ailite.service;

import com.ailite.mapper.WfExecutionMapper;
import com.ailite.mapper.WfWorkflowMapper;
import com.ailite.model.entity.WfExecution;
import com.ailite.model.entity.WfWorkflow;
import com.ailite.service.impl.WorkflowExecutionServiceImpl;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.temporal.TemporalAdjusters;
import java.util.List;

/**
 * 自动化工作流定时调度器
 *
 * 每分钟扫描 wf_workflow 表，找出到期的 active 工作流并触发异步执行。
 * 依赖 Spring @Scheduled，无需 Quartz 等外部调度器。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SchedulerService {

    private final WfWorkflowMapper workflowMapper;
    private final WfExecutionMapper executionMapper;

    @Autowired
    @Lazy
    private WorkflowExecutionServiceImpl workflowExecutionService;

    /**
     * 每分钟扫描到期工作流
     *
     * 同时扫描 nextRunTime IS NULL 的 active 工作流（如新建/激活后尚未初始化的），
     * 为其计算下次触发时间并持久化，避免调度器永远跳过它们。
     */
    @Scheduled(fixedRate = 60_000)
    public void scanDueWorkflows() {
        LambdaQueryWrapper<WfWorkflow> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(WfWorkflow::getStatus, "active")
                .and(w -> w.isNotNull(WfWorkflow::getNextRunTime)
                           .le(WfWorkflow::getNextRunTime, LocalDateTime.now())
                           .or()
                           .isNull(WfWorkflow::getNextRunTime));
        List<WfWorkflow> candidates = workflowMapper.selectList(wrapper);

        if (candidates.isEmpty()) {
            return;
        }

        log.info("调度器扫描到 {} 个候选工作流", candidates.size());

        for (WfWorkflow workflow : candidates) {
            try {
                // 解析 config 计算下次触发时间
                JSONObject config = null;
                if (workflow.getConfig() != null) {
                    config = JSON.parseObject(workflow.getConfig());
                }

                // 对于 nextRunTime 为空的工作流，先初始化下次触发时间但不触发执行
                if (workflow.getNextRunTime() == null) {
                    LocalDateTime nextRun = calculateNextRunTime(config);
                    if (nextRun == null) {
                        // 无定时配置，跳过
                        continue;
                    }
                    workflow.setNextRunTime(nextRun);
                    workflowMapper.updateById(workflow);
                    log.debug("工作流下次触发时间初始化: id={}, name={}, nextRun={}", workflow.getId(), workflow.getName(), nextRun);
                    continue;
                }

                // 并发控制：同一工作流上次执行尚未完成时跳过本次触发
                if (hasRunningExecution(workflow.getId())) {
                    log.warn("工作流 {} 仍有执行中的任务，跳过本次调度", workflow.getId());
                    continue;
                }

                // 触发异步执行（使用工作流创建者作为 userId）
                Long userId = workflow.getCreatorId();
                workflowExecutionService.execute(workflow.getId(), "scheduled", userId);

                // 计算并更新下次触发时间
                LocalDateTime nextRun = calculateNextRunTime(config);
                workflow.setNextRunTime(nextRun);
                workflowMapper.updateById(workflow);

                log.debug("工作流调度触发: id={}, name={}, nextRun={}", workflow.getId(), workflow.getName(), nextRun);
            } catch (Exception e) {
                log.error("调度执行工作流失败: id={}", workflow.getId(), e);
            }
        }
    }

    /** 检查指定工作流是否存在正在运行的执行记录 */
    private boolean hasRunningExecution(Long workflowId) {
        LambdaQueryWrapper<WfExecution> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(WfExecution::getWorkflowId, workflowId)
                .eq(WfExecution::getStatus, "running");
        return executionMapper.selectCount(wrapper) > 0;
    }

    /**
     * 根据 config.scheduleConfig 计算下次触发时间
     */
    public static LocalDateTime calculateNextRunTime(JSONObject config) {
        if (config == null) return null;
        JSONObject sc = config.getJSONObject("scheduleConfig");
        if (sc == null) return null;

        String type = sc.getString("type"); // daily / weekly / monthly
        String timeStr = sc.getString("time"); // HH:mm
        if (type == null || timeStr == null) return null;

        LocalTime triggerTime;
        try {
            triggerTime = LocalTime.parse(timeStr);
        } catch (Exception e) {
            log.warn("解析 scheduleConfig.time 失败: {}", timeStr);
            return null;
        }

        LocalDate today = LocalDate.now();
        LocalDateTime todayAtTime = LocalDateTime.of(today, triggerTime);

        return switch (type) {
            case "daily" -> {
                // 如果今天已过，推到明天
                if (todayAtTime.isBefore(LocalDateTime.now())) {
                    yield todayAtTime.plusDays(1);
                }
                yield todayAtTime;
            }
            case "weekly" -> {
                List<Integer> daysOfWeek = sc.getList("daysOfWeek", Integer.class);
                if (daysOfWeek == null || daysOfWeek.isEmpty()) {
                    // 未指定日期，推后一周
                    yield todayAtTime.plusWeeks(1);
                }
                // 找到今天之后的最近一个指定日
                DayOfWeek currentDow = today.getDayOfWeek();
                for (int i = 0; i <= 7; i++) {
                    DayOfWeek checkDow = currentDow.plus(i);
                    if (daysOfWeek.contains(checkDow.getValue() % 7)) {
                        LocalDateTime candidate = todayAtTime.plusDays(i);
                        if (candidate.isAfter(LocalDateTime.now())) {
                            yield candidate;
                        }
                    }
                }
                // 全都过了，推到下周第一个指定日
                int firstDay = daysOfWeek.get(0);
                yield todayAtTime.with(TemporalAdjusters.next(DayOfWeek.of(firstDay == 0 ? 7 : firstDay)));
            }
            case "monthly" -> {
                Integer dayOfMonth = sc.getInteger("dayOfMonth");
                if (dayOfMonth == null) {
                    // 未指定日期，默认今天；若今天已过，推到下月同日
                    if (todayAtTime.isBefore(LocalDateTime.now())) {
                        yield todayAtTime.plusMonths(1);
                    }
                    yield todayAtTime;
                }
                // 使用指定日期计算下次执行时间
                LocalDate candidateDate = today.withDayOfMonth(Math.min(dayOfMonth, today.lengthOfMonth()));
                LocalDateTime candidate = LocalDateTime.of(candidateDate, triggerTime);
                if (candidate.isBefore(LocalDateTime.now()) || candidate.isEqual(LocalDateTime.now())) {
                    // 本月已过，推到下月
                    LocalDate nextMonth = today.plusMonths(1);
                    int maxDay = nextMonth.lengthOfMonth();
                    candidateDate = nextMonth.withDayOfMonth(Math.min(dayOfMonth, maxDay));
                    yield LocalDateTime.of(candidateDate, triggerTime);
                }
                yield candidate;
            }
            default -> null;
        };
    }
}
