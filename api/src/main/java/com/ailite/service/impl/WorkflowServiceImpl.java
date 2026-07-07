package com.ailite.service.impl;

import com.ailite.common.exception.BusinessException;
import com.ailite.mapper.WfExecutionMapper;
import com.ailite.mapper.WfWorkflowMapper;
import com.ailite.model.entity.WfExecution;
import com.ailite.model.entity.WfWorkflow;
import com.ailite.service.SchedulerService;
import com.ailite.service.WorkflowService;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.BeanUtils;
import org.springframework.stereotype.Service;

import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
public class WorkflowServiceImpl extends ServiceImpl<WfWorkflowMapper, WfWorkflow> implements WorkflowService {

    private final WfWorkflowMapper workflowMapper;
    private final WfExecutionMapper executionMapper;

    @Override
    public IPage<WfWorkflow> getList(Long userId, Page<WfWorkflow> page) {
        LambdaQueryWrapper<WfWorkflow> wrapper = new LambdaQueryWrapper<>();
        if (userId != null) {
            wrapper.eq(WfWorkflow::getCreatorId, userId);
        }
        wrapper.orderByDesc(WfWorkflow::getCreatedAt);
        return workflowMapper.selectPage(page, wrapper);
    }

    @Override
    public WfWorkflow create(WfWorkflow workflow, Long userId) {
        workflow.setCreatorId(userId);
        workflow.setVersion(1);
        workflow.setStatus("active");
        if (workflow.getTotalRuns() == null) {
            workflow.setTotalRuns(0);
        }
        if (workflow.getSuccessRate() == null) {
            workflow.setSuccessRate(0.0);
        }
        refreshNextRunTime(workflow);
        workflowMapper.insert(workflow);
        return workflow;
    }

    @Override
    public WfWorkflow update(Long id, WfWorkflow workflow) {
        WfWorkflow existing = workflowMapper.selectById(id);
        if (existing == null) {
            throw BusinessException.notFound("WfWorkflow", id);
        }
        // 复制非空字段（config 由调用方传入完整 JSON）
        BeanUtils.copyProperties(workflow, existing, "id", "creatorId", "createdAt");
        existing.setVersion(existing.getVersion() + 1);
        refreshNextRunTime(existing);
        workflowMapper.updateById(existing);
        return existing;
    }

    @Override
    public void delete(Long id) {
        WfWorkflow workflow = workflowMapper.selectById(id);
        if (workflow == null) {
            throw BusinessException.notFound("WfWorkflow", id);
        }
        workflowMapper.deleteById(id);
    }

    @Override
    public WfWorkflow getDetail(Long id) {
        WfWorkflow workflow = workflowMapper.selectById(id);
        if (workflow == null) {
            throw BusinessException.notFound("WfWorkflow", id);
        }
        return workflow;
    }

    @Override
    public WfWorkflow rollback(Long id, Integer version) {
        WfWorkflow workflow = workflowMapper.selectById(id);
        if (workflow == null) {
            throw BusinessException.notFound("WfWorkflow", id);
        }
        workflow.setVersion(version);
        workflowMapper.updateById(workflow);
        return workflow;
    }

    @Override
    public List<WfWorkflow> getVersions(Long id) {
        LambdaQueryWrapper<WfWorkflow> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(WfWorkflow::getId, id);
        return workflowMapper.selectList(wrapper);
    }

    @Override
    public List<WfExecution> getExecutionHistory(Long workflowId, int limit) {
        LambdaQueryWrapper<WfExecution> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(WfExecution::getWorkflowId, workflowId)
               .orderByDesc(WfExecution::getCreatedAt)
               .last("LIMIT " + limit);
        return executionMapper.selectList(wrapper);
    }

    @Override
    public IPage<WfExecution> getExecutionPage(Long userId, Page<WfExecution> page) {
        LambdaQueryWrapper<WfExecution> wrapper = new LambdaQueryWrapper<>();
        if (userId != null) {
            wrapper.eq(WfExecution::getCreatedBy, userId);
        }
        wrapper.orderByDesc(WfExecution::getCreatedAt);
        return executionMapper.selectPage(page, wrapper);
    }

    @Override
    public void updateStatus(Long id, String status) {
        WfWorkflow workflow = workflowMapper.selectById(id);
        if (workflow == null) {
            throw BusinessException.notFound("WfWorkflow", id);
        }
        workflow.setStatus(status);
        if ("active".equals(status)) {
            refreshNextRunTime(workflow);
        } else {
            workflow.setNextRunTime(null);
        }
        workflowMapper.updateById(workflow);
    }

    /** 根据 config 中的 scheduleConfig 刷新 nextRunTime */
    private void refreshNextRunTime(WfWorkflow workflow) {
        if (!"active".equals(workflow.getStatus())) {
            workflow.setNextRunTime(null);
            return;
        }
        if (workflow.getConfig() != null) {
            try {
                JSONObject configObj = JSON.parseObject(workflow.getConfig());
                workflow.setNextRunTime(SchedulerService.calculateNextRunTime(configObj));
            } catch (Exception e) {
                log.warn("计算下次触发时间失败: workflowId={}", workflow.getId(), e);
                workflow.setNextRunTime(null);
            }
        } else {
            workflow.setNextRunTime(null);
        }
    }
}
