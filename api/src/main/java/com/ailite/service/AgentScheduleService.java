package com.ailite.service;

import com.ailite.model.entity.AgentSchedule;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.service.IService;

/**
 * Agent 定时任务服务 — 管理 Agent 定时任务及 XXL-Job 同步。
 */
public interface AgentScheduleService extends IService<AgentSchedule> {

    /**
     * 分页查询定时任务。
     *
     * @param agentId  Agent ID（可选）
     * @param userId   用户 ID（可选）
     * @param status   状态过滤（可选）
     * @param page     页码
     * @param pageSize 每页条数
     * @return 分页结果
     */
    IPage<AgentSchedule> listSchedules(Long agentId, Long userId, String status, int page, int pageSize);

    /**
     * 停止定时任务。
     * 更新本地状态为 paused，同时通知 XXL-Job Admin 停止任务。
     *
     * @param scheduleId 任务 ID
     * @param userId     操作用户 ID
     * @param reason     停止原因（可选）
     * @return 停止后的任务
     */
    AgentSchedule stopSchedule(Long scheduleId, Long userId, String reason);

    /**
     * 注册任务到 XXL-Job Admin。
     *
     * @param schedule 本地任务记录
     * @return XXL-Job 返回的任务 ID
     */
    Integer registerToXxlJob(AgentSchedule schedule);
}
