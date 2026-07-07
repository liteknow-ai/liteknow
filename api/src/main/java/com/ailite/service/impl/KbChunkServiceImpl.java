package com.ailite.service.impl;

import com.ailite.mapper.KbChunkMapper;
import com.ailite.model.entity.KbChunk;
import com.ailite.service.KbChunkService;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import org.springframework.stereotype.Service;

@Service
public class KbChunkServiceImpl extends ServiceImpl<KbChunkMapper, KbChunk> implements KbChunkService {
}
