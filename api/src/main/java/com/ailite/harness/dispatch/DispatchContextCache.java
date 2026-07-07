package com.ailite.harness.dispatch;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import jakarta.annotation.PostConstruct;
import lombok.Data;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.LocalDateTime;

/**
 * 会话路由状态缓存 — Caffeine，30min TTL。
 * <p>
 * 核心原则：上岗不退。一旦路由到专家/团队，状态保持 ACTIVE 直到用户手动切换。
 * 状态：DISPATCHING（默认 Agent 主持中） / ACTIVE（专家已上岗）
 */
@Slf4j
@Component
public class DispatchContextCache {

    private Cache<String, DispatchContext> cache;

    @PostConstruct
    public void init() {
        this.cache = Caffeine.newBuilder()
                .expireAfterWrite(Duration.ofMinutes(30))
                .maximumSize(10000)
                .build();
    }

    /**
     * 获取会话的路由上下文。
     */
    public DispatchContext get(String sessionId) {
        return cache.getIfPresent(sessionId);
    }

    /**
     * 设置会话路由上下文。
     */
    public void set(String sessionId, DispatchContext context) {
        cache.put(sessionId, context);
    }

    /**
     * 移除会话路由上下文（用户手动切换时调用）。
     */
    public void remove(String sessionId) {
        cache.invalidate(sessionId);
    }

    /**
     * 判断会话是否已有活跃的专家在岗。
     */
    public boolean isActive(String sessionId) {
        DispatchContext ctx = cache.getIfPresent(sessionId);
        return ctx != null && ctx.getState() == DispatchState.ACTIVE;
    }

    @Data
    public static class DispatchContext {
        /** 会话 ID */
        private String sessionId;
        /** 路由状态 */
        private DispatchState state;
        /** 路由目标类型: agent / team */
        private String targetType;
        /** 路由目标 ID */
        private Long targetId;
        /** 路由目标名称 */
        private String targetName;
        /** 用户是否固定了当前专家 */
        private boolean pinned;
        /** 创建时间 */
        private LocalDateTime createdAt;
    }

    public enum DispatchState {
        /** 默认 Agent 主持中，尚未确定专家 */
        DISPATCHING,
        /** 专家已上岗，持续负责 */
        ACTIVE
    }
}
