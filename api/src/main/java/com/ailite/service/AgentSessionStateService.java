package com.ailite.service;

import com.ailite.mapper.AgentSessionStateMapper;
import com.ailite.model.entity.AgentSessionState;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.Set;

/**
 * AgentScope 会话状态 Service。
 * <p>
 * 提供 AgentSessionState 的读写操作，被 MySQLAgentStateStore 调用。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AgentSessionStateService extends ServiceImpl<AgentSessionStateMapper, AgentSessionState> {

    private final AgentSessionStateMapper agentSessionStateMapper;

    /**
     * 根据 userId 和 sessionId 查询记录。
     */
    public AgentSessionState getByUserAndSessionAndKey(String userId, String sessionId, String stateKey) {
        return lambdaQuery()
                .eq(AgentSessionState::getUserId, userId)
                .eq(AgentSessionState::getSessionId, sessionId)
                .eq(AgentSessionState::getStateKey, stateKey)
                .one();
    }

    /**
     * 保存或更新状态值（INSERT ... ON DUPLICATE KEY UPDATE）。
     */
    public boolean saveOrUpdateState(String userId, String sessionId, String stateKey, String stateValue) {
        AgentSessionState existing = getByUserAndSessionAndKey(userId, sessionId, stateKey);
        if (existing != null) {
            existing.setStateValue(stateValue);
            return updateById(existing);
        }
        AgentSessionState entity = new AgentSessionState();
        entity.setUserId(userId);
        entity.setSessionId(sessionId);
        entity.setStateKey(stateKey);
        entity.setStateValue(stateValue);
        return save(entity);
    }

    /**
     * 删除指定 session 的全部状态。
     */
    public boolean deleteByUserAndSession(String userId, String sessionId) {
        return lambdaUpdate()
                .eq(AgentSessionState::getUserId, userId)
                .eq(AgentSessionState::getSessionId, sessionId)
                .remove();
    }

    /**
     * 删除指定 session 的特定 key。
     */
    public boolean deleteByUserAndSessionAndKey(String userId, String sessionId, String stateKey) {
        return lambdaUpdate()
                .eq(AgentSessionState::getUserId, userId)
                .eq(AgentSessionState::getSessionId, sessionId)
                .eq(AgentSessionState::getStateKey, stateKey)
                .remove();
    }

    /**
     * 查询用户的所有 sessionId。
     */
    public Set<String> listSessionIds(String userId) {
        return agentSessionStateMapper.listSessionIdsByUserId(userId);
    }

    /**
     * 检查 session 是否存在。
     */
    public boolean existsByUserAndSession(String userId, String sessionId) {
        return agentSessionStateMapper.countByUserAndSession(userId, sessionId) > 0;
    }
}
