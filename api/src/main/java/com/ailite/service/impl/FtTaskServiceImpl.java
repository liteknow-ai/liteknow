package com.ailite.service.impl;

import com.ailite.mapper.FtTaskMapper;
import com.ailite.model.entity.FtTask;
import com.ailite.service.FtTaskService;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import org.springframework.stereotype.Service;

@Service
public class FtTaskServiceImpl extends ServiceImpl<FtTaskMapper, FtTask> implements FtTaskService {
}
