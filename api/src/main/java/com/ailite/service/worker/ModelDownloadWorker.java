package com.ailite.service.worker;

import com.ailite.mapper.AiModelConfigMapper;
import com.ailite.model.entity.AiModelConfig;
import com.ailite.model.entity.ModelDownloadJob;
import com.ailite.service.ModelDownloadJobService;
import com.ailite.service.client.AiService;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;

import jakarta.annotation.PostConstruct;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicReference;

/**
 * 模型下载 Worker - 直连 Ollama API / HuggingFace，无需 AI Service 中转
 *
 * 流程:
 * 1. @Scheduled 每 5s 轮询 pending 任务
 * 2. CAS claimJob 原子抢占
 * 3. 后台线程直接调用:
 *    - Ollama: POST /api/pull (流式), 解析 ndjson 进度, 直接更新 DB
 *    - HuggingFace: ProcessBuilder 执行 huggingface-cli download
 * 4. 下载完成 → 自动创建 ai_model_config → reload 引擎
 */
@Slf4j
@Component
public class ModelDownloadWorker {

    private final ModelDownloadJobService jobService;
    private final AiService aiServiceClient;
    private final AiModelConfigMapper aiModelConfigMapper;
    private final ThreadPoolTaskExecutor executor;
    private final ObjectMapper objectMapper;
    private final RestTemplate streamingRestTemplate;

    @Value("${ailite.ollama.host:http://localhost:11434}")
    private String ollamaHost;

    @Value("${ailite.ollama.mirror:}")
    private String ollamaMirror;

    /** 运行时动态覆盖的镜像地址（优先级高于 @Value，重启后失效） */
    private final AtomicReference<String> dynamicMirror = new AtomicReference<>(null);

    /** 进度更新节流间隔（毫秒） */
    private static final long PROGRESS_UPDATE_INTERVAL_MS = 3000;

    @Value("${ailite.job.batch-size:3}")
    private int batchSize;

    @Value("${ailite.job.timeout-minutes:30}")
    private int timeoutMinutes;

    @Autowired
    public ModelDownloadWorker(
            ModelDownloadJobService jobService,
            AiService aiServiceClient,
            AiModelConfigMapper aiModelConfigMapper,
            @Qualifier("documentProcessingExecutor") ThreadPoolTaskExecutor executor) {
        this.jobService = jobService;
        this.aiServiceClient = aiServiceClient;
        this.aiModelConfigMapper = aiModelConfigMapper;
        this.executor = executor;
        this.objectMapper = new ObjectMapper();

        // 专用于 Ollama 流式下载的 RestTemplate（不设读取超时）
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(10000);
        factory.setReadTimeout(0);
        this.streamingRestTemplate = new RestTemplate(factory);
    }

    @EventListener(ApplicationReadyEvent.class)
    public void recoverStuckJobsOnStartup() {
        try {
            List<ModelDownloadJob> stuckJobs = jobService.findTimedOutProcessingJobs(0);
            if (!stuckJobs.isEmpty()) {
                log.warn("启动恢复: 发现 {} 个卡在 running 状态的模型下载任务，重置为 pending", stuckJobs.size());
                for (ModelDownloadJob job : stuckJobs) {
                    jobService.updateStatus(job.getId(), "pending", 0, "服务重启恢复");
                }
            }
        } catch (Exception e) {
            log.warn("启动恢复模型下载任务失败（DB 表可能未就绪）: {}", e.getMessage());
        }
    }

    @Scheduled(fixedDelayString = "${ailite.job.poll-interval-ms:5000}")
    public void processPendingJobs() {
        recoverTimedOutJobs();

        List<ModelDownloadJob> pendingJobs = jobService.pollPendingJobs(batchSize);
        if (pendingJobs.isEmpty()) {
            return;
        }

        log.info("模型下载 Worker 获取到 {} 个待处理任务", pendingJobs.size());
        for (ModelDownloadJob job : pendingJobs) {
            submitJobAsync(job);
        }
    }

    private void submitJobAsync(ModelDownloadJob job) {
        CompletableFuture.runAsync(() -> {
            boolean claimed = claimJobWithRetry(job.getId());
            if (!claimed) return;
            processJob(job);
        }, executor).exceptionally(throwable -> {
            log.error("模型下载任务未捕获异常: jobId={}", job.getId(), throwable);
            try {
                jobService.updateStatus(job.getId(), "failed", 0, "未捕获异常: " + throwable.getMessage());
            } catch (Exception e) {
                log.error("更新模型下载任务状态失败: jobId={}", job.getId(), e);
            }
            return null;
        });
    }

    private void processJob(ModelDownloadJob job) {
        Long jobId = job.getId();
        log.info("模型下载任务开始: jobId={}, modelId={}, engine={}", jobId, job.getModelId(), job.getEngine());

        try {
            jobService.updateProgress(jobId, 1, "正在初始化下载...");

            if ("ollama".equals(job.getEngine())) {
                doOllamaPull(job);
            } else {
                doHuggingFaceDownload(job);
            }

            // 下载成功
            jobService.updateStatus(jobId, "completed", 100, null);
            log.info("模型下载完成: jobId={}, modelId={}", jobId, job.getModelId());
            afterDownloadComplete(job);

        } catch (Exception e) {
            boolean isCancelled = !jobService.isJobProcessing(jobId);
            if (isCancelled) return;

            String errorMsg = e.getMessage();
            String userFriendly = classifyError(errorMsg, job.getEngine());
            log.error("模型下载失败: jobId={}, error={}, userMessage={}", jobId, errorMsg, userFriendly);
            try {
                boolean canRetry = jobService.retryIfPossible(jobId);
                if (canRetry) {
                    jobService.updateStatus(jobId, "pending", 0, errorMsg);
                } else {
                    jobService.updateStatus(jobId, "failed", 0, errorMsg);
                }
            } catch (Exception dbEx) {
                log.error("更新模型下载任务状态失败: jobId={}", jobId, dbEx);
            }
        }
    }

    // ========== Ollama 下载 ==========

    /**
     * 获取 Ollama 下载地址（优先级: 动态覆盖 > 镜像配置 > ollamaHost）
     */
    private String getOllamaDownloadHost() {
        String dynamic = dynamicMirror.get();
        if (dynamic != null && !dynamic.isBlank()) {
            log.info("使用 Ollama 下载镜像(动态): {} (原始地址: {})", dynamic, ollamaHost);
            return dynamic;
        }
        if (ollamaMirror != null && !ollamaMirror.isBlank()) {
            log.info("使用 Ollama 下载镜像(配置): {} (原始地址: {})", ollamaMirror, ollamaHost);
            return ollamaMirror;
        }
        return ollamaHost;
    }

    /**
     * 运行时动态设置/清除镜像地址（不持久化，重启后失效）
     * @param mirror 镜像 URL，传 null 或空串清除动态覆盖
     */
    public void setDynamicMirror(String mirror) {
        if (mirror == null || mirror.isBlank()) {
            dynamicMirror.set(null);
            log.info("已清除 Ollama 动态镜像，回退到配置值: {}", ollamaMirror);
        } else {
            dynamicMirror.set(mirror);
            log.info("已设置 Ollama 动态镜像: {}", mirror);
        }
    }

    /** 获取当前生效的镜像地址（包括动态覆盖和配置值） */
    public String getEffectiveMirror() {
        String dynamic = dynamicMirror.get();
        if (dynamic != null && !dynamic.isBlank()) return dynamic;
        if (ollamaMirror != null && !ollamaMirror.isBlank()) return ollamaMirror;
        return "";
    }

    /** 获取原始 Ollama 地址 */
    public String getOllamaHost() {
        return ollamaHost;
    }

    private void doOllamaPull(ModelDownloadJob job) throws Exception {
        String modelName = job.getPullName();
        Long jobId = job.getId();

        jobService.updateProgress(jobId, 2, "正在连接 Ollama 服务...");

        Map<String, Object> body = new HashMap<>();
        body.put("name", modelName);
        body.put("stream", Boolean.TRUE);

        String downloadHost = getOllamaDownloadHost();
        streamingRestTemplate.execute(
                downloadHost + "/api/pull",
                HttpMethod.POST,
                request -> {
                    request.getHeaders().setContentType(MediaType.APPLICATION_JSON);
                    objectMapper.writeValue(request.getBody(), body);
                },
                response -> {
                    try (BufferedReader reader = new BufferedReader(
                            new InputStreamReader(response.getBody(), StandardCharsets.UTF_8))) {
                        String line;
                        long lastDbOp = 0;
                        while ((line = reader.readLine()) != null) {
                            if (line.trim().isEmpty()) continue;

                            @SuppressWarnings("unchecked")
                            Map<String, Object> status = objectMapper.readValue(line, Map.class);
                            String step = (String) status.getOrDefault("status", "");
                            boolean isSuccess = "success".equals(step) || step.contains("success");

                            // 节流：每3秒执行一次DB操作，避免高频刷库
                            long now = System.currentTimeMillis();
                            if (isSuccess || (now - lastDbOp) >= PROGRESS_UPDATE_INTERVAL_MS) {
                                lastDbOp = now;
                                handleOllamaProgress(jobId, status);
                                // 检查是否被取消（SELECT）
                                if (!jobService.isJobProcessing(jobId)) return null;
                            }
                        }
                    }
                    return null;
                }
        );
    }

    @SuppressWarnings("unchecked")
    private void handleOllamaProgress(Long jobId, Map<String, Object> status) {
        String step = (String) status.getOrDefault("status", "");

        // 计算进度
        int progress = 2;
        if (status.containsKey("total") && status.containsKey("completed")) {
            long total = ((Number) status.get("total")).longValue();
            long completed = ((Number) status.get("completed")).longValue();
            if (total > 0) {
                progress = 2 + (int) (completed * 93 / total);
                progress = Math.min(progress, 95);
            }
        }

        if ("success".equals(step) || step.contains("success")) {
            jobService.updateProgress(jobId, 100, "下载完成");
        } else {
            jobService.updateProgress(jobId, progress, step);
        }
    }

    // ========== HuggingFace 下载 ==========

    private void doHuggingFaceDownload(ModelDownloadJob job) throws Exception {
        String repoId = job.getPullName();
        Long jobId = job.getId();

        jobService.updateProgress(jobId, 2, "正在启动 HuggingFace 下载...");

        ProcessBuilder pb = new ProcessBuilder(
                "huggingface-cli", "download",
                "--resume-download", repoId
        );
        pb.redirectErrorStream(true);
        pb.environment().put("HF_HUB_ENABLE_HF_TRANSFER", "1");

        Process process = pb.start();
        int exitCode;

        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            long lastDbOp = 0;
            while ((line = reader.readLine()) != null) {
                // 解析进度，例如: "Downloading:  45%|████▌    | 45/100 [00:10<00:12, 4.5it/s]"
                int progress = parseHfProgress(line);
                if (progress > 0) {
                    // 节流：每3秒执行一次DB操作
                    long now = System.currentTimeMillis();
                    if ((now - lastDbOp) >= PROGRESS_UPDATE_INTERVAL_MS) {
                        lastDbOp = now;
                        jobService.updateProgress(jobId, Math.min(progress, 95), line);
                        // 检查是否被取消
                        if (!jobService.isJobProcessing(jobId)) {
                            process.destroy();
                            return;
                        }
                    }
                }
            }
        }

        exitCode = process.waitFor();
        if (exitCode != 0) {
            throw new RuntimeException("HuggingFace 下载失败, exitCode=" + exitCode);
        }
    }

    private int parseHfProgress(String line) {
        // 匹配 "XX%|" 格式
        int pctIdx = line.indexOf('%');
        if (pctIdx > 0 && pctIdx <= 3) {
            try {
                return Integer.parseInt(line.substring(0, pctIdx).trim());
            } catch (NumberFormatException ignored) {
            }
        }
        return -1;
    }

    // ========== 下载完成处理 ==========

    private void afterDownloadComplete(ModelDownloadJob job) {
        try {
            // 检查是否已存在相同的本地模型配置，避免重复创建
            Long existingCount = aiModelConfigMapper.selectCount(
                    new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<AiModelConfig>()
                            .eq(AiModelConfig::getType, "local")
                            .eq(AiModelConfig::getModelName, job.getPullName())
                            .eq(AiModelConfig::getProvider, "ollama")
            );
            if (existingCount > 0) {
                log.info("模型配置已存在，跳过自动创建: modelName={}", job.getPullName());
                return;
            }

            // 自动创建 ai_model_config 记录
            AiModelConfig config = new AiModelConfig();
            config.setName(job.getModelName());
            config.setType("local");
            config.setProvider("ollama");
            config.setApiEndpoint(ollamaHost);
            config.setModelName(job.getPullName());
            config.setEnabled(Boolean.TRUE);
            config.setIsDefault(Boolean.FALSE);
            config.setGpuEnabled(Boolean.TRUE);
            config.setMaxTokens(4096);
            config.setTemperature(0.7);
            config.setSortOrder(0);
            config.setCreatorId(job.getCreatedBy());
            aiModelConfigMapper.insert(config);
            log.info("模型下载完成，已自动创建模型配置: configId={}, modelName={}", config.getId(), job.getModelName());

            // 通知 AI Service 重新加载引擎
            aiServiceClient.reloadModelEngine();
        } catch (Exception e) {
            log.warn("模型下载后自动配置失败(可手动配置): jobId={}, error={}", job.getId(), e.getMessage());
        }
    }

    // ========== 辅助方法 ==========

    private boolean claimJobWithRetry(Long jobId) {
        try {
            if (jobService.claimJob(jobId)) return true;
            Thread.sleep(100);
            return jobService.claimJob(jobId);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private void recoverTimedOutJobs() {
        List<ModelDownloadJob> timedOutJobs = jobService.findTimedOutProcessingJobs(timeoutMinutes);
        if (!timedOutJobs.isEmpty()) {
            log.warn("发现 {} 个超时的模型下载任务，恢复为 pending", timedOutJobs.size());
            for (ModelDownloadJob job : timedOutJobs) {
                try {
                    boolean canRetry = jobService.retryIfPossible(job.getId());
                    if (canRetry) {
                        jobService.updateStatus(job.getId(), "pending", 0, "任务超时恢复");
                    } else {
                        jobService.updateStatus(job.getId(), "failed", 0, "任务超时，重试次数已达上限");
                    }
                } catch (Exception e) {
                    log.warn("恢复超时模型下载任务失败: jobId={}", job.getId(), e);
                }
            }
        }
    }

    /**
     * 根据原始异常信息推导用户友好的错误描述
     */
    static String classifyError(String errorMessage, String engine) {
        if (errorMessage == null || errorMessage.isEmpty()) return "未知错误";

        String msg = errorMessage.toLowerCase();

        if (msg.contains("connection refused") || msg.contains("connect refused")) {
            if ("ollama".equals(engine)) {
                return "Ollama 未安装或未启动。请先安装 Ollama（https://ollama.com/download）或启动 Ollama 服务";
            }
            return "推理引擎未安装或未启动，请检查引擎状态后重试";
        }
        if (msg.contains("timeout") || msg.contains("timed out")) {
            return "下载超时，请检查网络连接或稍后重试";
        }
        if (msg.contains("403") || msg.contains("forbidden")) {
            return "下载被拒绝（403），请检查网络是否正常";
        }
        if (msg.contains("disk") && (msg.contains("space") || msg.contains("full") || msg.contains("no space"))) {
            return "磁盘空间不足，请清理磁盘空间后重试";
        }
        if (msg.contains("huggingface") && msg.contains("exit")) {
            return "HuggingFace 下载进程异常退出，请检查网络连接后重试";
        }

        return "下载失败: " + errorMessage;
    }
}
