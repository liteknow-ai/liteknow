package com.ailite.service.worker;

import com.ailite.model.entity.KbDocumentJob;
import com.ailite.service.DocumentJobService;
import com.ailite.service.pipeline.DocumentProcessingPipeline;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.stereotype.Component;

import jakarta.annotation.PostConstruct;
import java.util.List;
import java.util.concurrent.CompletableFuture;

@Slf4j
@Component
public class DocumentProcessingWorker {

    private final DocumentJobService jobService;
    private final DocumentProcessingPipeline pipeline;
    private final ThreadPoolTaskExecutor executor;

    @Autowired
    public DocumentProcessingWorker(
            DocumentJobService jobService,
            DocumentProcessingPipeline pipeline,
            @Qualifier("documentProcessingExecutor") ThreadPoolTaskExecutor executor) {
        this.jobService = jobService;
        this.pipeline = pipeline;
        this.executor = executor;
    }

    @Value("${ailite.job.batch-size:3}")
    private int batchSize;

    @Value("${ailite.job.timeout-minutes:30}")
    private int timeoutMinutes;

    /**
     * 应用启动时立即恢复卡在 processing 状态的 job
     *
     * 服务器重启后，之前正在运行的 job 会永远卡在 processing 状态
     * 直到 recoverTimedOutJobs() 的超时窗口（默认30分钟）到期。
     * 此方法启动后立即将所有 processing job 重置为 pending。
     */
    @PostConstruct
    public void recoverStuckJobsOnStartup() {
        try {
            List<KbDocumentJob> stuckJobs = jobService.findTimedOutProcessingJobs(0);
            if (!stuckJobs.isEmpty()) {
                log.warn("启动恢复: 发现 {} 个卡在 processing 状态的 job，重置为 pending", stuckJobs.size());
                for (KbDocumentJob job : stuckJobs) {
                    jobService.updateStatus(job.getId(), "pending", 0, "服务重启恢复");
                }
            }
        } catch (Exception e) {
            log.error("启动恢复 processing job 失败", e);
        }
    }

    @Scheduled(fixedDelayString = "${ailite.job.poll-interval-ms:5000}")
    public void processPendingJobs() {
        // Step 1: 恢复超时的 processing 状态 job（防止服务器异常退出后 job 卡住）
        recoverTimedOutJobs();

        // Step 2: 扫描待处理的 pending job（仅调度器线程执行，不阻塞）
        List<KbDocumentJob> pendingJobs = jobService.pollPendingJobs(batchSize);

        if (pendingJobs.isEmpty()) {
            return;
        }

        log.info("Worker picked up {} pending job(s)", pendingJobs.size());
        for (KbDocumentJob job : pendingJobs) {
            // 提交到线程池异步执行，调度器线程立即返回
            // 注意：claimJob 在 async 内部执行，防止线程池拒绝时 job 被标记为 processing 但未实际处理
            submitJobAsync(job);
        }
    }

    /**
     * 异步执行单个文档处理任务
     *
     * pipeline.process(job) 可能耗时数十分钟（等待AI服务异步回调），
     * 必须放在独立线程中执行，不能阻塞调度器线程。
     */
    private void submitJobAsync(KbDocumentJob job) {
        Long jobId = job.getId();
        Long documentId = job.getDocumentId();

        CompletableFuture.runAsync(() -> {
            // 1. 原子性抢占 job（在线程池内执行，避免线程池拒绝时 job 状态被错误标记）
            boolean claimed = claimJobWithRetry(jobId);
            if (!claimed) {
                return; // 其他 worker 已抢占
            }

            log.info("Job starting: jobId={}, documentId={}", jobId, documentId);
            try {
                pipeline.process(job);

                jobService.updateStatus(jobId, "completed", 100, null);
                log.info("Job completed: jobId={}, documentId={}", jobId, documentId);
            } catch (Exception e) {
                // 检查任务是否已被取消（用户主动取消时不重试）
                boolean isCancelled = !jobService.isJobProcessing(jobId);
                if (isCancelled) {
                    log.warn("Job was cancelled, keeping cancelled status: jobId={}", jobId);
                    // 状态已在 TaskController 中被设置为 cancelled，无需重复设置
                    return;
                }

                log.error("Job failed: jobId={}, documentId={}, error={}",
                        jobId, documentId, e.getMessage(), e);

                try {
                    boolean canRetry = jobService.retryIfPossible(jobId);
                    if (canRetry) {
                        jobService.updateStatus(jobId, "pending", 0, e.getMessage());
                    } else {
                        jobService.updateStatus(jobId, "failed", 0, e.getMessage());
                    }
                } catch (Exception dbEx) {
                    log.error("Failed to update job status after failure: jobId={}", jobId, dbEx);
                }
            }
        }, executor).exceptionally(throwable -> {
            // CompletableFuture.runAsync 的异常兜底（理论上被内部 catch 覆盖）
            log.error("Unhandled exception in job processing: jobId={}", jobId, throwable);
            try {
                jobService.updateStatus(jobId, "failed", 0, "未捕获异常: " + throwable.getMessage());
            } catch (Exception e) {
                log.error("Failed to update job status: jobId={}", jobId, e);
            }
            return null;
        });
    }

    /**
     * 原子性抢占 job，失败时重试一次（应对短暂并发冲突）
     */
    private boolean claimJobWithRetry(Long jobId) {
        try {
            if (jobService.claimJob(jobId)) {
                return true;
            }
            // 第一次失败：短暂等待后重试（应对临近并发提交的竞争）
            Thread.sleep(100);
            return jobService.claimJob(jobId);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    /**
     * 恢复超时的 processing 状态 job
     *
     * 当服务器异常退出时，job 可能卡在 processing 状态。
     * 此方法将这些 job 恢复为 pending 状态，允许重新处理。
     */
    private void recoverTimedOutJobs() {
        List<KbDocumentJob> timedOutJobs = jobService.findTimedOutProcessingJobs(timeoutMinutes);
        if (!timedOutJobs.isEmpty()) {
            log.warn("发现 {} 个超时的 processing job，恢复为 pending 状态", timedOutJobs.size());
            for (KbDocumentJob job : timedOutJobs) {
                try {
                    boolean canRetry = jobService.retryIfPossible(job.getId());
                    if (canRetry) {
                        jobService.updateStatus(job.getId(), "pending", 0, "Job 超时恢复");
                    } else {
                        jobService.updateStatus(job.getId(), "failed", 0, "Job 超时，重试次数已达上限");
                    }
                } catch (Exception e) {
                    log.warn("恢复超时 job 失败: jobId={}", job.getId(), e);
                }
            }
        }
    }
}
