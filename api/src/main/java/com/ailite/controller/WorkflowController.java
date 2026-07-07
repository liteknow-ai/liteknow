package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.exception.BusinessException;
import com.ailite.model.entity.WfExecution;
import com.ailite.model.entity.WfWorkflow;
import com.ailite.service.WorkflowExecutionService;
import com.ailite.service.WorkflowService;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Slf4j
@RestController
@RequestMapping("/workflow")
@RequiredArgsConstructor
public class WorkflowController {

    private final WorkflowService workflowService;

    private final WorkflowExecutionService workflowExecutionService;

    private final ObjectMapper objectMapper;

    @GetMapping
    public Result<IPage<WorkflowVO>> listWorkflows(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String category) {
        Long userId = getCurrentUserId();
        Page<WfWorkflow> pageParam = new Page<>(page, size);
        IPage<WfWorkflow> workflowPage = workflowService.getList(userId, pageParam);
        IPage<WorkflowVO> resultPage = workflowPage.convert(this::convertToVO);
        return Result.success(resultPage);
    }

    @GetMapping("/{workflowId}")
    public Result<WorkflowVO> getWorkflow(@PathVariable Long workflowId) {
        WfWorkflow workflow = workflowService.getDetail(workflowId);
        return Result.success(convertToVO(workflow));
    }

    @PostMapping("/save")
    @OperationLog("创建工作流")
    public Result<WorkflowVO> saveWorkflow(@RequestBody WorkflowSaveDTO dto) {
        Long userId = getCurrentUserId();
        WfWorkflow workflow = new WfWorkflow();
        workflow.setName(dto.name());
        workflow.setDescription(dto.description());
        if (dto.config() != null) {
            workflow.setConfig(JSON.toJSONString(dto.config()));
        }
        WfWorkflow saved = workflowService.create(workflow, userId);
        return Result.success(convertToVO(saved));
    }

    @PutMapping("/{workflowId}")
    @OperationLog("更新工作流")
    public Result<WorkflowVO> updateWorkflow(@PathVariable Long workflowId, @RequestBody WorkflowSaveDTO dto) {
        WfWorkflow workflow = new WfWorkflow();
        workflow.setName(dto.name());
        workflow.setDescription(dto.description());
        if (dto.config() != null) {
            workflow.setConfig(JSON.toJSONString(dto.config()));
        }
        WfWorkflow updated = workflowService.update(workflowId, workflow);
        return Result.success(convertToVO(updated));
    }

    @DeleteMapping("/{workflowId}")
    @OperationLog("删除工作流")
    public Result<Void> deleteWorkflow(@PathVariable Long workflowId) {
        workflowService.delete(workflowId);
        return Result.success();
    }

    @PostMapping("/{workflowId}/execute")
    @OperationLog("执行工作流")
    public Result<ExecutionVO> executeWorkflow(@PathVariable Long workflowId) {
        Long userId = getCurrentUserId();
        WfExecution execution = workflowExecutionService.execute(workflowId, "manual", userId);
        return Result.success(convertExecutionToVO(execution));
    }

    @PutMapping("/{workflowId}/status")
    @OperationLog("切换工作流状态")
    public Result<Void> updateStatus(@PathVariable Long workflowId, @RequestBody StatusUpdateDTO dto) {
        workflowService.updateStatus(workflowId, dto.status());
        return Result.success();
    }

    @GetMapping("/{workflowId}/executions")
    public Result<List<ExecutionVO>> getExecutionHistory(
            @PathVariable Long workflowId,
            @RequestParam(defaultValue = "10") int limit) {
        List<WfExecution> executions = workflowService.getExecutionHistory(workflowId, limit);
        List<ExecutionVO> result = executions.stream()
                .map(this::convertExecutionToVO)
                .collect(Collectors.toList());
        return Result.success(result);
    }

    @GetMapping("/executions")
    public Result<IPage<ExecutionVO>> listExecutions(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        Long userId = getCurrentUserId();
        Page<WfExecution> pageParam = new Page<>(page, size);
        IPage<WfExecution> executionPage = workflowService.getExecutionPage(userId, pageParam);
        IPage<ExecutionVO> resultPage = executionPage.convert(this::convertExecutionToVO);
        return Result.success(resultPage);
    }

    @PostMapping("/{workflowId}/rollback/{version}")
    @OperationLog("回滚工作流")
    public Result<Void> rollbackWorkflow(@PathVariable Long workflowId, @PathVariable Integer version) {
        workflowService.rollback(workflowId, version);
        return Result.success();
    }

    @GetMapping("/{workflowId}/versions")
    public Result<List<WorkflowVersionVO>> getWorkflowVersions(@PathVariable Long workflowId) {
        List<WfWorkflow> versions = workflowService.getVersions(workflowId);
        List<WorkflowVersionVO> result = versions.stream()
                .map(v -> new WorkflowVersionVO(v.getVersion()))
                .collect(Collectors.toList());
        return Result.success(result);
    }

    private WorkflowVO convertToVO(WfWorkflow workflow) {
        Map<String, Object> configMap = null;
        if (workflow.getConfig() != null) {
            try {
                configMap = objectMapper.readValue(workflow.getConfig(), new TypeReference<>() {});
            } catch (Exception e) {
                log.warn("解析工作流配置JSON失败: workflowId={}", workflow.getId(), e);
            }
        }
        return new WorkflowVO(
                String.valueOf(workflow.getId()),
                workflow.getName(),
                workflow.getDescription(),
                configMap,
                workflow.getVersion(),
                workflow.getStatus(),
                String.valueOf(workflow.getCreatorId()),
                workflow.getCreatedAt() != null ? workflow.getCreatedAt().toString() : null,
                workflow.getUpdatedAt() != null ? workflow.getUpdatedAt().toString() : null,
                workflow.getNextRunTime() != null ? workflow.getNextRunTime().toString() : null,
                workflow.getLastRunTime() != null ? workflow.getLastRunTime().toString() : null,
                workflow.getTotalRuns() != null ? workflow.getTotalRuns() : 0,
                workflow.getSuccessRate() != null ? workflow.getSuccessRate() : 0.0
        );
    }

    private ExecutionVO convertExecutionToVO(WfExecution execution) {
        return new ExecutionVO(
                String.valueOf(execution.getId()),
                String.valueOf(execution.getWorkflowId()),
                execution.getStatus(),
                execution.getOutputData(),
                execution.getErrorMessage(),
                execution.getStartTime() != null ? execution.getStartTime().toString() : null,
                execution.getEndTime() != null ? execution.getEndTime().toString() : null,
                execution.getTriggerType(),
                execution.getDurationMs(),
                execution.getSessionId()
        );
    }

    private Long getCurrentUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getPrincipal() == null) {
            return 1L;
        }
        return (Long) authentication.getPrincipal();
    }

    // ---- Records ----

    public record WorkflowVO(
            String id,
            String name,
            String description,
            Map<String, Object> config,
            int version,
            String status,
            String creatorId,
            String createTime,
            String updateTime,
            String nextRunTime,
            String lastRunTime,
            int totalRuns,
            double successRate
    ) {}

    public record WorkflowSaveDTO(
            String name,
            String description,
            Map<String, Object> config
    ) {}

    public record ExecutionVO(
            String executionId,
            String workflowId,
            String status,
            String outputData,
            String errorMessage,
            String startTime,
            String endTime,
            String triggerType,
            Integer durationMs,
            String sessionId
    ) {}

    public record StatusUpdateDTO(
            String status
    ) {}

    public record WorkflowVersionVO(
            int version
    ) {}
}
