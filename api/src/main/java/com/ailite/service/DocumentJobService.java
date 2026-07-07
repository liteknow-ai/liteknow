package com.ailite.service;

import com.ailite.model.entity.KbDocument;
import com.ailite.model.entity.KbDocumentJob;
import com.baomidou.mybatisplus.core.conditions.Wrapper;

import java.util.List;

public interface DocumentJobService {

    /**
     * Create a processing job for a document.
     */
    KbDocumentJob createJob(KbDocument document);

    /**
     * Get a batch of pending jobs ordered by created_at ASC.
     */
    List<KbDocumentJob> pollPendingJobs(int limit);

    /**
     * Atomically claim a job: update status from 'pending' to 'processing'.
     * Returns true if the claim succeeded.
     */
    boolean claimJob(Long jobId);

    /**
     * Update job status and progress.
     */
    void updateStatus(Long jobId, String status, int progress, String errorMessage);

    /**
     * Update job progress with current step detail.
     */
    void updateProgress(Long jobId, int progress, String currentStep);

    /**
     * Increment retry count. If under maxRetries, reset status to 'pending'.
     * Returns true if the job can be retried.
     */
    boolean retryIfPossible(Long jobId);

    /**
     * Find jobs that have been in 'processing' status for too long.
     * Used to recover jobs that may have been abandoned due to server crash.
     *
     * @param timeoutMinutes Number of minutes before a job is considered timed out
     * @return List of timed out jobs
     */
    List<KbDocumentJob> findTimedOutProcessingJobs(int timeoutMinutes);

    /**
     * Check if a job is still in 'processing' status.
     * Used by the pipeline to detect cancellation during processing.
     *
     * @param jobId Job ID to check
     * @return true if the job status is still 'processing'
     */
    boolean isJobProcessing(Long jobId);

    /**
     * Manually retry a failed job.
     * Resets status to 'pending' and clears retry count.
     *
     * @param jobId Job ID to retry
     * @return true if the job was successfully reset
     */
    boolean manualRetry(Long jobId);

    // ========== Basic CRUD (for admin/task views) ==========

    List<KbDocumentJob> list(Wrapper<KbDocumentJob> wrapper);

    long count(Wrapper<KbDocumentJob> wrapper);

    KbDocumentJob getById(Long id);

    void updateById(KbDocumentJob job);

    void deleteById(Long id);
}
