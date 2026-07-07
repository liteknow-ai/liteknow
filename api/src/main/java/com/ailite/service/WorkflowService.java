package com.ailite.service;

import com.ailite.model.entity.WfExecution;
import com.ailite.model.entity.WfWorkflow;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.IService;

import java.util.List;

public interface WorkflowService extends IService<WfWorkflow> {

    IPage<WfWorkflow> getList(Long userId, Page<WfWorkflow> page);

    WfWorkflow create(WfWorkflow workflow, Long userId);

    WfWorkflow update(Long id, WfWorkflow workflow);

    void delete(Long id);

    WfWorkflow getDetail(Long id);

    WfWorkflow rollback(Long id, Integer version);

    List<WfWorkflow> getVersions(Long id);

    List<WfExecution> getExecutionHistory(Long workflowId, int limit);

    /**
     * 分页查询执行记录（全部）
     */
    IPage<WfExecution> getExecutionPage(Long userId, Page<WfExecution> page);

    /**
     * 更新工作流状态（active / paused）
     */
    void updateStatus(Long id, String status);
}
