package com.ailite.service.impl;

import com.ailite.mapper.KbPermissionMapper;
import com.ailite.model.entity.KbPermission;
import com.ailite.service.KbPermissionService;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import org.springframework.stereotype.Service;

@Service
public class KbPermissionServiceImpl extends ServiceImpl<KbPermissionMapper, KbPermission> implements KbPermissionService {
}
