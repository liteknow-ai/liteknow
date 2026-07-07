package com.ailite.service.impl;

import com.ailite.mapper.SysLogMapper;
import com.ailite.model.entity.SysLog;
import com.ailite.service.SysLogService;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import org.springframework.stereotype.Service;

@Service
public class SysLogServiceImpl extends ServiceImpl<SysLogMapper, SysLog> implements SysLogService {
}
