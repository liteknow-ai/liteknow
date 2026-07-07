package com.ailite.service.impl;

import com.ailite.mapper.SystemConfigMapper;
import com.ailite.model.entity.SystemConfig;
import com.ailite.service.SystemConfigService;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import org.springframework.stereotype.Service;

@Service
public class SystemConfigServiceImpl extends ServiceImpl<SystemConfigMapper, SystemConfig> implements SystemConfigService {
}
