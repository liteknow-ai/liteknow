package com.ailite.service;

import com.ailite.model.entity.McpCallLog;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.IService;

import java.time.LocalDateTime;
import java.util.Map;

public interface McpCallLogService extends IService<McpCallLog> {

    IPage<McpCallLog> getList(Long serverId, String callerType, String status,
                               LocalDateTime startTime, LocalDateTime endTime, Page<McpCallLog> page);

    McpCallLog getDetail(Long id);

    Map<String, Object> getStatistic(String timeRange);
}
