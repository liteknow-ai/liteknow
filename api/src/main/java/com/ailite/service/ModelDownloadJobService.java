package com.ailite.service;

import com.ailite.model.entity.ModelDownloadJob;
import com.baomidou.mybatisplus.core.conditions.Wrapper;

import java.util.List;

public interface ModelDownloadJobService {

    /**
     * 根据 ID 获取任务
     */
    ModelDownloadJob getJobById(Long jobId);

    /**
     * 创建模型下载任务
     */
    ModelDownloadJob createJob(String modelId, String modelName, String engine, String pullName);

    /**
     * 获取一批待处理任务（按创建时间升序）
     */
    List<ModelDownloadJob> pollPendingJobs(int limit);

    /**
     * 原子性抢占任务（CAS: status=pending → running）
     */
    boolean claimJob(Long jobId);

    /**
     * 更新任务状态、进度和错误信息
     */
    void updateStatus(Long jobId, String status, int progress, String errorMessage);

    /**
     * 更新实时进度和步骤描述
     */
    void updateProgress(Long jobId, int progress, String currentStep);

    /**
     * 自动重试（retryCount < maxRetries 时重置为 pending）
     */
    boolean retryIfPossible(Long jobId);

    /**
     * 手动重试（仅 failed 状态可重试，重置 retryCount）
     */
    boolean manualRetry(Long jobId);

    /**
     * 查找超时的 running 状态任务
     */
    List<ModelDownloadJob> findTimedOutProcessingJobs(int timeoutMinutes);

    /**
     * 检查任务是否仍在 running 状态
     */
    boolean isJobProcessing(Long jobId);

    // ========== Basic CRUD ==========

    List<ModelDownloadJob> list(Wrapper<ModelDownloadJob> wrapper);

    long count(Wrapper<ModelDownloadJob> wrapper);

    ModelDownloadJob getById(Long id);

    void updateById(ModelDownloadJob job);

    void deleteById(Long id);
}
