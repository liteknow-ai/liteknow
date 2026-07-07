package com.ailite.service;

import com.ailite.model.entity.AiEmployee;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.IService;

public interface AiEmployeeService extends IService<AiEmployee> {

    IPage<AiEmployee> getList(Long userId, Page<AiEmployee> page);

    AiEmployee create(AiEmployee employee, Long userId);

    AiEmployee update(Long id, AiEmployee employee);

    void delete(Long id);

    AiEmployee getDetail(Long id);

    /** 根据唯一标识码查找员工（如 code=DEFAULT 查找默认 Agent） */
    AiEmployee findByCode(String code);
}
