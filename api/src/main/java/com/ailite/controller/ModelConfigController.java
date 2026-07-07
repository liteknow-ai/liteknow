package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.exception.BusinessException;
import com.ailite.common.exception.ExternalServiceException;
import com.ailite.common.ResultCode;
import com.ailite.model.entity.AiModelConfig;
import com.ailite.model.entity.ModelProvider;
import com.ailite.model.entity.ModelDownloadRegistry;
import com.ailite.service.ModelConfigService;
import com.ailite.service.ModelDownloadJobService;
import com.ailite.service.ModelDownloadRegistryService;
import com.ailite.service.ModelProviderService;
import com.ailite.service.ModelRecommender;
import com.ailite.service.client.AiService;
import com.ailite.dto.EngineStatusResponse;
import com.ailite.dto.HardwareInfo;
import com.ailite.dto.InstallResult;
import com.ailite.dto.InstallStatus;
import com.ailite.dto.ModelTestResult;
import com.ailite.dto.EngineInfo;
import com.ailite.service.worker.ModelDownloadWorker;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.bind.annotation.*;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.*;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestTemplate;

import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Collectors;

/**
 * 模型配置管理 Controller
 *
 * 功能:
 * 1. API 模型管理: 配置外部 LLM API (OpenAI, Anthropic, DeepSeek 等)
 * 2. 本地模型管理: 配置本地部署的模型
 * 3. 模型下载: 支持一键下载流行模型 (Qwen, Llama 等)
 */
@Slf4j
@RestController
@RequestMapping("/model")
@RequiredArgsConstructor
@RequirePermission("sys:config")
public class ModelConfigController {

    private final ModelConfigService modelConfigService;
    private final ModelProviderService modelProviderService;
    private final AiService aiServiceClient;
    private final ModelDownloadJobService modelDownloadJobService;
    private final ModelDownloadRegistryService modelDownloadRegistryService;
    private final ModelRecommender modelRecommender;
    private final ModelDownloadWorker modelDownloadWorker;

    // ============ 模型配置 CRUD ============

    /**
     * 获取模型列表
     */
    @GetMapping("/list")
    public Result<ModelListVO> listModels(
            @RequestParam(required = false) String type,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {

        LambdaQueryWrapper<AiModelConfig> wrapper = new LambdaQueryWrapper<>();
        if (type != null && !type.isEmpty()) {
            wrapper.eq(AiModelConfig::getType, type);
        }
        wrapper.orderByAsc(AiModelConfig::getSortOrder);
        wrapper.orderByDesc(AiModelConfig::getCreatedAt);

        Page<AiModelConfig> pageParam = new Page<>(page, size);
        Page<AiModelConfig> result = modelConfigService.page(pageParam, wrapper);

        List<ModelVO> records = result.getRecords().stream()
                .map(this::toVO)
                .toList();

        return Result.success(new ModelListVO(records, result.getTotal()));
    }

    /**
     * 获取单个模型详情
     */
    @GetMapping("/{id}")
    public Result<ModelVO> getModel(@PathVariable Long id) {
        AiModelConfig config = modelConfigService.getById(id);
        if (config == null) {
            throw new BusinessException(ResultCode.MODEL_NOT_FOUND, "model.configNotFound");
        }
        return Result.success(toVO(config));
    }

    /**
     * 创建模型配置
     */
    @PostMapping
    @OperationLog("创建模型配置")
    public Result<ModelVO> createModel(@RequestBody ModelCreateDTO dto) {
        AiModelConfig config = new AiModelConfig();
        config.setName(dto.name());
        config.setType(dto.type());
        config.setProvider(dto.provider());
        config.setApiKey(dto.apiKey());
        config.setApiEndpoint(dto.apiEndpoint());
        config.setModelName(dto.modelName());
        config.setModelPath(dto.modelPath());
        config.setAdapterPath(dto.adapterPath());
        config.setGpuEnabled(dto.gpuEnabled() != null ? dto.gpuEnabled() : false);
        config.setMaxTokens(dto.maxTokens() != null ? dto.maxTokens() : 4096);
        config.setTemperature(dto.temperature() != null ? dto.temperature() : 0.7);
        config.setEnabled(false); // 新建模型默认禁用，需测试通过后启用
        config.setIsDefault(false);
        config.setSortOrder(dto.sortOrder() != null ? dto.sortOrder() : 0);
        config.setRemarks(dto.remarks());

        modelConfigService.save(config);
        log.info("创建模型配置: id={}, name={}, type={}, provider={}", config.getId(), config.getName(), config.getType(), config.getProvider());

        // 本地模型变更需要通知 ai-service 重新加载引擎
        if ("local".equals(config.getType())) {
            aiServiceClient.reloadModelEngine();
        }

        return Result.success(toVO(config));
    }

    /**
     * 更新模型配置
     */
    @PutMapping("/{id}")
    @OperationLog("更新模型配置")
    public Result<ModelVO> updateModel(@PathVariable Long id, @RequestBody ModelUpdateDTO dto) {
        AiModelConfig config = modelConfigService.getById(id);
        if (config == null) {
            throw new BusinessException(ResultCode.MODEL_NOT_FOUND, "model.configNotFound");
        }

        if (dto.name() != null) config.setName(dto.name());
        if (dto.apiKey() != null) config.setApiKey(dto.apiKey());
        if (dto.apiEndpoint() != null) config.setApiEndpoint(dto.apiEndpoint());
        if (dto.modelName() != null) config.setModelName(dto.modelName());
        if (dto.modelPath() != null) config.setModelPath(dto.modelPath());
        if (dto.adapterPath() != null) config.setAdapterPath(dto.adapterPath());
        if (dto.gpuEnabled() != null) config.setGpuEnabled(dto.gpuEnabled());
        if (dto.maxTokens() != null) config.setMaxTokens(dto.maxTokens());
        if (dto.temperature() != null) config.setTemperature(dto.temperature());
        if (dto.sortOrder() != null) config.setSortOrder(dto.sortOrder());
        if (dto.remarks() != null) config.setRemarks(dto.remarks());

        modelConfigService.updateById(config);
        log.info("更新模型配置: id={}", id);

        // 本地模型变更需要通知 ai-service 重新加载引擎
        if ("local".equals(config.getType())) {
            aiServiceClient.reloadModelEngine();
        }

        return Result.success(toVO(config));
    }

    /**
     * 删除模型配置
     */
    @DeleteMapping("/{id}")
    @OperationLog("删除模型配置")
    public Result<Void> deleteModel(@PathVariable Long id) {
        AiModelConfig config = modelConfigService.getById(id);
        if (config == null) {
            throw new BusinessException(ResultCode.MODEL_NOT_FOUND, "model.configNotFound");
        }

        // 不允许删除默认模型
        if (config.getIsDefault()) {
            throw new BusinessException(ResultCode.OPERATION_FORBIDDEN, "model.cannotDeleteDefault");
        }

        modelConfigService.removeById(id);
        log.info("删除模型配置: id={}", id);

        // 本地模型变更需要通知 ai-service 重新加载引擎
        if ("local".equals(config.getType())) {
            aiServiceClient.reloadModelEngine();
        }

        return Result.success();
    }

    // ============ 模型状态管理 ============

    /**
     * 测试模型连接
     */
    @PostMapping("/{id}/test")
    public Result<ModelTestResultVO> testModel(@PathVariable Long id) {
        AiModelConfig config = modelConfigService.getById(id);
        if (config == null) {
            throw new BusinessException(ResultCode.MODEL_NOT_FOUND, "model.configNotFound");
        }

        String endpoint = config.getApiEndpoint();
        if (endpoint == null || endpoint.isBlank()) {
            return Result.success(new ModelTestResultVO(false, "Endpoint 未配置", "连接异常"));
        }

        // 所有模型（API/本地）统一通过 HTTP 测试连接，本地模型走 Ollama/vLLM 也是 HTTP
        String testUrl = endpoint.endsWith("/") ? endpoint + "models" : endpoint + "/models";

        try {
            RestTemplate restTemplate = new RestTemplate();
            HttpHeaders headers = new HttpHeaders();
            if (config.getApiKey() != null && !config.getApiKey().isBlank()) {
                headers.setBearerAuth(config.getApiKey());
            }
            headers.setAccept(Collections.singletonList(MediaType.APPLICATION_JSON));

            ResponseEntity<String> response = restTemplate.exchange(
                    testUrl, HttpMethod.GET, new HttpEntity<>(headers), String.class);

            if (response.getStatusCode().is2xxSuccessful()) {
                log.info("模型连接测试成功: id={}, type={}, endpoint={}", id, config.getType(), endpoint);
                // 测试成功自动启用
                config.setEnabled(true);
                modelConfigService.updateById(config);
                return Result.success(new ModelTestResultVO(true, "连接正常", "连接正常"));
            } else {
                log.warn("模型连接测试失败: id={}, endpoint={}, status={}",
                        id, endpoint, response.getStatusCode());
                return Result.success(new ModelTestResultVO(false,
                        "服务返回状态码: " + response.getStatusCode(), "连接异常"));
            }
        } catch (ResourceAccessException e) {
            log.warn("模型连接测试失败（无法连接）: id={}, endpoint={}", id, endpoint);
            return Result.success(new ModelTestResultVO(false,
                    "无法连接到服务，请检查 Endpoint 是否正确", "连接异常"));
        } catch (Exception e) {
            log.warn("模型连接测试异常: id={}, endpoint={}, error={}", id, endpoint, e.getMessage());
            return Result.success(new ModelTestResultVO(false,
                    e.getMessage() != null ? e.getMessage() : "测试异常", "连接异常"));
        }
    }

    /**
     * 启用模型
     */
    @PostMapping("/{id}/enable")
    @OperationLog("启用模型")
    public Result<Void> enableModel(@PathVariable Long id) {
        AiModelConfig config = modelConfigService.getById(id);
        if (config == null) {
            throw new BusinessException(ResultCode.MODEL_NOT_FOUND, "model.configNotFound");
        }

        config.setEnabled(true);
        modelConfigService.updateById(config);
        log.info("启用模型: id={}", id);

        // 本地模型变更需要通知 ai-service 重新加载引擎
        if ("local".equals(config.getType())) {
            aiServiceClient.reloadModelEngine();
        }

        return Result.success();
    }

    /**
     * 禁用模型
     */
    @PostMapping("/{id}/disable")
    @OperationLog("禁用模型")
    public Result<Void> disableModel(@PathVariable Long id) {
        AiModelConfig config = modelConfigService.getById(id);
        if (config == null) {
            throw new BusinessException(ResultCode.MODEL_NOT_FOUND, "model.configNotFound");
        }

        // 不允许禁用默认模型
        if (config.getIsDefault()) {
            throw new BusinessException(ResultCode.OPERATION_FORBIDDEN, "默认模型不能被禁用，请先设置其他模型为默认");
        }

        config.setEnabled(false);
        modelConfigService.updateById(config);
        log.info("禁用模型: id={}", id);

        // 本地模型变更需要通知 ai-service 重新加载引擎
        if ("local".equals(config.getType())) {
            aiServiceClient.reloadModelEngine();
        }

        return Result.success();
    }

    /**
     * 设置为默认模型
     */
    @PostMapping("/{id}/default")
    @OperationLog("设置默认模型")
    public Result<Void> setDefaultModel(@PathVariable Long id) {
        AiModelConfig config = modelConfigService.getById(id);
        if (config == null) {
            throw new BusinessException(ResultCode.MODEL_NOT_FOUND, "model.configNotFound");
        }

        // 必须先启用才能设为默认
        if (!config.getEnabled()) {
            throw new BusinessException(ResultCode.STATUS_INVALID, "model.mustEnableFirst");
        }

        // 清除其他默认模型
        LambdaQueryWrapper<AiModelConfig> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(AiModelConfig::getIsDefault, true);
        List<AiModelConfig> defaultModels = modelConfigService.list(wrapper);
        for (AiModelConfig m : defaultModels) {
            m.setIsDefault(false);
            modelConfigService.updateById(m);
        }

        // 设置当前模型为默认
        config.setIsDefault(true);
        modelConfigService.updateById(config);
        log.info("设置默认模型: id={}, name={}", id, config.getName());

        // 本地模型变更需要通知 ai-service 重新加载引擎
        if ("local".equals(config.getType())) {
            aiServiceClient.reloadModelEngine();
        }

        return Result.success();
    }

    // ============ 提供商和下载模型列表 ============

    /**
     * 获取支持的提供商列表
     */
    @GetMapping("/providers")
    public Result<List<ProviderVO>> getProviders() {
        List<ModelProvider> providers = modelProviderService.list(
                new LambdaQueryWrapper<ModelProvider>()
                        .eq(ModelProvider::getEnabled, true)
                        .orderByAsc(ModelProvider::getSortOrder)
        );

        ObjectMapper objectMapper = new ObjectMapper();
        List<ProviderVO> result = providers.stream()
                .map(p -> {
                    List<String> models = Collections.emptyList();
                    if (p.getDefaultModels() != null && !p.getDefaultModels().isEmpty()) {
                        try {
                            models = objectMapper.readValue(
                                    p.getDefaultModels(),
                                    new TypeReference<List<String>>() {}
                            );
                        } catch (Exception e) {
                            log.warn("解析提供商 {} 的 defaultModels 失败: {}", p.getId(), e.getMessage());
                        }
                    }
                    return new ProviderVO(
                            p.getId(),
                            p.getName(),
                            p.getType(),
                            p.getDefaultEndpoint() != null ? p.getDefaultEndpoint() : "",
                            models
                    );
                })
                .collect(Collectors.toList());

        return Result.success(result);
    }

    /**
     * 获取可下载模型列表（从 DB 注册表查询）
     */
    @GetMapping("/download/list")
    public Result<List<DownloadableModelVO>> getDownloadableModels() {
        List<ModelDownloadRegistry> registryList = modelDownloadRegistryService.getEnabledModels();

        // 查询已下载的本地模型（按 pullName + provider 去重）
        List<AiModelConfig> localModels = modelConfigService.list(
                new LambdaQueryWrapper<AiModelConfig>()
                        .eq(AiModelConfig::getType, "local")
        );
        java.util.Set<String> downloadedKeys = localModels.stream()
                .map(m -> m.getModelName() + "@" + m.getProvider())
                .collect(java.util.stream.Collectors.toSet());

        List<DownloadableModelVO> models = registryList.stream()
                .map(r -> {
                    boolean alreadyDownloaded = downloadedKeys.contains(r.getPullName() + "@" + r.getEngine());
                    return new DownloadableModelVO(
                            r.getModelId(),
                            r.getModelName(),
                            r.getDescription() != null ? r.getDescription() : "",
                            r.getEngine(),
                            String.valueOf(r.getDiskSizeGb()) + "GB",
                            String.valueOf(r.getDiskSizeGb()) + "GB",
                            engineToDownloadUrl(r.getEngine(), r.getPullName()),
                            alreadyDownloaded
                    );
                })
                .collect(Collectors.toList());
        return Result.success(models);
    }

    /**
     * 获取完整模型注册表（含硬件需求，供 AI Service 推荐使用）
     */
    @GetMapping("/download/registry")
    public Result<List<ModelRegistryVO>> getModelRegistry() {
        List<ModelDownloadRegistry> registryList = modelDownloadRegistryService.getEnabledModels();
        List<ModelRegistryVO> result = registryList.stream()
                .map(this::toRegistryVO)
                .collect(Collectors.toList());
        return Result.success(result);
    }

    /**
     * 推荐模型列表（基于硬件检测 + DB 注册表）
     *
     * 流程：
     * 1. 调用 AI Service 检测硬件信息
     * 2. 从 DB 获取模型注册表数据
     * 3. 在 Java 端本地执行推荐算法
     * 4. 返回推荐结果
     */
    @SuppressWarnings("unchecked")
    @GetMapping("/download/recommend")
    public Result<Map<String, Object>> getRecommendedModels() {
        try {
            // 1. 获取硬件信息
            HardwareInfo hardwareResult = aiServiceClient.detectHardware();
            if (hardwareResult == null || !hardwareResult.success()) {
                return Result.success(Map.of("success", false, "error", "硬件检测失败", "models", List.of(), "total", 0));
            }
            java.util.Map<String, Object> hardware = new java.util.HashMap<>();
            hardware.put("os", hardwareResult.os());
            hardware.put("cpu", hardwareResult.cpu());
            hardware.put("memory", hardwareResult.memory());
            hardware.put("gpu", hardwareResult.gpu());
            hardware.put("python_version", hardwareResult.pythonVersion());

            // 2. 生成硬件摘要
            String hardwareSummary = formatHardwareSummary(hardware);

            // 3. 从 DB 获取注册表
            List<ModelDownloadRegistry> registryList = modelDownloadRegistryService.getEnabledModels();

            // 4. 本地推荐计算
            List<Map<String, Object>> models = modelRecommender.recommend(registryList, hardware);

            return Result.success(Map.of(
                    "success", true,
                    "hardware", hardware,
                    "hardware_summary", hardwareSummary,
                    "models", models,
                    "total", models.size()
            ));
        } catch (Exception e) {
            log.error("模型推荐接口异常(非关键，不影响模型列表): {}", e.getMessage());
            return Result.success(Map.of("success", false, "error", "硬件检测失败", "models", List.of(), "total", 0));
        }
    }

    /**
     * 开始下载模型（创建下载任务，由 Worker 异步执行）
     */
    @PostMapping("/download/{modelId}")
    @OperationLog("下载模型")
    public Result<DownloadTaskVO> startDownload(@PathVariable String modelId) {
        try {
            // 从 DB 注册表查找模型信息
            ModelDownloadRegistry registry = modelDownloadRegistryService.getByModelId(modelId);

            if (registry == null) {
                throw new BusinessException(ResultCode.NOT_FOUND, "model.notFound");
            }

            // 检查模型是否已下载
            Long existingCount = modelConfigService.count(
                    new LambdaQueryWrapper<AiModelConfig>()
                            .eq(AiModelConfig::getType, "local")
                            .eq(AiModelConfig::getModelName, registry.getPullName())
                            .eq(AiModelConfig::getProvider, registry.getEngine())
            );
            if (existingCount > 0) {
                throw new BusinessException(ResultCode.FAIL, "该模型已下载，无需重复下载");
            }

            // 下载前预检：检查引擎是否已安装
            String engine = registry.getEngine();
            if ("ollama".equals(engine) || "vllm".equals(engine)) {
                EngineStatusResponse engineStatus = aiServiceClient.getEngineStatus();
                if (engineStatus != null && engineStatus.success()) {
                    boolean engineFound = false;
                    boolean engineInstalled = false;
                    for (EngineInfo ei : engineStatus.engines()) {
                        if (ei.name().equals(engine)) {
                            engineFound = true;
                            engineInstalled = "running".equals(ei.status()) || "installed".equals(ei.status());
                            break;
                        }
                    }
                    if (engineFound && !engineInstalled) {
                        String userMsg = engine + " 未安装或未启动。请先安装 " + engine;
                        throw new BusinessException(ResultCode.FAIL, userMsg);
                    }
                }
            }

            String pullName = registry.getPullName();
            com.ailite.model.entity.ModelDownloadJob job = modelDownloadJobService.createJob(
                    modelId, registry.getModelName(), engine, pullName
            );

            log.info("创建模型下载任务: jobId={}, modelId={}", job.getId(), modelId);
            return Result.success(new DownloadTaskVO(
                    job.getId().toString(),
                    modelId,
                    "pending",
                    0,
                    "下载任务已创建",
                    ""
            ));
        } catch (BusinessException e) {
            throw e;
        } catch (Exception e) {
            log.error("创建模型下载任务失败: modelId={}", modelId, e);
            throw new ExternalServiceException(ResultCode.AI_SERVICE_ERROR, "model.downloadFailed");
        }
    }

    /**
     * 获取下载任务状态（从 DB 查询）
     */
    @GetMapping("/download/task/{taskId}")
    public Result<DownloadTaskVO> getDownloadStatus(@PathVariable String taskId) {
        try {
            com.ailite.model.entity.ModelDownloadJob job = modelDownloadJobService.getJobById(Long.valueOf(taskId));
            if (job == null) {
                throw new BusinessException(ResultCode.NOT_FOUND, "model.downloadTaskNotFound");
            }
            String userMsg = deriveUserMessage(job.getErrorMessage(), job.getEngine());
            return Result.success(new DownloadTaskVO(
                    job.getId().toString(),
                    job.getModelId(),
                    job.getStatus(),
                    job.getProgress() != null ? job.getProgress() : 0,
                    job.getCurrentStep() != null ? job.getCurrentStep() : "",
                    userMsg
            ));
        } catch (NumberFormatException e) {
            throw new BusinessException(ResultCode.PARAM_ERROR, "task.invalidId");
        } catch (BusinessException e) {
            throw e;
        } catch (Exception e) {
            log.error("获取下载状态失败: taskId={}", taskId, e);
            throw new ExternalServiceException(ResultCode.AI_SERVICE_ERROR, "model.getStatusFailed");
        }
    }

    // ============ 硬件检测与模型推荐（代理到 AI Service） ============

    /**
     * 获取系统硬件信息
     */
    @GetMapping("/download/hardware")
    public Result<Map<String, Object>> getHardwareInfo() {
        try {
            HardwareInfo result = aiServiceClient.detectHardware();
            return Result.success(java.util.Map.of(
                    "success", result.success(),
                    "os", result.os(),
                    "cpu", result.cpu(),
                    "memory", result.memory(),
                    "gpu", result.gpu(),
                    "python_version", result.pythonVersion()
            ));
        } catch (Exception e) {
            log.warn("获取硬件信息失败(非关键): {}", e.getMessage());
            return Result.success(Map.of("success", false, "error", e.getMessage()));
        }
    }

    /**
     * 获取推理引擎安装状态
     */
    @GetMapping("/download/engine/status")
    public Result<Map<String, Object>> getEngineInstallStatus() {
        try {
            EngineStatusResponse result = aiServiceClient.getEngineStatus();
            return Result.success(java.util.Map.of(
                    "success", result.success(),
                    "defaultEngine", result.defaultEngine(),
                    "currentEngine", result.currentEngine(),
                    "engines", result.engines()
            ));
        } catch (Exception e) {
            log.warn("获取引擎状态失败(非关键): {}", e.getMessage());
            return Result.success(Map.of("success", false, "error", e.getMessage()));
        }
    }

    /**
     * 一键安装推理引擎（异步，后台轮询进度）
     */
    @PostMapping("/download/engine/install/{engine}")
    @OperationLog("安装推理引擎")
    public Result<DownloadTaskVO> installEngine(@PathVariable String engine) {
        try {
            // 1. 调用 AI Service 启动异步安装
            InstallResult installResult = aiServiceClient.startEngineInstall(engine);

            if (!installResult.success()) {
                return Result.fail("安装请求失败: " + installResult.engine());
            }

            String aiTaskId = installResult.taskId();
            String modelId = "__engine_install__:" + engine;
            String modelName = engine.equals("ollama") ? "Ollama 引擎安装" : "vLLM 引擎安装";

            // 2. 创建下载任务记录（复用 model_download_job 表）
            com.ailite.model.entity.ModelDownloadJob job = modelDownloadJobService.createJob(
                    modelId, modelName, engine, engine
            );
            // 直接设置为 running
            modelDownloadJobService.updateStatus(job.getId(), "running", 0, null);

            log.info("创建引擎安装任务: jobId={}, engine={}, aiTaskId={}", job.getId(), engine, aiTaskId);

            // 3. 异步轮询 AI Service 安装进度
            final Long jobId = job.getId();
            CompletableFuture.runAsync(() ->
                pollEngineInstallProgress(jobId, aiTaskId, engine)
            );

            return Result.success(new DownloadTaskVO(
                    job.getId().toString(),
                    modelId,
                    "running",
                    0,
                    "安装任务已启动",
                    ""
            ));
        } catch (Exception e) {
            log.error("安装引擎失败: engine={}", engine, e);
            return Result.fail("引擎安装请求失败: " + e.getMessage());
        }
    }

    /**
     * 轮询 AI Service 引擎安装进度，更新 DB 任务记录
     */
    private void pollEngineInstallProgress(Long jobId, String aiTaskId, String engine) {
        try {
            while (true) {
                Thread.sleep(2000);
                InstallStatus status = aiServiceClient.getEngineInstallStatus(aiTaskId);
                if (status == null || !status.success()) {
                    log.warn("查询引擎安装进度失败，停止轮询: jobId={}, aiTaskId={}", jobId, aiTaskId);
                    break;
                }

                String taskStatus = status.status();
                int progress = status.progress();
                String message = taskStatus != null ? taskStatus : "";

                modelDownloadJobService.updateProgress(jobId, progress, message);

                if ("completed".equals(taskStatus)) {
                    modelDownloadJobService.updateStatus(jobId, "completed", 100, null);
                    log.info("引擎安装完成: jobId={}, engine={}", jobId, engine);
                    return;
                } else if ("failed".equals(taskStatus)) {
                    modelDownloadJobService.updateStatus(jobId, "failed", progress, message);
                    log.error("引擎安装失败: jobId={}, engine={}, message={}", jobId, engine, message);
                    return;
                }
                // running 状态继续轮询
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            log.warn("引擎安装进度轮询被中断: jobId={}", jobId);
        } catch (Exception e) {
            log.error("轮询引擎安装进度异常: jobId={}", jobId, e);
        }
    }

    /**
     * 获取 Ollama 下载镜像地址
     */
    @GetMapping("/download/ollama-mirror")
    public Result<Map<String, String>> getOllamaMirror() {
        return Result.success(Map.of(
                "mirror", modelDownloadWorker.getEffectiveMirror(),
                "ollamaHost", modelDownloadWorker.getOllamaHost()
        ));
    }

    /**
     * 设置 Ollama 下载镜像地址（动态覆盖，重启后失效）
     */
    @PutMapping("/download/ollama-mirror")
    @OperationLog("设置Ollama下载镜像")
    public Result<Void> setOllamaMirror(@RequestBody Map<String, String> body) {
        String mirror = body.getOrDefault("mirror", "");
        modelDownloadWorker.setDynamicMirror(mirror);
        log.info("动态设置 Ollama 镜像: {}", mirror);
        return Result.success();
    }

    /**
     * 获取所有已启用的模型配置（用于 AI Service 引擎链）
     */
    @GetMapping("/active-configs")
    public Result<List<ActiveModelConfigVO>> getActiveConfigs() {
        LambdaQueryWrapper<AiModelConfig> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(AiModelConfig::getEnabled, true);
        wrapper.orderByDesc(AiModelConfig::getIsDefault);
        wrapper.orderByAsc(AiModelConfig::getSortOrder);
        wrapper.orderByDesc(AiModelConfig::getCreatedAt);
        List<AiModelConfig> configs = modelConfigService.list(wrapper);

        List<ActiveModelConfigVO> result = configs.stream().map(config ->
                new ActiveModelConfigVO(
                        config.getId().toString(),
                        config.getType(),
                        config.getProvider(),
                        config.getApiKey(),
                        config.getApiEndpoint(),
                        config.getModelName(),
                        config.getModelPath(),
                        config.getAdapterPath(),
                        config.getGpuEnabled(),
                        config.getMaxTokens(),
                        config.getTemperature()
                )
        ).collect(Collectors.toList());

        return Result.success(result);
    }

    // ============ 辅助方法 ============

    private ModelVO toVO(AiModelConfig config) {
        return new ModelVO(
                config.getId().toString(),
                config.getName(),
                config.getType(),
                config.getProvider(),
                config.getApiEndpoint(),
                config.getModelName(),
                config.getModelPath(),
                config.getAdapterPath(),
                config.getGpuEnabled(),
                config.getMaxTokens(),
                config.getTemperature(),
                config.getEnabled(),
                config.getIsDefault(),
                config.getSortOrder(),
                config.getRemarks(),
                config.getCreatedAt() != null ? config.getCreatedAt().toString() : "",
                config.getUpdatedAt() != null ? config.getUpdatedAt().toString() : ""
        );
    }

    /**
     * 将注册表实体转为带硬件需求的 VO（供 AI Service 推荐使用）
     */
    private ModelRegistryVO toRegistryVO(ModelDownloadRegistry r) {
        return new ModelRegistryVO(
                r.getModelId(),
                r.getModelName(),
                r.getEngine(),
                r.getPullName(),
                r.getDiskSizeGb(),
                r.getRamRequiredGb(),
                r.getVramRequiredGb(),
                r.getSupportsCpu(),
                r.getRequiresOs(),
                r.getRequiresArch(),
                r.getRequiresGpu(),
                r.getDescription() != null ? r.getDescription() : "",
                r.getRecommendedFor() != null ? r.getRecommendedFor() : "",
                r.getSortOrder() != null ? r.getSortOrder() : 0,
                r.getModelType() != null ? r.getModelType() : "",
                r.getSizeLabel() != null ? r.getSizeLabel() : "",
                r.getContextLength() != null ? r.getContextLength() : 0
        );
    }

    /**
     * 根据引擎和 pull_name 生成下载 URL（用于前端展示）
     */
    private String engineToDownloadUrl(String engine, String pullName) {
        if ("ollama".equals(engine)) {
            return "https://ollama.com/library/" + pullName.split(":")[0];
        } else if ("vllm".equals(engine)) {
            return "https://huggingface.co/" + pullName;
        }
        return "https://huggingface.co/" + pullName;
    }

    /**
     * 生成人类可读的硬件摘要（替代 Python format_hardware_summary）
     */
    @SuppressWarnings("unchecked")
    private String formatHardwareSummary(Map<String, Object> hw) {
        StringBuilder sb = new StringBuilder();
        sb.append("OS: ").append(str(hw.get("os_type"))).append(" (").append(str(hw.get("arch"))).append(")");
        sb.append("\nCPU: ").append(str(hw.get("cpu_cores"))).append(" cores");
        String cpuModel = str(hw.get("cpu_model"));
        if (!cpuModel.isEmpty()) sb.append(" - ").append(cpuModel);
        sb.append("\nRAM: ").append(String.format("%.1f", doubleVal(hw.get("total_ram_gb"))))
                .append(" GB (可用 ").append(String.format("%.1f", doubleVal(hw.get("available_ram_gb")))).append(" GB)");

        if (boolVal(hw.get("has_nvidia_gpu"))) {
            List<Map<String, Object>> gpus = (List<Map<String, Object>>) hw.get("gpus");
            if (gpus != null) {
                for (Map<String, Object> gpu : gpus) {
                    sb.append("\nGPU #").append(gpu.get("index"))
                            .append(": ").append(gpu.get("name"))
                            .append(" (").append(String.format("%.1f", doubleVal(gpu.get("vram_total_gb")))).append(" GB)");
                }
            }
            String driver = str(hw.get("nvidia_driver_version"));
            if (!driver.isEmpty()) sb.append("\nDriver: ").append(driver);
        } else if (boolVal(hw.get("has_apple_silicon"))) {
            sb.append("\nApple Silicon (统一内存)");
        } else if (boolVal(hw.get("rocm_available"))) {
            sb.append("\nAMD GPU (").append(hw.get("gpu_count")).append(" 个)");
        } else {
            sb.append("\nGPU: 未检测到独立 GPU (CPU Only)");
        }

        sb.append("\n磁盘剩余: ").append(String.format("%.1f", doubleVal(hw.get("disk_free_gb")))).append(" GB");
        return sb.toString();
    }

    private String str(Object v) {
        return v != null ? v.toString() : "";
    }

    private boolean boolVal(Object v) {
        if (v instanceof Boolean) return (Boolean) v;
        if (v instanceof Number) return ((Number) v).intValue() != 0;
        return false;
    }

    private double doubleVal(Object v) {
        if (v instanceof Number) return ((Number) v).doubleValue();
        return 0.0;
    }

    // ============ DTO 和 VO 定义 ============

    public record ModelVO(String id, String name, String type, String provider, String apiEndpoint,
                          String modelName, String modelPath, String adapterPath, Boolean gpuEnabled,
                          Integer maxTokens, Double temperature, Boolean enabled, Boolean isDefault,
                          Integer sortOrder, String remarks, String createdAt, String updatedAt) {}

    public record ModelListVO(List<ModelVO> records, long total) {}

    public record ModelCreateDTO(String name, String type, String provider, String apiKey,
                                 String apiEndpoint, String modelName, String modelPath,
                                 String adapterPath, Boolean gpuEnabled, Integer maxTokens,
                                 Double temperature, Integer sortOrder, String remarks) {}

    public record ModelUpdateDTO(String name, String apiKey, String apiEndpoint, String modelName,
                                 String modelPath, String adapterPath, Boolean gpuEnabled,
                                 Integer maxTokens, Double temperature, Integer sortOrder, String remarks) {}

    public record ModelTestResultVO(boolean success, String message, String status) {}

    public record ProviderVO(String id, String name, String type, String defaultEndpoint,
                             List<String> defaultModels) {}

    public record DownloadableModelVO(String id, String name, String description, String provider,
                                       String size, String diskSize, String url,
                                       boolean alreadyDownloaded) {}

    /** 模型注册表条目（含硬件需求） */
    public record ModelRegistryVO(String modelId, String name, String engine, String pullName,
                                   Double diskSizeGb, Double ramRequiredGb, Double vramRequiredGb,
                                   Boolean supportsCpu, String requiresOs, String requiresArch,
                                   Boolean requiresGpu, String description, String recommendedFor,
                                   Integer sortOrder, String modelType, String sizeLabel,
                                   Integer contextLength) {}

    public record DownloadTaskVO(String taskId, String modelId, String status, int progress, String message, String userMessage) {}

    /**
     * 根据原始错误消息推导用户友好的提示
     */
    private static String deriveUserMessage(String errorMessage, String engine) {
        if (errorMessage == null || errorMessage.isEmpty()) return "";

        String msg = errorMessage.toLowerCase();

        if (msg.contains("connection refused") || msg.contains("connect refused")) {
            if ("ollama".equals(engine)) {
                return "Ollama 未安装或未启动。解决方案：请先安装 Ollama（https://ollama.com/download），或在系统设置中检查 Ollama 服务是否已启动";
            } else if ("vllm".equals(engine)) {
                return "vLLM 未安装或未启动。解决方案：请执行 pip install vllm 安装 vLLM";
            }
            return "推理引擎未安装或未启动，请检查引擎状态";
        }
        if (msg.contains("timeout") || msg.contains("timed out")) {
            return "下载超时，请检查网络连接或稍后重试";
        }
        if (msg.contains("403") || msg.contains("forbidden")) {
            return "下载被拒绝（403），请检查网络权限或稍后重试";
        }
        if (msg.contains("404") || msg.contains("not found")) {
            return "模型资源不存在，请确认模型名称是否正确";
        }
        if (msg.contains("disk") && (msg.contains("space") || msg.contains("full") || msg.contains("no space"))) {
            return "磁盘空间不足，请清理磁盘空间后重试";
        }
        if (msg.contains("huggingface") && msg.contains("exit code")) {
            return "HuggingFace 下载失败，请检查网络连接或稍后重试";
        }

        return "下载失败: " + errorMessage;
    }

    /** 当前生效模型配置（供 ai-service 使用） */
    public record ActiveModelConfigVO(String id, String type, String provider,
                                       String apiKey, String apiEndpoint, String modelName,
                                       String modelPath, String adapterPath, Boolean gpuEnabled,
                                       Integer maxTokens, Double temperature) {}
}