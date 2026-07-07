package com.ailite.service.impl;

import com.ailite.mapper.ModelDownloadRegistryMapper;
import com.ailite.model.entity.ModelDownloadRegistry;
import com.ailite.service.ModelDownloadRegistryService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * 可下载模型注册表服务实现
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ModelDownloadRegistryServiceImpl implements ModelDownloadRegistryService {

    private final ModelDownloadRegistryMapper registryMapper;

    @Override
    public List<ModelDownloadRegistry> getEnabledModels() {
        LambdaQueryWrapper<ModelDownloadRegistry> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(ModelDownloadRegistry::getEnabled, true);
        wrapper.orderByAsc(ModelDownloadRegistry::getSortOrder);
        return registryMapper.selectList(wrapper);
    }

    @Override
    public ModelDownloadRegistry getByModelId(String modelId) {
        LambdaQueryWrapper<ModelDownloadRegistry> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(ModelDownloadRegistry::getModelId, modelId);
        return registryMapper.selectOne(wrapper);
    }
}
