package com.ailite.service.impl;

import com.ailite.mapper.AiPositionMapper;
import com.ailite.model.entity.AiPosition;
import com.ailite.service.AiPositionService;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AiPositionServiceImpl extends ServiceImpl<AiPositionMapper, AiPosition> implements AiPositionService {
}
