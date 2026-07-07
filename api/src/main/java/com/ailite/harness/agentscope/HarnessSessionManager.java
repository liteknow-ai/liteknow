package com.ailite.harness.agentscope;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import lombok.Getter;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * IM 会话管理器 — 管理 IM 用户与 Agent 的持久化会话。
 * <p>
 * 每条 IM 绑定（channelId × imUserId × agentId）对应一个独立 SessionContext，
 * 用于跟踪会话生命周期，确保长对话的连续性。
 * 会话 TTL = 30 分钟无活动自动清理。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class HarnessSessionManager {

    /** 会话 TTL：30 分钟 */
    private static final Duration SESSION_TTL = Duration.ofMinutes(30);

    /** 清理间隔：5 分钟 */
    private static final long CLEANUP_INTERVAL_SECONDS = 300;

    /** key = channelId:imUserId:agentId → SessionContext */
    private final Map<String, SessionContext> sessions = new ConcurrentHashMap<>();

    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor(
            r -> new Thread(r, "im-session-cleanup"));

    @PostConstruct
    public void init() {
        scheduler.scheduleAtFixedRate(this::cleanupExpiredSessions,
                CLEANUP_INTERVAL_SECONDS, CLEANUP_INTERVAL_SECONDS, TimeUnit.SECONDS);
        log.info("HarnessSessionManager 初始化完成: TTL={}分钟, 清理间隔={}秒",
                SESSION_TTL.toMinutes(), CLEANUP_INTERVAL_SECONDS);
    }

    /**
     * 获取或创建会话上下文。
     * 每次访问更新 lastAccessTime。
     */
    public SessionContext getOrCreateSession(String channelId, String imUserId, Long agentId) {
        String key = sessionKey(channelId, imUserId, agentId);
        return sessions.compute(key, (k, existing) -> {
            if (existing != null) {
                existing.setLastAccessTime(Instant.now());
                log.debug("IM 会话续期: channelId={}, imUserId={}, agentId={}, sessionId={}",
                        channelId, imUserId, agentId, existing.getSessionId());
                return existing;
            }
            SessionContext ctx = SessionContext.create(channelId, imUserId, agentId);
            log.info("IM 会话创建: channelId={}, imUserId={}, agentId={}, sessionId={}",
                    channelId, imUserId, agentId, ctx.getSessionId());
            return ctx;
        });
    }

    /**
     * 获取会话上下文（不创建）。
     */
    public SessionContext getSession(String channelId, String imUserId, Long agentId) {
        return sessions.get(sessionKey(channelId, imUserId, agentId));
    }

    /**
     * 主动结束会话。
     */
    public void endSession(String channelId, String imUserId, Long agentId) {
        String key = sessionKey(channelId, imUserId, agentId);
        SessionContext ctx = sessions.remove(key);
        if (ctx != null) {
            log.info("IM 会话结束: channelId={}, imUserId={}, agentId={}, sessionId={}",
                    channelId, imUserId, agentId, ctx.getSessionId());
        }
    }

    /**
     * 获取当前活跃会话数。
     */
    public int getActiveSessionCount() {
        return sessions.size();
    }

    /**
     * 清理过期会话的定时任务。
     */
    private void cleanupExpiredSessions() {
        Instant deadline = Instant.now().minus(SESSION_TTL);
        int removed = 0;
        var it = sessions.entrySet().iterator();
        while (it.hasNext()) {
            var entry = it.next();
            if (entry.getValue().getLastAccessTime().isBefore(deadline)) {
                var ctx = entry.getValue();
                log.info("IM 会话过期清理: sessionId={}, channelId={}, imUserId={}, agentId={}",
                        ctx.getSessionId(), ctx.getChannelId(), ctx.getImUserId(), ctx.getAgentId());
                it.remove();
                removed++;
            }
        }
        if (removed > 0) {
            log.info("IM 会话清理完成: 已清理 {} 个过期会话, 剩余 {} 个活跃会话",
                    removed, sessions.size());
        }
    }

    private static String sessionKey(String channelId, String imUserId, Long agentId) {
        return channelId + ":" + imUserId + ":" + agentId;
    }

    @PreDestroy
    public void shutdown() {
        scheduler.shutdown();
        try {
            if (!scheduler.awaitTermination(5, TimeUnit.SECONDS)) {
                scheduler.shutdownNow();
            }
        } catch (InterruptedException e) {
            scheduler.shutdownNow();
            Thread.currentThread().interrupt();
        }
        log.info("HarnessSessionManager 已关闭");
    }

    /**
     * IM 会话上下文。
     */
    @Getter
    public static class SessionContext {
        private final String channelId;
        private final String imUserId;
        private final Long agentId;
        private final String sessionId;
        private volatile Instant lastAccessTime;

        private SessionContext(String channelId, String imUserId, Long agentId) {
            this.channelId = channelId;
            this.imUserId = imUserId;
            this.agentId = agentId;
            this.sessionId = "im_" + channelId + "_" + imUserId + "_" + agentId + "_" + System.currentTimeMillis();
            this.lastAccessTime = Instant.now();
        }

        static SessionContext create(String channelId, String imUserId, Long agentId) {
            return new SessionContext(channelId, imUserId, agentId);
        }

        void setLastAccessTime(Instant time) {
            this.lastAccessTime = time;
        }
    }
}
