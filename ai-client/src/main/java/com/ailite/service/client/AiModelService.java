package com.ailite.service.client;

import com.ailite.dto.EngineStatusResponse;
import com.ailite.dto.FinetuneConfig;
import com.ailite.dto.FinetuneResult;
import com.ailite.dto.HardwareInfo;
import com.ailite.dto.InstallResult;
import com.ailite.dto.InstallStatus;
import com.ailite.dto.ModelTestResult;
import com.ailite.dto.RecommendedModelsResponse;

/**
 * 模型管理服务 — 涵盖模型连接测试、硬件检测、推理引擎管理、模型微调、效果评测。
 */
public interface AiModelService {

    // ========================================================================
    // 模型管理
    // ========================================================================

    /**
     * 通知 AI 服务重新加载引擎配置（修改模型配置后调用）。
     */
    boolean reloadModelEngine();

    /**
     * 测试模型连接 — 验证 API 密钥和端点是否可用。
     */
    ModelTestResult testModelConnection(String type, String provider, String apiEndpoint,
                                        String apiKey, String modelName, String modelPath);

    // ========================================================================
    // 硬件检测与推荐
    // ========================================================================

    /**
     * 检测服务器硬件配置（CPU / 内存 / GPU / 操作系统等）。
     */
    HardwareInfo detectHardware();

    /**
     * 获取推荐的模型列表（基于硬件检测结果）。
     */
    RecommendedModelsResponse getRecommendedModels();

    /**
     * 获取推理引擎运行状态。
     */
    EngineStatusResponse getEngineStatus();

    /**
     * 启动推理引擎安装。
     */
    InstallResult startEngineInstall(String engine);

    /**
     * 查询引擎安装进度。
     */
    InstallStatus getEngineInstallStatus(String aiTaskId);

    // ========================================================================
    // 微调
    // ========================================================================

    /**
     * 启动模型微调任务。
     */
    FinetuneResult startFinetune(FinetuneConfig config);

    /**
     * 停止模型微调任务。
     */
    void stopFinetune(Long taskId);

}
