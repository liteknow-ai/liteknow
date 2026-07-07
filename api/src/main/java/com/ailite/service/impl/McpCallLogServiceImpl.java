package com.ailite.service.impl;

import com.ailite.mapper.McpCallLogMapper;
import com.ailite.model.entity.McpCallLog;
import com.ailite.service.McpCallLogService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;

@Slf4j
@Service
@RequiredArgsConstructor
public class McpCallLogServiceImpl extends ServiceImpl<McpCallLogMapper, McpCallLog> implements McpCallLogService {

    private final McpCallLogMapper logMapper;

    @Override
    public IPage<McpCallLog> getList(Long serverId, String callerType, String status,
                                      LocalDateTime startTime, LocalDateTime endTime, Page<McpCallLog> page) {
        LambdaQueryWrapper<McpCallLog> wrapper = new LambdaQueryWrapper<>();
        if (serverId != null) {
            wrapper.eq(McpCallLog::getServerId, serverId);
        }
        if (callerType != null && !callerType.isBlank()) {
            wrapper.eq(McpCallLog::getCallerType, callerType);
        }
        if (status != null && !status.isBlank()) {
            wrapper.eq(McpCallLog::getResponseStatus, status);
        }
        if (startTime != null) {
            wrapper.ge(McpCallLog::getRequestTime, startTime);
        }
        if (endTime != null) {
            wrapper.le(McpCallLog::getRequestTime, endTime);
        }
        wrapper.orderByDesc(McpCallLog::getRequestTime);
        return logMapper.selectPage(page, wrapper);
    }

    @Override
    public McpCallLog getDetail(Long id) {
        McpCallLog log = logMapper.selectById(id);
        if (log == null) {
            throw new IllegalArgumentException("调用日志不存在");
        }
        return log;
    }

    @Override
    public Map<String, Object> getStatistic(String timeRange) {
        Map<String, Object> stats = new HashMap<>();

        long totalCalls = logMapper.selectCount(null);
        long successCalls = logMapper.selectCount(
                new LambdaQueryWrapper<McpCallLog>().eq(McpCallLog::getResponseStatus, "success"));
        long errorCalls = logMapper.selectCount(
                new LambdaQueryWrapper<McpCallLog>().eq(McpCallLog::getResponseStatus, "error"));

        stats.put("totalCalls", totalCalls);
        stats.put("successCalls", successCalls);
        stats.put("errorCalls", errorCalls);
        stats.put("successRate", totalCalls > 0 ? (double) successCalls / totalCalls * 100 : 0);
        stats.put("timeRange", timeRange);

        return stats;
    }
}
