package com.ailite.service.impl;

import com.ailite.mapper.AiModelConfigMapper;
import com.ailite.model.entity.AiModelConfig;
import com.ailite.service.ModelConfigService;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import org.springframework.stereotype.Service;

@Service
public class ModelConfigServiceImpl extends ServiceImpl<AiModelConfigMapper, AiModelConfig> implements ModelConfigService {
}