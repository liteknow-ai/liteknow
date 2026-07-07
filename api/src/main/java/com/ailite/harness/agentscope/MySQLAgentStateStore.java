package com.ailite.harness.agentscope;

import com.ailite.service.AgentSessionStateService;
import io.agentscope.core.state.AgentStateStore;
import io.agentscope.core.state.State;
import io.agentscope.core.util.JsonUtils;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * MySQL-backed {@link AgentStateStore} 实现。
 * <p>
 * 通过 {@link AgentSessionStateService} 将 AgentState 持久化到
 * {@code agent_session_state} 表，按 (userId, sessionId, stateKey) 维度存储。
 * 与现有 L1/L2/L3 DB 记忆系统独立。
 * <p>
 * 单例 {@code @Component}，替换 {@link io.agentscope.core.state.InMemoryAgentStateStore}。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class MySQLAgentStateStore implements AgentStateStore {

    /** 匿名用户标记（与 InMemoryAgentStateStore 保持一致） */
    private static final String ANON_USER = "__anon__";

    private final AgentSessionStateService sessionStateService;

    @Override
    public void save(String userId, String sessionId, String key, State value) {
        String json = JsonUtils.getJsonCodec().toJson(value);
        sessionStateService.saveOrUpdateState(normalizeUser(userId), sessionId, key, json);
        log.debug("AgentState 已保存: userId={}, sessionId={}, key={}, size={}b",
                userId, sessionId, key, json.length());
    }

    @Override
    public void save(String userId, String sessionId, String key, List<? extends State> values) {
        // 全量替换（与 InMemoryAgentStateStore 策略一致）
        String json = JsonUtils.getJsonCodec().toJson(values);
        sessionStateService.saveOrUpdateState(normalizeUser(userId), sessionId, key, json);
        log.debug("AgentState list 已保存: userId={}, sessionId={}, key={}, size={}, jsonLen={}b",
                userId, sessionId, key, values.size(), json.length());
    }

    @Override
    public <T extends State> Optional<T> get(String userId, String sessionId, String key, Class<T> type) {
        String normalizedUser = normalizeUser(userId);
        var entity = sessionStateService.getByUserAndSessionAndKey(normalizedUser, sessionId, key);
        if (entity == null) {
            return Optional.empty();
        }
        try {
            T value = JsonUtils.getJsonCodec().fromJson(entity.getStateValue(), type);
            return Optional.ofNullable(value);
        } catch (Exception e) {
            log.error("AgentState 反序列化失败: userId={}, sessionId={}, key={}",
                    userId, sessionId, key, e);
            return Optional.empty();
        }
    }

    @Override
    public <T extends State> List<T> getList(String userId, String sessionId, String key, Class<T> itemType) {
        String normalizedUser = normalizeUser(userId);
        var entity = sessionStateService.getByUserAndSessionAndKey(normalizedUser, sessionId, key);
        if (entity == null) {
            return List.of();
        }
        try {
            // state_value 是 JSON array → 反序列化为 List
            var list = JsonUtils.getJsonCodec().fromJson(entity.getStateValue(), List.class);
            if (list == null) {
                return List.of();
            }
            List<T> result = new ArrayList<>(list.size());
            for (Object item : list) {
                T converted = JsonUtils.getJsonCodec().convertValue(item, itemType);
                if (converted != null) {
                    result.add(converted);
                }
            }
            return result;
        } catch (Exception e) {
            log.error("AgentState list 反序列化失败: userId={}, sessionId={}, key={}",
                    userId, sessionId, key, e);
            return List.of();
        }
    }

    @Override
    public boolean exists(String userId, String sessionId) {
        return sessionStateService.existsByUserAndSession(normalizeUser(userId), sessionId);
    }

    @Override
    public void delete(String userId, String sessionId) {
        sessionStateService.deleteByUserAndSession(normalizeUser(userId), sessionId);
        log.debug("AgentState 已删除: userId={}, sessionId={}", userId, sessionId);
    }

    @Override
    public void delete(String userId, String sessionId, String key) {
        sessionStateService.deleteByUserAndSessionAndKey(normalizeUser(userId), sessionId, key);
        log.debug("AgentState key 已删除: userId={}, sessionId={}, key={}", userId, sessionId, key);
    }

    @Override
    public Set<String> listSessionIds(String userId) {
        return sessionStateService.listSessionIds(normalizeUser(userId));
    }

    /**
     * null / blank userId → "__anon__"（与 AgentScope 内部约定一致）。
     */
    private static String normalizeUser(String userId) {
        return userId == null || userId.isBlank() ? ANON_USER : userId;
    }
}
