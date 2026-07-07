package com.ailite.service.impl;

import com.ailite.mapper.AgentPlanMapper;
import com.ailite.model.entity.AgentPlan;
import com.ailite.service.AgentPlanService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
@RequiredArgsConstructor
public class AgentPlanServiceImpl extends ServiceImpl<AgentPlanMapper, AgentPlan> implements AgentPlanService {

    private final AgentPlanMapper planMapper;

    @Override
    public AgentPlan createPlan(Long agentId, Long userId, Long tenantId, String sessionId,
                                String goal, String steps) {
        AgentPlan plan = new AgentPlan();
        plan.setAgentId(agentId);
        plan.setUserId(userId);
        plan.setTenantId(tenantId);
        plan.setSessionId(sessionId);
        plan.setGoal(goal);
        plan.setSteps(steps);
        plan.setStatus("pending");
        plan.setCompletedStep(0);
        planMapper.insert(plan);
        return plan;
    }

    @Override
    public AgentPlan updateStatus(Long planId, String status, Integer completedStep) {
        AgentPlan plan = planMapper.selectById(planId);
        if (plan == null) {
            return null;
        }
        plan.setStatus(status);
        if (completedStep != null) {
            plan.setCompletedStep(completedStep);
        }
        planMapper.updateById(plan);
        return plan;
    }

    @Override
    public IPage<AgentPlan> listPlans(Long agentId, Long userId, String status, int page, int pageSize) {
        LambdaQueryWrapper<AgentPlan> wrapper = new LambdaQueryWrapper<>();
        if (agentId != null) {
            wrapper.eq(AgentPlan::getAgentId, agentId);
        }
        if (userId != null) {
            wrapper.eq(AgentPlan::getUserId, userId);
        }
        if (status != null && !status.isBlank()) {
            wrapper.eq(AgentPlan::getStatus, status);
        }
        wrapper.orderByDesc(AgentPlan::getCreatedAt);
        return planMapper.selectPage(new Page<>(page, pageSize), wrapper);
    }

    @Override
    public List<AgentPlan> getActivePlansBySession(String sessionId) {
        LambdaQueryWrapper<AgentPlan> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(AgentPlan::getSessionId, sessionId);
        wrapper.in(AgentPlan::getStatus, "pending", "in_progress");
        wrapper.orderByDesc(AgentPlan::getCreatedAt);
        return planMapper.selectList(wrapper);
    }
}
