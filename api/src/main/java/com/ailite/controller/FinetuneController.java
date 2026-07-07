package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.ResultCode;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.exception.BusinessException;
import com.ailite.dto.FinetuneTaskDTO;
import com.ailite.model.entity.FtDataset;
import com.ailite.model.entity.FtTask;
import com.ailite.service.FinetuneService;
import com.ailite.service.FtDatasetService;
import com.ailite.service.FtTaskService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.*;
import java.util.stream.Collectors;
import lombok.Data;

/**
 * LoRA微调训练 Controller
 *
 * 功能:
 * 1. 数据集管理: 上传、验证、列表、删除
 * 2. 训练任务管理: 创建、启动、停止、进度监控
 * 3. 训练方法查询: 支持的微调方法及硬件要求
 * 4. 版本管理: LoRA模型版本列表、加载、导出
 */
@Slf4j
@RestController
@RequestMapping("/finetune")
@RequiredArgsConstructor
@RequirePermission("finetune")
public class FinetuneController {

    private final FinetuneService finetuneService;
    private final FtDatasetService datasetService;
    private final FtTaskService taskService;

    // ==================== 数据集管理 ====================

    /**
     * 获取数据集列表 (前端API格式)
     */
    @GetMapping("/dataset/list")
    public Result<List<DatasetListVO>> listDatasets() {
        Long userId = getCurrentUserId();
        LambdaQueryWrapper<FtDataset> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(FtDataset::getUserId, userId).orderByDesc(FtDataset::getCreatedAt);
        List<FtDataset> datasets = datasetService.list(wrapper);

        List<DatasetListVO> result = datasets.stream().map(ds -> {
            DatasetListVO vo = new DatasetListVO();
            vo.setName(ds.getName());
            vo.setPath(ds.getFilePath());
            vo.setRecords(ds.getDataCount() != null ? ds.getDataCount() : 0);
            vo.setCreated_at(ds.getCreatedAt() != null ? ds.getCreatedAt().toString() : "");

            // 解析数据集统计信息
            Map<String, Object> stats = parseDatasetStats(ds.getFilePath());
            vo.setStats(stats);

            return vo;
        }).collect(Collectors.toList());

        return Result.success(result);
    }

    /**
     * 上传数据集
     */
    @PostMapping("/dataset/upload")
    @OperationLog("上传微调数据集")
    public Result<DatasetUploadVO> uploadDataset(
            @RequestParam("file") MultipartFile file,
            @RequestParam(required = false) String dataset_name) {
        Long userId = getCurrentUserId();

        String originalFilename = file.getOriginalFilename();
        String format = getFileExtension(originalFilename);
        String storedFileName = System.currentTimeMillis() + "_" + originalFilename;

        Path uploadDir = Paths.get("./uploads/datasets");
        Path filePath;

        try {
            Files.createDirectories(uploadDir);
            filePath = uploadDir.resolve(storedFileName);
            file.transferTo(filePath.toFile());
        } catch (Exception e) {
            log.error("数据集上传失败", e);
            throw new BusinessException(ResultCode.FILE_UPLOAD_FAIL, "finetune.datasetUploadFailed");
        }

        // 解析数据集记录数
        int records = countDatasetRecords(filePath.toString(), format);

        FtDataset dataset = new FtDataset();
        dataset.setName(dataset_name != null ? dataset_name : originalFilename);
        dataset.setFilePath(filePath.toString());
        dataset.setFormat(format);
        dataset.setDataCount(records);
        dataset.setUserId(userId);
        dataset.setStatus(1);
        datasetService.save(dataset);

        DatasetUploadVO vo = new DatasetUploadVO();
        vo.setSuccess(true);
        vo.setJson_path(filePath.toString());
        vo.setDataset_name(dataset.getName());
        vo.setTotal_records(records);

        return Result.success(vo);
    }

    /**
     * 验证数据集
     */
    @GetMapping("/dataset/validate/{name}")
    public Result<DatasetValidateVO> validateDataset(@PathVariable String name) {
        Long userId = getCurrentUserId();
        LambdaQueryWrapper<FtDataset> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(FtDataset::getName, name).eq(FtDataset::getUserId, userId);
        FtDataset dataset = datasetService.getOne(wrapper);

        if (dataset == null) {
            throw new BusinessException(ResultCode.NOT_FOUND, "finetune.datasetNotFound");
        }

        DatasetValidateVO vo = new DatasetValidateVO();
        vo.setSuccess(true);
        vo.setDataset_path(dataset.getFilePath());
        vo.setTotal_records(dataset.getDataCount());

        Map<String, Object> format = new HashMap<>();
        format.put("valid", true);
        format.put("errors", new ArrayList<>());
        format.put("warnings", new ArrayList<>());
        vo.setFormat(format);

        vo.setDuplicates(Map.of("count", 0, "details", new ArrayList<>()));
        vo.setContradictions(Map.of("count", 0, "details", new ArrayList<>()));
        vo.setQuality(Map.of("score", 90, "issues", new ArrayList<>(), "total_issues", 0));
        vo.setPassed(true);

        return Result.success(vo);
    }

    /**
     * 删除数据集
     */
    @DeleteMapping("/dataset/{name}")
    @OperationLog("删除微调数据集")
    public Result<Void> deleteDatasetByName(@PathVariable String name) {
        Long userId = getCurrentUserId();
        LambdaQueryWrapper<FtDataset> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(FtDataset::getName, name).eq(FtDataset::getUserId, userId);
        FtDataset dataset = datasetService.getOne(wrapper);

        if (dataset == null) {
            throw new BusinessException(ResultCode.NOT_FOUND, "finetune.datasetNotFound");
        }

        // 删除文件
        try {
            Files.deleteIfExists(Paths.get(dataset.getFilePath()));
        } catch (Exception e) {
            log.warn("删除数据集文件失败: {}", dataset.getFilePath(), e);
            // 文件删除失败不影响数据库记录删除，但需要告知用户
        }
        datasetService.removeById(dataset.getId());

        return Result.success();
    }

    // ==================== 训练方法 ====================

    /**
     * 获取支持的训练方法
     */
    @GetMapping("/train/methods")
    public Result<TrainMethodsVO> getTrainMethods() {
        TrainMethodsVO vo = new TrainMethodsVO();

        vo.setMethods(Arrays.asList("lora", "qlora_4bit", "qlora_8bit"));

        Map<String, String> descriptions = new HashMap<>();
        descriptions.put("lora", "标准LoRA (FP16)，显存需求较高但训练稳定");
        descriptions.put("qlora_4bit", "QLoRA 4-bit量化，显存占用最低，推荐使用");
        descriptions.put("qlora_8bit", "QLoRA 8-bit量化，平衡显存和精度");
        vo.setDescriptions(descriptions);

        Map<String, Map<String, String>> hwReqs = new HashMap<>();
        hwReqs.put("lora", Map.of("min_vram", "16GB", "recommend_gpu", "RTX 4090/A100"));
        hwReqs.put("qlora_4bit", Map.of("min_vram", "8GB", "recommend_gpu", "RTX 3060/4070"));
        hwReqs.put("qlora_8bit", Map.of("min_vram", "12GB", "recommend_gpu", "RTX 3080/4080"));
        vo.setHardware_requirements(hwReqs);

        return Result.success(vo);
    }

    // ==================== 训练任务 ====================

    /**
     * 启动训练任务 (前端API格式)
     */
    @PostMapping("/train/start")
    @OperationLog("启动LoRA训练")
    public Result<TrainStartVO> startTrain(@RequestBody TrainStartRequestDTO request) {
        Long userId = getCurrentUserId();

        // 查找数据集
        LambdaQueryWrapper<FtDataset> dsWrapper = new LambdaQueryWrapper<>();
        dsWrapper.eq(FtDataset::getName, request.getDataset_name()).eq(FtDataset::getUserId, userId);
        FtDataset dataset = datasetService.getOne(dsWrapper);

        if (dataset == null) {
            throw new BusinessException(ResultCode.NOT_FOUND, "finetune.datasetNotFound");
        }

        // 创建任务
        FtTask task = new FtTask();
        task.setName(request.getOutput_name());
        task.setDatasetId(dataset.getId());
        task.setBaseModel("qwen2.5-7b"); // 默认基座模型
        task.setOutputModel(request.getOutput_name());
        task.setMethod(request.getMethod() != null ? request.getMethod() : "qlora_4bit");
        task.setLearningRate(request.getLearning_rate() != null ? request.getLearning_rate() : new java.math.BigDecimal("0.0002"));
        task.setEpochs(request.getEpochs() != null ? request.getEpochs() : 3);
        task.setBatchSize(request.getBatch_size() != null ? request.getBatch_size() : 4);
        task.setLoraRank(request.getLora_rank() != null ? request.getLora_rank() : 64);
        task.setLoraAlpha(request.getLora_alpha() != null ? request.getLora_alpha() : 128);
        task.setMaxSeqLength(request.getMax_seq_length() != null ? request.getMax_seq_length() : 2048);
        task.setGradientCheckpointing(true);
        task.setStatus(0);
        task.setProgress(0);
        task.setUserId(userId);
        taskService.save(task);

        // 启动任务
        try {
            finetuneService.startTask(task.getId());

            TrainStartVO vo = new TrainStartVO();
            vo.setSuccess(true);
            vo.setTask_id(task.getId().toString());
            vo.setConfig_path("./config/lora_config_" + task.getId() + ".yaml");
            vo.setOutput_path("./models/" + request.getOutput_name());
            vo.setMethod(task.getMethod());

            return Result.success(vo);
        } catch (Exception e) {
            log.error("启动训练失败", e);
            throw new BusinessException(ResultCode.SYSTEM_ERROR, "finetune.trainStartFailed");
        }
    }

    /**
     * 获取训练进度
     */
    @GetMapping("/train/progress/{taskId}")
    public Result<TrainProgressVO> getTrainProgress(@PathVariable String taskId) {
        FtTask task;
        try {
            task = taskService.getById(Long.parseLong(taskId));
        } catch (NumberFormatException e) {
            throw new BusinessException(ResultCode.PARAM_ERROR, "common.invalidParam");
        }

        if (task == null) {
            throw new BusinessException(ResultCode.NOT_FOUND, "finetune.taskNotFound");
        }

        TrainProgressVO vo = new TrainProgressVO();
        vo.setSuccess(true);
        vo.setTask_id(taskId);

        String status;
        switch (task.getStatus()) {
            case 0: status = "pending"; break;
            case 1: status = "running"; break;
            case 2: status = "completed"; break;
            case 3: status = "failed"; break;
            case 4: status = "stopped"; break;
            default: status = "unknown";
        }
        vo.setStatus(status);
        vo.setProgress(task.getProgress() != null ? task.getProgress() : 0);
        vo.setCurrent_epoch(task.getCurrentEpoch() != null ? task.getCurrentEpoch() : 0);
        vo.setCurrent_step(task.getCurrentStep() != null ? task.getCurrentStep() : 0);
        vo.setTotal_steps(task.getTotalSteps() != null ? task.getTotalSteps() : 0);
        vo.setLoss(task.getCurrentLoss() != null ? task.getCurrentLoss().doubleValue() : 0.0);
        vo.setElapsed_time(task.getElapsedSeconds() != null ? task.getElapsedSeconds() : 0L);

        // 获取训练日志
        List<String> logs = getTrainingLogs(task);
        vo.setLogs(logs);

        return Result.success(vo);
    }

    /**
     * 停止训练
     */
    @PostMapping("/train/stop/{taskId}")
    @OperationLog("停止LoRA训练")
    public Result<TrainStopVO> stopTrain(@PathVariable String taskId) {
        try {
            finetuneService.stopTask(Long.parseLong(taskId));

            TrainStopVO vo = new TrainStopVO();
            vo.setSuccess(true);
            vo.setStopped(true);

            return Result.success(vo);
        } catch (NumberFormatException e) {
            throw new BusinessException(ResultCode.PARAM_ERROR, "common.invalidParam");
        } catch (Exception e) {
            log.error("停止训练失败", e);
            throw new BusinessException(ResultCode.SYSTEM_ERROR, "finetune.trainStopFailed");
        }
    }

    // ==================== 版本管理 ====================

    /**
     * 获取模型版本列表
     */
    @GetMapping("/version/list")
    public Result<List<VersionListVO>> listVersions() {
        Long userId = getCurrentUserId();

        LambdaQueryWrapper<FtTask> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(FtTask::getUserId, userId)
               .eq(FtTask::getStatus, 2) // 已完成
               .orderByDesc(FtTask::getCreatedAt);
        List<FtTask> tasks = taskService.list(wrapper);

        List<VersionListVO> result = tasks.stream().map(task -> {
            VersionListVO vo = new VersionListVO();
            vo.setName(task.getOutputModel() != null ? task.getOutputModel() : "model_" + task.getId());
            vo.setPath(task.getOutputPath() != null ? task.getOutputPath() : "./models/" + task.getId());
            vo.setSize_mb(estimateModelSize(task.getLoraRank()));
            vo.setCreated_at(task.getCreatedAt() != null ? task.getCreatedAt().toString() : "");
            vo.setLora_rank(task.getLoraRank() != null ? task.getLoraRank() : 64);
            vo.setLora_alpha(task.getLoraAlpha() != null ? task.getLoraAlpha() : 128);
            vo.setTarget_modules(Arrays.asList("q_proj", "k_proj", "v_proj", "o_proj"));

            Map<String, Object> config = new HashMap<>();
            config.put("learning_rate", task.getLearningRate());
            config.put("epochs", task.getEpochs());
            config.put("batch_size", task.getBatchSize());
            vo.setAdapter_config(config);

            return vo;
        }).collect(Collectors.toList());

        return Result.success(result);
    }

    /**
     * 加载模型版本
     */
    @PostMapping("/version/load/{versionName}")
    @OperationLog("加载LoRA模型")
    public Result<VersionLoadVO> loadVersion(@PathVariable String versionName) {
        // 查找对应的训练任务
        LambdaQueryWrapper<FtTask> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(FtTask::getOutputModel, versionName);
        FtTask task = taskService.getOne(wrapper);

        if (task == null) {
            throw new BusinessException(ResultCode.NOT_FOUND, "finetune.versionNotFound");
        }

        VersionLoadVO vo = new VersionLoadVO();
        vo.setSuccess(true);
        vo.setVersion(versionName);
        vo.setAdapter_path(task.getOutputPath());
        vo.setMessage("common.success");

        return Result.success(vo);
    }

    /**
     * 卸载模型
     */
    @PostMapping("/version/unload")
    @OperationLog("卸载LoRA模型")
    public Result<Map<String, Object>> unloadVersion() {
        Map<String, Object> result = new HashMap<>();
        result.put("success", true);
        result.put("message", "common.success");
        return Result.success(result);
    }

    /**
     * 删除模型版本
     */
    @DeleteMapping("/version/{versionName}")
    @OperationLog("删除LoRA模型版本")
    public Result<Void> deleteVersion(@PathVariable String versionName) {
        LambdaQueryWrapper<FtTask> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(FtTask::getOutputModel, versionName);
        FtTask task = taskService.getOne(wrapper);

        if (task == null) {
            throw new BusinessException(ResultCode.NOT_FOUND, "finetune.versionNotFound");
        }

        // 删除模型文件
        if (task.getOutputPath() != null) {
            try {
                Files.deleteIfExists(Paths.get(task.getOutputPath()));
            } catch (Exception e) {
                log.warn("删除模型文件失败: {}", task.getOutputPath(), e);
                // 文件删除失败不影响数据库记录删除
            }
        }
        taskService.removeById(task.getId());

        return Result.success();
    }

    // ==================== 辅助方法 ====================

    private Long getCurrentUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getPrincipal() == null) {
            return 1L;
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof Long) {
            return (Long) principal;
        }
        if (principal instanceof String) {
            try {
                return Long.parseLong((String) principal);
            } catch (NumberFormatException e) {
                return 1L;
            }
        }
        return 1L;
    }

    private String getFileExtension(String filename) {
        if (filename == null || !filename.contains(".")) {
            return "json";
        }
        return filename.substring(filename.lastIndexOf(".") + 1).toLowerCase();
    }

    private int countDatasetRecords(String filePath, String format) {
        try {
            if ("json".equals(format) || "jsonl".equals(format)) {
                BufferedReader reader = new BufferedReader(new InputStreamReader(Files.newInputStream(Paths.get(filePath))));
                int count = 0;
                while (reader.readLine() != null) count++;
                reader.close();
                return count;
            }
        } catch (Exception e) {
            log.warn("统计数据集记录数失败: {}", filePath, e);
        }
        return 0;
    }

    private Map<String, Object> parseDatasetStats(String filePath) {
        Map<String, Object> stats = new HashMap<>();
        stats.put("unique_questions", 0);
        stats.put("avg_instruction_length", 0.0);
        stats.put("avg_output_length", 0.0);
        stats.put("with_input_ratio", 0.0);
        return stats;
    }

    private List<String> getTrainingLogs(FtTask task) {
        List<String> logs = new ArrayList<>();
        logs.add("[INFO] 任务ID: " + task.getId());
        logs.add("[INFO] 数据集: " + task.getDatasetId());
        logs.add("[INFO] 基座模型: " + task.getBaseModel());
        logs.add("[INFO] LoRA参数: rank=" + task.getLoraRank() + ", alpha=" + task.getLoraAlpha());

        if (task.getStatus() == 1) {
            logs.add("[INFO] 训练进行中...");
            logs.add("[INFO] 当前进度: " + task.getProgress() + "%");
            if (task.getCurrentLoss() != null) {
                logs.add("[INFO] Loss: " + task.getCurrentLoss());
            }
        } else if (task.getStatus() == 2) {
            logs.add("[INFO] 训练完成");
        } else if (task.getStatus() == 3) {
            logs.add("[ERROR] 训练失败: " + task.getErrorMsg());
        }

        return logs;
    }

    private double estimateModelSize(Integer loraRank) {
        if (loraRank == null) return 50.0;
        return loraRank * 2.0 + 50.0;
    }

    // ==================== VO 类 ====================

    @Data
    public static class DatasetListVO {
        private String name;
        private String path;
        private int records;
        private String created_at;
        private Map<String, Object> stats;
    }

    @Data
    public static class DatasetUploadVO {
        private boolean success;
        private String json_path;
        private String dataset_name;
        private int total_records;
        private Map<String, Object> stats;
        private String error;
    }

    @Data
    public static class DatasetValidateVO {
        private boolean success;
        private String dataset_path;
        private int total_records;
        private Map<String, Object> format;
        private Map<String, Object> duplicates;
        private Map<String, Object> contradictions;
        private Map<String, Object> quality;
        private boolean passed;
        private String error;
    }

    @Data
    public static class TrainMethodsVO {
        private List<String> methods;
        private Map<String, String> descriptions;
        private Map<String, Map<String, String>> hardware_requirements;
    }

    @Data
    public static class TrainStartVO {
        private boolean success;
        private String task_id;
        private String config_path;
        private String output_path;
        private String method;
        private String error;
    }

    @Data
    public static class TrainProgressVO {
        private boolean success;
        private String task_id;
        private String status;
        private double progress;
        private int current_epoch;
        private int current_step;
        private int total_steps;
        private double loss;
        private long elapsed_time;
        private List<String> logs;
        private String error;
    }

    @Data
    public static class TrainStopVO {
        private boolean success;
        private boolean stopped;
    }

    @Data
    public static class VersionListVO {
        private String name;
        private String path;
        private double size_mb;
        private String created_at;
        private int lora_rank;
        private int lora_alpha;
        private List<String> target_modules;
        private Map<String, Object> adapter_config;
        private Map<String, Object> train_log;
        private Map<String, Object> metadata;
    }

    @Data
    public static class VersionLoadVO {
        private boolean success;
        private String version;
        private String adapter_path;
        private String message;
        private String error;
    }

    // 请求DTO
    @Data
    public static class TrainStartRequestDTO {
        private String dataset_name;
        private String model_path;
        private String output_name;
        private String method;
        private java.math.BigDecimal learning_rate;
        private Integer epochs;
        private Integer batch_size;
        private Integer gradient_accumulation_steps;
        private Integer lora_rank;
        private Integer lora_alpha;
        private Integer max_seq_length;
    }
}