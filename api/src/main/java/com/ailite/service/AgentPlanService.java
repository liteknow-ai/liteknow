package com.ailite.service;

import com.ailite.model.entity.AgentPlan;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.service.IService;

import java.util.List;

/**
 * Agent 计划服务 — 管理 Agent 多步执行计划。
 */
public interface AgentPlanService extends IService<AgentPlan> {

    /**
     * 创建新计划。
     *
     * @param agentId   所属 Agent ID
     * @param userId    创建用户 ID
     * @param tenantId  租户 ID
     * @param sessionId 会话 ID
     * @param goal      计划目标
     * @param steps     步骤列表（JSON 数组字符串）
     * @return 创建后的计划
     */
    AgentPlan createPlan(Long agentId, Long userId, Long tenantId, String sessionId,
                         String goal, String steps);

    /**
     * 更新计划状态和进度。
     *
     * @param planId        计划 ID
     * @param status        新状态（in_progress/completed/failed）
     * @param completedStep 已完成步骤序号（可选）
     * @return 更新后的计划
     */
    AgentPlan updateStatus(Long planId, String status, Integer completedStep);

    /**
     * 查询指定 Agent 的计划列表。
     *
     * @param agentId  Agent ID
     * @param userId   用户 ID
     * @param status   状态过滤（可选）
     * @param page     页码
     * @param pageSize 每页条数
     * @return 分页结果
     */
    IPage<AgentPlan> listPlans(Long agentId, Long userId, String status, int page, int pageSize);

    /**
     * 查询指定会话中的活跃计划。
     *
     * @param sessionId 会话 ID
     * @return 活跃计划列表
     */
    List<AgentPlan> getActivePlansBySession(String sessionId);
}
