package com.ailite.service.impl;

import com.ailite.mapper.KbDocumentJobMapper;
import com.ailite.model.entity.KbDocument;
import com.ailite.model.entity.KbDocumentJob;
import com.ailite.service.DocumentJobService;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import com.baomidou.mybatisplus.core.conditions.Wrapper;
import java.time.LocalDateTime;
import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
public class DocumentJobServiceImpl implements DocumentJobService {

    private final KbDocumentJobMapper jobMapper;

    @Value("${ailite.job.max-retries:3}")
    private int maxRetries;

    @Override
    public KbDocumentJob createJob(KbDocument document) {
        KbDocumentJob job = new KbDocumentJob();
        job.setDocumentId(document.getId());
        job.setKnowledgeBaseId(document.getSpaceId() != null ? document.getSpaceId() : document.getKnowledgeBaseId());
        job.setFileKey(document.getFilePath());
        job.setStatus("pending");
        job.setRetryCount(0);
        job.setMaxRetries(maxRetries);
        job.setProgress(0);
        jobMapper.insert(job);
        log.info("Created document processing job: jobId={}, documentId={}", job.getId(), document.getId());
        return job;
    }

    @Override
    public List<KbDocumentJob> pollPendingJobs(int limit) {
        return jobMapper.selectList(
                new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<KbDocumentJob>()
                        .eq(KbDocumentJob::getStatus, "pending")
                        .orderByAsc(KbDocumentJob::getCreatedAt)
                        .last("LIMIT " + limit)
        );
    }

    @Override
    public boolean claimJob(Long jobId) {
        LambdaUpdateWrapper<KbDocumentJob> wrapper = new LambdaUpdateWrapper<>();
        wrapper.eq(KbDocumentJob::getId, jobId)
                .eq(KbDocumentJob::getStatus, "pending")
                .set(KbDocumentJob::getStatus, "processing");
        int rows = jobMapper.update(null, wrapper);
        return rows > 0;
    }

    @Override
    public void updateStatus(Long jobId, String status, int progress, String errorMessage) {
        LambdaUpdateWrapper<KbDocumentJob> wrapper = new LambdaUpdateWrapper<>();
        wrapper.eq(KbDocumentJob::getId, jobId)
                .set(KbDocumentJob::getStatus, status)
                .set(KbDocumentJob::getProgress, progress)
                .set(KbDocumentJob::getUpdatedAt, LocalDateTime.now());
        if (errorMessage != null) {
            wrapper.set(KbDocumentJob::getErrorMessage, errorMessage);
        }
        jobMapper.update(null, wrapper);
        log.debug("Job {} status -> {}, progress={}", jobId, status, progress);
    }

    @Override
    public void updateProgress(Long jobId, int progress, String currentStep) {
        LambdaUpdateWrapper<KbDocumentJob> wrapper = new LambdaUpdateWrapper<>();
        wrapper.eq(KbDocumentJob::getId, jobId)
                .set(KbDocumentJob::getProgress, progress)
                .set(KbDocumentJob::getCurrentStep, currentStep)
                .set(KbDocumentJob::getUpdatedAt, LocalDateTime.now());
        jobMapper.update(null, wrapper);
        log.debug("Job {} progress={}, step={}", jobId, progress, currentStep);
    }

    @Override
    public boolean retryIfPossible(Long jobId) {
        KbDocumentJob job = jobMapper.selectById(jobId);
        if (job == null) return false;

        if (job.getRetryCount() < job.getMaxRetries()) {
            LambdaUpdateWrapper<KbDocumentJob> wrapper = new LambdaUpdateWrapper<>();
            wrapper.eq(KbDocumentJob::getId, jobId)
                    .set(KbDocumentJob::getStatus, "pending")
                    .set(KbDocumentJob::getRetryCount, job.getRetryCount() + 1)
                    .set(KbDocumentJob::getProgress, 0)
                    .set(KbDocumentJob::getErrorMessage, null)
                    .set(KbDocumentJob::getUpdatedAt, LocalDateTime.now());
            jobMapper.update(null, wrapper);
            log.info("Job {} retry {}/{}", jobId, job.getRetryCount() + 1, job.getMaxRetries());
            return true;
        }
        return false;
    }

    @Override
    public List<KbDocumentJob> findTimedOutProcessingJobs(int timeoutMinutes) {
        LocalDateTime timeoutThreshold = LocalDateTime.now().minusMinutes(timeoutMinutes);
        return jobMapper.selectList(
                new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<KbDocumentJob>()
                        .eq(KbDocumentJob::getStatus, "processing")
                        .lt(KbDocumentJob::getUpdatedAt, timeoutThreshold)
                        .orderByAsc(KbDocumentJob::getUpdatedAt)
        );
    }

    @Override
    public boolean isJobProcessing(Long jobId) {
        KbDocumentJob job = jobMapper.selectById(jobId);
        return job != null && "processing".equals(job.getStatus());
    }

    @Override
    public List<KbDocumentJob> list(Wrapper<KbDocumentJob> wrapper) {
        return jobMapper.selectList(wrapper);
    }

    @Override
    public long count(Wrapper<KbDocumentJob> wrapper) {
        return jobMapper.selectCount(wrapper);
    }

    @Override
    public KbDocumentJob getById(Long id) {
        return jobMapper.selectById(id);
    }

    @Override
    public void updateById(KbDocumentJob job) {
        jobMapper.updateById(job);
    }

    @Override
    public void deleteById(Long id) {
        jobMapper.deleteById(id);
    }

    @Override
    public boolean manualRetry(Long jobId) {
        KbDocumentJob job = jobMapper.selectById(jobId);
        if (job == null) {
            log.warn("Job not found: {}", jobId);
            return false;
        }

        // 只允许重试 failed 状态的 job
        if (!"failed".equals(job.getStatus())) {
            log.warn("Job {} 状态不是 failed，无法手动重试: {}", jobId, job.getStatus());
            return false;
        }

        LambdaUpdateWrapper<KbDocumentJob> wrapper = new LambdaUpdateWrapper<>();
        wrapper.eq(KbDocumentJob::getId, jobId)
                .set(KbDocumentJob::getStatus, "pending")
                .set(KbDocumentJob::getRetryCount, 0)
                .set(KbDocumentJob::getProgress, 0)
                .set(KbDocumentJob::getErrorMessage, null)
                .set(KbDocumentJob::getUpdatedAt, LocalDateTime.now());
        int rows = jobMapper.update(null, wrapper);
        if (rows > 0) {
            log.info("Job {} 手动重试，状态恢复为 pending", jobId);
            return true;
        }
        return false;
    }
}
