package com.ailite.service;

import com.ailite.dto.FinetuneTaskDTO;
import com.ailite.model.entity.FtDataset;
import com.ailite.model.entity.FtTask;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

public interface FinetuneService {

    Page<FtDataset> getDatasets(Long userId, int page, int size);

    FtDataset uploadDataset(MultipartFile file, String name, Long userId);

    void deleteDataset(Long id);

    Page<FtTask> getTasks(Long userId, int page, int size);

    FtTask getTask(Long id);

    FtTask createTask(FinetuneTaskDTO dto, Long userId);

    void startTask(Long id);

    void stopTask(Long id);

    void deleteTask(Long id);

    void updateTaskStatus(Long id, Integer status, Integer progress);
}
