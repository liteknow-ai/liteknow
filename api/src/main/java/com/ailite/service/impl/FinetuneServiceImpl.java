package com.ailite.service.impl;

import com.ailite.dto.FinetuneTaskDTO;
import com.ailite.mapper.FtDatasetMapper;
import com.ailite.mapper.FtTaskMapper;
import com.ailite.model.entity.FtDataset;
import com.ailite.model.entity.FtTask;
import com.ailite.service.FinetuneService;
import com.ailite.service.client.AiService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDateTime;
import com.ailite.dto.FinetuneConfig;

import java.util.Map;

@Slf4j
@Service
@RequiredArgsConstructor
public class FinetuneServiceImpl implements FinetuneService {

    private final FtDatasetMapper datasetMapper;
    private final FtTaskMapper taskMapper;
    private final AiService aiServiceClient;

    @Value("${ailite.upload.path}")
    private String uploadPath;

    @Override
    public Page<FtDataset> getDatasets(Long userId, int page, int size) {
        Page<FtDataset> pageParam = new Page<>(page, size);
        LambdaQueryWrapper<FtDataset> wrapper = new LambdaQueryWrapper<>();
        if (userId != null) {
            wrapper.eq(FtDataset::getUserId, userId);
        }
        wrapper.orderByDesc(FtDataset::getCreatedAt);
        return datasetMapper.selectPage(pageParam, wrapper);
    }

    @Override
    public FtDataset uploadDataset(MultipartFile file, String name, Long userId) {
        String originalFilename = file.getOriginalFilename();
        String format = getFileExtension(originalFilename);
        String storedFileName = System.currentTimeMillis() + "_" + originalFilename;
        Path dirPath = Paths.get(uploadPath, "datasets");
        Path filePath;

        try {
            Files.createDirectories(dirPath);
            filePath = dirPath.resolve(storedFileName);
            file.transferTo(filePath.toFile());
        } catch (IOException e) {
            log.error("数据集文件保存失败", e);
            throw new RuntimeException("数据集文件上传失败");
        }

        FtDataset dataset = new FtDataset();
        dataset.setName(name != null ? name : originalFilename);
        dataset.setFilePath(filePath.toString());
        dataset.setFormat(format);
        dataset.setUserId(userId);
        dataset.setDataCount(0);
        dataset.setStatus(1);
        datasetMapper.insert(dataset);

        return dataset;
    }

    @Override
    public void deleteDataset(Long id) {
        FtDataset dataset = datasetMapper.selectById(id);
        if (dataset == null) {
            throw new IllegalArgumentException("数据集不存在");
        }
        datasetMapper.deleteById(id);
    }

    @Override
    public Page<FtTask> getTasks(Long userId, int page, int size) {
        Page<FtTask> pageParam = new Page<>(page, size);
        LambdaQueryWrapper<FtTask> wrapper = new LambdaQueryWrapper<>();
        if (userId != null) {
            wrapper.eq(FtTask::getUserId, userId);
        }
        wrapper.orderByDesc(FtTask::getCreatedAt);
        return taskMapper.selectPage(pageParam, wrapper);
    }

    @Override
    public FtTask getTask(Long id) {
        FtTask task = taskMapper.selectById(id);
        if (task == null) {
            throw new IllegalArgumentException("微调任务不存在");
        }
        return task;
    }

    @Override
    public FtTask createTask(FinetuneTaskDTO dto, Long userId) {
        FtTask task = new FtTask();
        task.setName(dto.getName());
        task.setDatasetId(dto.getDatasetId());
        task.setBaseModel(dto.getBaseModel());
        task.setMethod(dto.getMethod() != null ? dto.getMethod() : "qlora_4bit");
        task.setOutputModel(dto.getOutputName());
        task.setLearningRate(dto.getLearningRate() != null ? dto.getLearningRate() : new java.math.BigDecimal("0.0002"));
        task.setEpochs(dto.getEpochs() != null ? dto.getEpochs() : 3);
        task.setBatchSize(dto.getBatchSize() != null ? dto.getBatchSize() : 4);
        task.setGradientAccumulationSteps(dto.getGradientAccumulationSteps() != null ? dto.getGradientAccumulationSteps() : 1);
        task.setLoraRank(dto.getLoraRank() != null ? dto.getLoraRank() : 64);
        task.setLoraAlpha(dto.getLoraAlpha() != null ? dto.getLoraAlpha() : 128);
        task.setMaxSeqLength(dto.getMaxSeqLength() != null ? dto.getMaxSeqLength() : 2048);
        task.setGradientCheckpointing(dto.getGradientCheckpointing() != null ? dto.getGradientCheckpointing() : true);
        task.setStatus(0);
        task.setProgress(0);
        task.setUserId(userId);
        taskMapper.insert(task);

        return task;
    }

    @Override
    public void startTask(Long id) {
        FtTask task = taskMapper.selectById(id);
        if (task == null) {
            throw new IllegalArgumentException("微调任务不存在");
        }
        if (task.getStatus() != 0) {
            throw new IllegalArgumentException("任务状态不是待启动状态");
        }

        // 查找数据集文件路径
        FtDataset dataset = datasetMapper.selectById(task.getDatasetId());
        String datasetPath = dataset != null ? dataset.getFilePath() : null;

        try {
            aiServiceClient.startFinetune(new FinetuneConfig(
                    task.getBaseModel(),
                    datasetPath,
                    task.getOutputPath(),
                    task.getEpochs(),
                    task.getLearningRate() != null ? task.getLearningRate().doubleValue() : null
            ));

            task.setStatus(1);
            task.setStartedAt(LocalDateTime.now());
            taskMapper.updateById(task);
        } catch (Exception e) {
            log.error("启动微调任务失败", e);
            task.setStatus(3);
            task.setErrorMsg("启动微调任务失败: " + e.getMessage());
            taskMapper.updateById(task);
        }
    }

    @Override
    public void stopTask(Long id) {
        FtTask task = taskMapper.selectById(id);
        if (task == null) {
            throw new IllegalArgumentException("微调任务不存在");
        }
        if (task.getStatus() != 1) {
            throw new IllegalArgumentException("任务不在训练中，无法停止");
        }

        try {
            aiServiceClient.stopFinetune(id);
        } catch (Exception e) {
            log.warn("调用AI服务停止微调任务失败", e);
        }

        task.setStatus(4);
        task.setFinishedAt(LocalDateTime.now());
        taskMapper.updateById(task);
    }

    @Override
    public void deleteTask(Long id) {
        FtTask task = taskMapper.selectById(id);
        if (task == null) {
            throw new IllegalArgumentException("微调任务不存在");
        }
        if (task.getStatus() == 1) {
            throw new IllegalArgumentException("任务正在训练中，无法删除");
        }
        taskMapper.deleteById(id);
    }

    @Override
    public void updateTaskStatus(Long id, Integer status, Integer progress) {
        FtTask task = taskMapper.selectById(id);
        if (task == null) {
            return;
        }
        task.setStatus(status);
        if (progress != null) {
            task.setProgress(progress);
        }
        if (status == 2) {
            task.setFinishedAt(LocalDateTime.now());
        } else if (status == 3) {
            task.setFinishedAt(LocalDateTime.now());
        }
        taskMapper.updateById(task);
    }

    private String getFileExtension(String filename) {
        if (filename == null || !filename.contains(".")) {
            return "unknown";
        }
        return filename.substring(filename.lastIndexOf(".") + 1).toLowerCase();
    }
}