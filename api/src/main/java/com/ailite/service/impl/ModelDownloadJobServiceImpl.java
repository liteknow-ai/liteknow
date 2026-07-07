package com.ailite.service.impl;

import com.ailite.mapper.ModelDownloadJobMapper;
import com.ailite.model.entity.ModelDownloadJob;
import com.ailite.service.ModelDownloadJobService;
import com.baomidou.mybatisplus.core.conditions.Wrapper;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
public class ModelDownloadJobServiceImpl implements ModelDownloadJobService {

    private final ModelDownloadJobMapper jobMapper;

    @Value("${ailite.job.max-retries:3}")
    private int maxRetries;

    @Override
    public ModelDownloadJob getJobById(Long jobId) {
        return jobMapper.selectById(jobId);
    }

    @Override
    public ModelDownloadJob createJob(String modelId, String modelName, String engine, String pullName) {
        ModelDownloadJob job = new ModelDownloadJob();
        job.setModelId(modelId);
        job.setModelName(modelName);
        job.setEngine(engine);
        job.setPullName(pullName);
        job.setStatus("pending");
        job.setRetryCount(0);
        job.setMaxRetries(maxRetries);
        job.setProgress(0);
        jobMapper.insert(job);
        log.info("Created model download job: jobId={}, modelId={}", job.getId(), modelId);
        return job;
    }

    @Override
    public List<ModelDownloadJob> pollPendingJobs(int limit) {
        return jobMapper.selectList(
                new LambdaQueryWrapper<ModelDownloadJob>()
                        .eq(ModelDownloadJob::getStatus, "pending")
                        .orderByAsc(ModelDownloadJob::getCreatedAt)
                        .last("LIMIT " + limit)
        );
    }

    @Override
    public boolean claimJob(Long jobId) {
        LambdaUpdateWrapper<ModelDownloadJob> wrapper = new LambdaUpdateWrapper<>();
        wrapper.eq(ModelDownloadJob::getId, jobId)
                .eq(ModelDownloadJob::getStatus, "pending")
                .set(ModelDownloadJob::getStatus, "running");
        int rows = jobMapper.update(null, wrapper);
        return rows > 0;
    }

    @Override
    public void updateStatus(Long jobId, String status, int progress, String errorMessage) {
        LambdaUpdateWrapper<ModelDownloadJob> wrapper = new LambdaUpdateWrapper<>();
        wrapper.eq(ModelDownloadJob::getId, jobId)
                .set(ModelDownloadJob::getStatus, status)
                .set(ModelDownloadJob::getProgress, progress)
                .set(ModelDownloadJob::getUpdatedAt, LocalDateTime.now());
        if (errorMessage != null) {
            wrapper.set(ModelDownloadJob::getErrorMessage, errorMessage);
        }
        jobMapper.update(null, wrapper);
        log.debug("Model download job {} status -> {}, progress={}", jobId, status, progress);
    }

    @Override
    public void updateProgress(Long jobId, int progress, String currentStep) {
        LambdaUpdateWrapper<ModelDownloadJob> wrapper = new LambdaUpdateWrapper<>();
        wrapper.eq(ModelDownloadJob::getId, jobId)
                .set(ModelDownloadJob::getProgress, progress)
                .set(ModelDownloadJob::getCurrentStep, currentStep)
                .set(ModelDownloadJob::getUpdatedAt, LocalDateTime.now());
        jobMapper.update(null, wrapper);
        log.debug("Model download job {} progress={}, step={}", jobId, progress, currentStep);
    }

    @Override
    public boolean retryIfPossible(Long jobId) {
        ModelDownloadJob job = jobMapper.selectById(jobId);
        if (job == null) return false;

        if (job.getRetryCount() < job.getMaxRetries()) {
            LambdaUpdateWrapper<ModelDownloadJob> wrapper = new LambdaUpdateWrapper<>();
            wrapper.eq(ModelDownloadJob::getId, jobId)
                    .set(ModelDownloadJob::getStatus, "pending")
                    .set(ModelDownloadJob::getRetryCount, job.getRetryCount() + 1)
                    .set(ModelDownloadJob::getProgress, 0)
                    .set(ModelDownloadJob::getErrorMessage, null)
                    .set(ModelDownloadJob::getUpdatedAt, LocalDateTime.now());
            jobMapper.update(null, wrapper);
            log.info("Model download job {} retry {}/{}", jobId, job.getRetryCount() + 1, job.getMaxRetries());
            return true;
        }
        return false;
    }

    @Override
    public boolean manualRetry(Long jobId) {
        ModelDownloadJob job = jobMapper.selectById(jobId);
        if (job == null) {
            log.warn("Model download job not found: {}", jobId);
            return false;
        }

        if (!"failed".equals(job.getStatus())) {
            log.warn("Model download job {} status is not failed, cannot retry: {}", jobId, job.getStatus());
            return false;
        }

        LambdaUpdateWrapper<ModelDownloadJob> wrapper = new LambdaUpdateWrapper<>();
        wrapper.eq(ModelDownloadJob::getId, jobId)
                .set(ModelDownloadJob::getStatus, "pending")
                .set(ModelDownloadJob::getRetryCount, 0)
                .set(ModelDownloadJob::getProgress, 0)
                .set(ModelDownloadJob::getErrorMessage, null)
                .set(ModelDownloadJob::getUpdatedAt, LocalDateTime.now());
        int rows = jobMapper.update(null, wrapper);
        if (rows > 0) {
            log.info("Model download job {} manually retried, status reset to pending", jobId);
            return true;
        }
        return false;
    }

    @Override
    public List<ModelDownloadJob> findTimedOutProcessingJobs(int timeoutMinutes) {
        LocalDateTime timeoutThreshold = LocalDateTime.now().minusMinutes(timeoutMinutes);
        return jobMapper.selectList(
                new LambdaQueryWrapper<ModelDownloadJob>()
                        .eq(ModelDownloadJob::getStatus, "running")
                        .lt(ModelDownloadJob::getUpdatedAt, timeoutThreshold)
                        .orderByAsc(ModelDownloadJob::getUpdatedAt)
        );
    }

    @Override
    public boolean isJobProcessing(Long jobId) {
        ModelDownloadJob job = jobMapper.selectById(jobId);
        return job != null && "running".equals(job.getStatus());
    }

    @Override
    public List<ModelDownloadJob> list(Wrapper<ModelDownloadJob> wrapper) {
        return jobMapper.selectList(wrapper);
    }

    @Override
    public long count(Wrapper<ModelDownloadJob> wrapper) {
        return jobMapper.selectCount(wrapper);
    }

    @Override
    public ModelDownloadJob getById(Long id) {
        return jobMapper.selectById(id);
    }

    @Override
    public void updateById(ModelDownloadJob job) {
        jobMapper.updateById(job);
    }

    @Override
    public void deleteById(Long id) {
        jobMapper.deleteById(id);
    }
}
