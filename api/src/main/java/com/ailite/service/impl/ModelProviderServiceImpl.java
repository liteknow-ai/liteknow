package com.ailite.service.impl;

import com.ailite.mapper.ModelProviderMapper;
import com.ailite.model.entity.ModelProvider;
import com.ailite.service.ModelProviderService;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import org.springframework.stereotype.Service;

@Service
public class ModelProviderServiceImpl extends ServiceImpl<ModelProviderMapper, ModelProvider> implements ModelProviderService {
}
