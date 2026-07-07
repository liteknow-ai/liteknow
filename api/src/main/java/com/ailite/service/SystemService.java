package com.ailite.service;

import com.ailite.model.vo.DashboardVO;
import com.ailite.model.entity.SysLog;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;

import java.time.LocalDateTime;

public interface SystemService {

    DashboardVO getSystemInfo();

    Page<SysLog> getLogs(int page, int size, Long userId, String operation,
                         LocalDateTime startDate, LocalDateTime endDate);
}
