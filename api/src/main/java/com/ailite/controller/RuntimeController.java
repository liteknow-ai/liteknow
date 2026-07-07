package com.ailite.controller;

import com.ailite.common.Result;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 运行时检测控制器
 *
 * 前端通过此端点检测后端运行模式（本地/远端），
 * 以及发送心跳确认前端在线状态。
 */
@Slf4j
@RestController
@RequestMapping("/api/runtime")
@RequiredArgsConstructor
public class RuntimeController {

    /** 心跳记录：userId → lastHeartbeatAt (epoch millis) */
    private final ConcurrentHashMap<Long, Long> heartbeats = new ConcurrentHashMap<>();

    @Value("${ailite.runtime.mode:remote}")
    private String runtimeMode;

    /**
     * 检测后端运行模式
     */
    @GetMapping("/mode")
    public Result<RuntimeModeVO> getRuntimeMode() {
        return Result.success(new RuntimeModeVO(runtimeMode));
    }

    /**
     * 前端心跳
     */
    @PostMapping("/heartbeat")
    public Result<Void> heartbeat(@RequestParam Long userId) {
        heartbeats.put(userId, System.currentTimeMillis());
        return Result.success();
    }

    /**
     * 检查指定用户的心跳是否超时
     */
    public boolean isHeartbeatExpired(Long userId, long timeoutMs) {
        Long last = heartbeats.get(userId);
        if (last == null) return true;
        return System.currentTimeMillis() - last > timeoutMs;
    }

    public record RuntimeModeVO(String mode) {}
}
