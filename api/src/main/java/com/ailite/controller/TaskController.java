package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.exception.BusinessException;
import com.ailite.common.exception.SystemException;
import com.ailite.common.ResultCode;
import com.ailite.service.DocumentJobService;
import com.ailite.service.DocumentService;
import com.ailite.service.FtTaskService;
import com.ailite.service.KbEvaluationTaskService;
import com.ailite.service.ModelDownloadJobService;
import com.ailite.model.entity.FtTask;
import com.ailite.model.entity.KbDocument;
import com.ailite.model.entity.KbDocumentJob;
import com.ailite.model.entity.KbEvaluationTask;
import com.ailite.model.entity.ModelDownloadJob;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.List;

/**
 * 任务管理 Controller - 统一管理所有后台任务
 */
@Slf4j
@RestController
@RequestMapping("/task")
@RequiredArgsConstructor
@RequirePermission("finetune")
public class TaskController {

    private final DocumentJobService documentJobService;
    private final DocumentService documentService;
    private final FtTaskService ftTaskService;
    private final KbEvaluationTaskService evaluationTaskService;
    private final ModelDownloadJobService modelDownloadJobService;

    /**
     * 获取任务列表
     */
    @GetMapping("/list")
    public Result<TaskListVO> listTasks(
            @RequestParam(defaultValue = "all") String type,
            @RequestParam(defaultValue = "all") String status,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {

        List<TaskVO> allTasks = new ArrayList<>();

        // 获取文档处理任务
        if ("all".equals(type) || "document_job".equals(type)) {
            LambdaQueryWrapper<KbDocumentJob> wrapper = new LambdaQueryWrapper<>();
            if (!"all".equals(status)) {
                wrapper.eq(KbDocumentJob::getStatus, status);
            }
            wrapper.orderByDesc(KbDocumentJob::getCreatedAt);
            List<KbDocumentJob> jobs = documentJobService.list(wrapper);
            for (KbDocumentJob job : jobs) {
                allTasks.add(toDocumentJobVO(job));
            }
        }

        // 获取微调任务
        if ("all".equals(type) || "finetune".equals(type)) {
            LambdaQueryWrapper<FtTask> wrapper = new LambdaQueryWrapper<>();
            if (!"all".equals(status)) {
                wrapper.eq(FtTask::getStatus, mapFinetuneStatus(status));
            }
            wrapper.orderByDesc(FtTask::getCreatedAt);
            List<FtTask> tasks = ftTaskService.list(wrapper);
            for (FtTask task : tasks) {
                allTasks.add(toFinetuneTaskVO(task));
            }
        }

        // 获取评估任务
        if ("all".equals(type) || "evaluation".equals(type)) {
            LambdaQueryWrapper<KbEvaluationTask> wrapper = new LambdaQueryWrapper<>();
            if (!"all".equals(status)) {
                wrapper.eq(KbEvaluationTask::getStatus, status);
            }
            wrapper.orderByDesc(KbEvaluationTask::getCreatedAt);
            List<KbEvaluationTask> tasks = evaluationTaskService.list(wrapper);
            for (KbEvaluationTask task : tasks) {
                allTasks.add(toEvaluationTaskVO(task));
            }
        }

        // 获取模型下载任务
        if ("all".equals(type) || "model_download".equals(type)) {
            LambdaQueryWrapper<ModelDownloadJob> wrapper = new LambdaQueryWrapper<>();
            if (!"all".equals(status)) {
                wrapper.eq(ModelDownloadJob::getStatus, status);
            }
            wrapper.orderByDesc(ModelDownloadJob::getCreatedAt);
            List<ModelDownloadJob> jobs = modelDownloadJobService.list(wrapper);
            for (ModelDownloadJob job : jobs) {
                allTasks.add(toModelDownloadJobVO(job));
            }
        }

        // 排序：运行中优先，然后按创建时间降序
        allTasks.sort((a, b) -> {
            if ("running".equals(a.status) && !"running".equals(b.status)) return -1;
            if (!"running".equals(a.status) && "running".equals(b.status)) return 1;
            return b.createdAt.compareTo(a.createdAt);
        });

        // 分页
        int total = allTasks.size();
        int fromIndex = (page - 1) * size;
        int toIndex = Math.min(fromIndex + size, total);
        List<TaskVO> records = fromIndex < total ? allTasks.subList(fromIndex, toIndex) : new ArrayList<>();

        return Result.success(new TaskListVO(records, total));
    }

    /**
     * 获取任务统计数据
     */
    @GetMapping("/stats")
    public Result<TaskStatsVO> getStats() {
        // 文档处理任务统计
        LambdaQueryWrapper<KbDocumentJob> pendingWrapper = new LambdaQueryWrapper<>();
        pendingWrapper.eq(KbDocumentJob::getStatus, "pending");
        int docPending = (int) documentJobService.count(pendingWrapper);

        LambdaQueryWrapper<KbDocumentJob> processingWrapper = new LambdaQueryWrapper<>();
        processingWrapper.eq(KbDocumentJob::getStatus, "processing");
        int docRunning = (int) documentJobService.count(processingWrapper);

        LambdaQueryWrapper<KbDocumentJob> completedWrapper = new LambdaQueryWrapper<>();
        completedWrapper.eq(KbDocumentJob::getStatus, "completed");
        int docCompleted = (int) documentJobService.count(completedWrapper);

        LambdaQueryWrapper<KbDocumentJob> failedWrapper = new LambdaQueryWrapper<>();
        failedWrapper.eq(KbDocumentJob::getStatus, "failed");
        int docFailed = (int) documentJobService.count(failedWrapper);

        // 微调任务统计
        LambdaQueryWrapper<FtTask> ftPendingWrapper = new LambdaQueryWrapper<>();
        ftPendingWrapper.eq(FtTask::getStatus, 0);
        int ftPending = (int) ftTaskService.count(ftPendingWrapper);

        LambdaQueryWrapper<FtTask> ftRunningWrapper = new LambdaQueryWrapper<>();
        ftRunningWrapper.eq(FtTask::getStatus, 1);
        int ftRunning = (int) ftTaskService.count(ftRunningWrapper);

        LambdaQueryWrapper<FtTask> ftCompletedWrapper = new LambdaQueryWrapper<>();
        ftCompletedWrapper.eq(FtTask::getStatus, 2);
        int ftCompleted = (int) ftTaskService.count(ftCompletedWrapper);

        LambdaQueryWrapper<FtTask> ftFailedWrapper = new LambdaQueryWrapper<>();
        ftFailedWrapper.eq(FtTask::getStatus, 3);
        int ftFailed = (int) ftTaskService.count(ftFailedWrapper);

        // 评估任务统计
        LambdaQueryWrapper<KbEvaluationTask> evalPendingWrapper = new LambdaQueryWrapper<>();
        evalPendingWrapper.eq(KbEvaluationTask::getStatus, "pending");
        int evalPending = (int) evaluationTaskService.count(evalPendingWrapper);

        LambdaQueryWrapper<KbEvaluationTask> evalRunningWrapper = new LambdaQueryWrapper<>();
        evalRunningWrapper.eq(KbEvaluationTask::getStatus, "running");
        int evalRunning = (int) evaluationTaskService.count(evalRunningWrapper);

        LambdaQueryWrapper<KbEvaluationTask> evalCompletedWrapper = new LambdaQueryWrapper<>();
        evalCompletedWrapper.eq(KbEvaluationTask::getStatus, "completed");
        int evalCompleted = (int) evaluationTaskService.count(evalCompletedWrapper);

        LambdaQueryWrapper<KbEvaluationTask> evalFailedWrapper = new LambdaQueryWrapper<>();
        evalFailedWrapper.eq(KbEvaluationTask::getStatus, "failed");
        int evalFailed = (int) evaluationTaskService.count(evalFailedWrapper);

        // 模型下载任务统计
        LambdaQueryWrapper<ModelDownloadJob> mdPendingWrapper = new LambdaQueryWrapper<>();
        mdPendingWrapper.eq(ModelDownloadJob::getStatus, "pending");
        int mdPending = (int) modelDownloadJobService.count(mdPendingWrapper);

        LambdaQueryWrapper<ModelDownloadJob> mdRunningWrapper = new LambdaQueryWrapper<>();
        mdRunningWrapper.eq(ModelDownloadJob::getStatus, "running");
        int mdRunning = (int) modelDownloadJobService.count(mdRunningWrapper);

        LambdaQueryWrapper<ModelDownloadJob> mdCompletedWrapper = new LambdaQueryWrapper<>();
        mdCompletedWrapper.eq(ModelDownloadJob::getStatus, "completed");
        int mdCompleted = (int) modelDownloadJobService.count(mdCompletedWrapper);

        LambdaQueryWrapper<ModelDownloadJob> mdFailedWrapper = new LambdaQueryWrapper<>();
        mdFailedWrapper.eq(ModelDownloadJob::getStatus, "failed");
        int mdFailed = (int) modelDownloadJobService.count(mdFailedWrapper);

        return Result.success(new TaskStatsVO(
                docPending + ftPending + evalPending + mdPending,
                docRunning + ftRunning + evalRunning + mdRunning,
                docCompleted + ftCompleted + evalCompleted + mdCompleted,
                docFailed + ftFailed + evalFailed + mdFailed
        ));
    }

    /**
     * 重试任务
     */
    @PostMapping("/{type}/{id}/retry")
    @OperationLog("重试任务")
    public Result<Void> retryTask(@PathVariable String type, @PathVariable Long id) {
        try {
            if ("document_job".equals(type)) {
                KbDocumentJob job = documentJobService.getById(id);
                if (job != null) {
                    job.setStatus("pending");
                    job.setRetryCount(0);
                    job.setErrorMessage(null);
                    documentJobService.updateById(job);
                    log.info("重试文档处理任务: id={}", id);
                }
            } else if ("finetune".equals(type)) {
                FtTask task = ftTaskService.getById(id);
                if (task != null) {
                    task.setStatus(0);
                    task.setProgress(0);
                    task.setErrorMsg(null);
                    ftTaskService.updateById(task);
                    log.info("重试微调任务: id={}", id);
                }
            } else if ("evaluation".equals(type)) {
                KbEvaluationTask task = evaluationTaskService.getById(id);
                if (task != null) {
                    task.setStatus("pending");
                    task.setProgress(0);
                    evaluationTaskService.updateById(task);
                    log.info("重试评估任务: id={}", id);
                }
            } else if ("model_download".equals(type)) {
                ModelDownloadJob job = modelDownloadJobService.getById(id);
                if (job != null) {
                    job.setStatus("pending");
                    job.setRetryCount(0);
                    job.setErrorMessage(null);
                    modelDownloadJobService.updateById(job);
                    log.info("重试模型下载任务: id={}", id);
                }
            }
            return Result.success();
        } catch (Exception e) {
            log.error("重试任务失败: type={}, id={}", type, id, e);
            throw new BusinessException(ResultCode.SYSTEM_ERROR, "task.retryFailed");
        }
    }

    /**
     * 取消任务
     */
    @PostMapping("/{type}/{id}/cancel")
    @OperationLog("取消任务")
    public Result<Void> cancelTask(@PathVariable String type, @PathVariable Long id) {
        try {
            if ("document_job".equals(type)) {
                KbDocumentJob job = documentJobService.getById(id);
                if (job != null && ("pending".equals(job.getStatus()) || "processing".equals(job.getStatus()))) {
                    job.setStatus("cancelled");
                    documentJobService.updateById(job);
                    // 同步更新文档状态为未处理（前端文档列表根据 parseStatus 显示）
                    if (job.getDocumentId() != null) {
                        KbDocument doc = documentService.getById(job.getDocumentId());
                        if (doc != null) {
                            doc.setParseStatus(0);
                            doc.setParseError("任务已取消");
                            documentService.updateById(doc);
                        }
                    }
                    log.info("取消文档处理任务: id={}, documentId={}", id, job.getDocumentId());
                }
            } else if ("finetune".equals(type)) {
                FtTask task = ftTaskService.getById(id);
                if (task != null && (task.getStatus() == 0 || task.getStatus() == 1)) {
                    task.setStatus(4); // 4 = stopped/cancelled
                    ftTaskService.updateById(task);
                    log.info("取消微调任务: id={}", id);
                }
            } else if ("evaluation".equals(type)) {
                KbEvaluationTask task = evaluationTaskService.getById(id);
                if (task != null && ("pending".equals(task.getStatus()) || "running".equals(task.getStatus()))) {
                    task.setStatus("cancelled");
                    evaluationTaskService.updateById(task);
                    log.info("取消评估任务: id={}", id);
                }
            } else if ("model_download".equals(type)) {
                ModelDownloadJob job = modelDownloadJobService.getById(id);
                if (job != null && ("pending".equals(job.getStatus()) || "running".equals(job.getStatus()))) {
                    job.setStatus("cancelled");
                    modelDownloadJobService.updateById(job);
                    log.info("取消模型下载任务: id={}", id);
                }
            }
            return Result.success();
        } catch (Exception e) {
            log.error("取消任务失败: type={}, id={}", type, id, e);
            throw new BusinessException(ResultCode.SYSTEM_ERROR, "task.cancelFailed");
        }
    }

    /**
     * 删除任务
     */
    @DeleteMapping("/{type}/{id}")
    @OperationLog("删除任务")
    public Result<Void> deleteTask(@PathVariable String type, @PathVariable Long id) {
        try {
            if ("document_job".equals(type)) {
                documentJobService.deleteById(id);
                log.info("删除文档处理任务: id={}", id);
            } else if ("finetune".equals(type)) {
                ftTaskService.removeById(id);
                log.info("删除微调任务: id={}", id);
            } else if ("evaluation".equals(type)) {
                evaluationTaskService.removeById(id);
                log.info("删除评估任务: id={}", id);
            } else if ("model_download".equals(type)) {
                modelDownloadJobService.deleteById(id);
                log.info("删除模型下载任务: id={}", id);
            }
            return Result.success();
        } catch (Exception e) {
            log.error("删除任务失败: type={}, id={}", type, id, e);
            throw new BusinessException(ResultCode.SYSTEM_ERROR, "task.deleteFailed");
        }
    }

    // ============ 辅助方法 ============

    private TaskVO toDocumentJobVO(KbDocumentJob job) {
        String status = mapDocumentJobStatus(job.getStatus());
        // 查询文档名称
        String documentName = null;
        if (job.getDocumentId() != null) {
            KbDocument doc = documentService.getById(job.getDocumentId());
            if (doc != null) {
                documentName = doc.getName();
            }
        }
        return new TaskVO(
                job.getId().toString(),
                "document_job",
                "文档处理任务",
                documentName != null ? documentName : "文档 #" + job.getDocumentId(),
                status,
                job.getProgress() != null ? job.getProgress() : 0,
                job.getCurrentStep() != null ? job.getCurrentStep() : "",
                job.getErrorMessage(),
                job.getCreatedAt() != null ? job.getCreatedAt().toString() : "",
                job.getUpdatedAt() != null ? job.getUpdatedAt().toString() : "",
                documentName
        );
    }

    private TaskVO toFinetuneTaskVO(FtTask task) {
        String status = mapFinetuneStatusToVO(task.getStatus());
        return new TaskVO(
                task.getId().toString(),
                "finetune",
                "微调训练任务",
                task.getName() != null ? task.getName() : "微调任务 #" + task.getId(),
                status,
                task.getProgress() != null ? task.getProgress() : 0,
                "",
                task.getErrorMsg(),
                task.getCreatedAt() != null ? task.getCreatedAt().toString() : "",
                task.getFinishedAt() != null ? task.getFinishedAt().toString() : "",
                null
        );
    }

    private TaskVO toEvaluationTaskVO(KbEvaluationTask task) {
        return new TaskVO(
                task.getId().toString(),
                "evaluation",
                "知识库评估任务",
                task.getName() != null ? task.getName() : "评估任务 #" + task.getId(),
                task.getStatus() != null ? task.getStatus() : "pending",
                task.getProgress() != null ? task.getProgress() : 0,
                "",
                null,
                task.getCreatedAt() != null ? task.getCreatedAt().toString() : "",
                task.getCompletedAt() != null ? task.getCompletedAt().toString() : "",
                null
        );
    }

    private TaskVO toModelDownloadJobVO(ModelDownloadJob job) {
        String status = job.getStatus() != null ? job.getStatus() : "pending";
        if ("running".equals(status)) status = "running";
        return new TaskVO(
                job.getId().toString(),
                "model_download",
                "模型下载任务",
                job.getModelName() != null ? job.getModelName() : "模型 #" + job.getModelId(),
                status,
                job.getProgress() != null ? job.getProgress() : 0,
                job.getCurrentStep() != null ? job.getCurrentStep() : "",
                job.getErrorMessage(),
                job.getCreatedAt() != null ? job.getCreatedAt().toString() : "",
                job.getUpdatedAt() != null ? job.getUpdatedAt().toString() : "",
                null
        );
    }

    private String mapDocumentJobStatus(String status) {
        if ("processing".equals(status)) return "running";
        return status != null ? status : "pending";
    }

    private Integer mapFinetuneStatus(String status) {
        switch (status) {
            case "pending": return 0;
            case "running": return 1;
            case "completed": return 2;
            case "failed": return 3;
            case "stopped": return 4;
            default: return null;
        }
    }

    private String mapFinetuneStatusToVO(Integer status) {
        if (status == null) return "pending";
        switch (status) {
            case 0: return "pending";
            case 1: return "running";
            case 2: return "completed";
            case 3: return "failed";
            case 4: return "stopped";
            default: return "pending";
        }
    }

    // ============ VO 定义 ============

    public record TaskVO(
            String id,
            String type,
            String typeName,
            String name,
            String status,
            int progress,
            String currentStep,
            String errorMessage,
            String createdAt,
            String completedAt,
            String documentName
    ) {}

    public record TaskListVO(List<TaskVO> records, int total) {}

    public record TaskStatsVO(
            int pending,
            int running,
            int completed,
            int failed
    ) {}
}