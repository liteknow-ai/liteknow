package com.ailite.service.impl;

import com.ailite.mapper.AgentScheduleMapper;
import com.ailite.model.entity.AgentSchedule;
import com.ailite.service.AgentScheduleService;
import com.ailite.service.XxlJobAdminClient;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@RequiredArgsConstructor
public class AgentScheduleServiceImpl extends ServiceImpl<AgentScheduleMapper, AgentSchedule> implements AgentScheduleService {

    private final AgentScheduleMapper scheduleMapper;
    private final XxlJobAdminClient xxlJobAdminClient;

    @Override
    public IPage<AgentSchedule> listSchedules(Long agentId, Long userId, String status, int page, int pageSize) {
        LambdaQueryWrapper<AgentSchedule> wrapper = new LambdaQueryWrapper<>();
        if (agentId != null) {
            wrapper.eq(AgentSchedule::getAgentId, agentId);
        }
        if (userId != null) {
            wrapper.eq(AgentSchedule::getUserId, userId);
        }
        if (status != null && !status.isBlank()) {
            wrapper.eq(AgentSchedule::getStatus, status);
        }
        wrapper.orderByDesc(AgentSchedule::getCreatedAt);
        return scheduleMapper.selectPage(new Page<>(page, pageSize), wrapper);
    }

    @Override
    public AgentSchedule stopSchedule(Long scheduleId, Long userId, String reason) {
        AgentSchedule schedule = scheduleMapper.selectById(scheduleId);
        if (schedule == null) {
            return null;
        }

        schedule.setStatus("paused");
        scheduleMapper.updateById(schedule);

        // 如果已在 XXL-Job 注册，通知 Admin 停止
        if (schedule.getXxlJobId() != null) {
            try {
                xxlJobAdminClient.stopJob(schedule.getXxlJobId());
                log.info("XXL-Job 任务已停止: xxlJobId={}, reason={}", schedule.getXxlJobId(), reason);
            } catch (Exception e) {
                log.warn("XXL-Job 停止失败（不影响本地状态）: xxlJobId={}", schedule.getXxlJobId(), e);
            }
        }

        return schedule;
    }

    @Override
    public Integer registerToXxlJob(AgentSchedule schedule) {
        try {
            Integer jobId = xxlJobAdminClient.addJob(
                    "agentScheduleJobHandler",
                    schedule.getName(),
                    schedule.getCronExpr(),
                    String.valueOf(schedule.getId())
            );
            log.info("XXL-Job 任务注册成功: scheduleId={}, xxlJobId={}", schedule.getId(), jobId);
            return jobId;
        } catch (Exception e) {
            log.warn("XXL-Job 注册失败（不影响本地记录）: scheduleId={}", schedule.getId(), e);
            return null;
        }
    }
}
