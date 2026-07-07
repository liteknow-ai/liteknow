package com.ailite.service;

import com.ailite.mapper.AgentSessionMapper;
import com.ailite.model.entity.AgentSession;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * Agent 会话元数据 Service — 历史会话列表。
 * <p>
 * 记录每个 (userId, agentId, sessionId) 的会话信息，
 * 用于前端"历史会话"功能列出用户的历史对话记录。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AgentSessionService extends ServiceImpl<AgentSessionMapper, AgentSession> {

    /**
     * 记录或更新会话（首次调用创建，后续更新 message_count）。
     *
     * @param userId    用户 ID
     * @param agentId   智能体 ID
     * @param sessionId 会话 ID
     * @param input     用户输入（首次用于生成标题）
     */
    public void recordSession(String userId, Long agentId, String sessionId, String input) {
        try {
            AgentSession existing = lambdaQuery()
                    .eq(AgentSession::getUserId, userId)
                    .eq(AgentSession::getAgentId, agentId)
                    .eq(AgentSession::getSessionId, sessionId)
                    .one();

            if (existing != null) {
                // 已有会话：更新消息数 + 时间
                existing.setMessageCount(existing.getMessageCount() + 1);
                updateById(existing);
            } else {
                // 新会话：创建记录，用首条输入作为标题
                AgentSession entity = new AgentSession();
                entity.setUserId(userId);
                entity.setAgentId(agentId);
                entity.setSessionId(sessionId);
                entity.setTitle(input != null && !input.isBlank()
                        ? input.length() > 100 ? input.substring(0, 100) + "..." : input
                        : "新会话");
                entity.setMessageCount(1);
                save(entity);
                log.debug("AgentSession 已创建: userId={}, agentId={}, sessionId={}, title={}",
                        userId, agentId, sessionId, entity.getTitle());
            }
        } catch (Exception e) {
            log.warn("AgentSession 记录失败（不影响主流程）: userId={}, agentId={}, sessionId={}",
                    userId, agentId, sessionId, e);
        }
    }

    /**
     * 分页查询指定用户的会话列表（按更新时间倒序）。
     */
    public IPage<AgentSession> listSessions(String userId, Long agentId, int page, int size) {
        LambdaQueryWrapper<AgentSession> wrapper = new LambdaQueryWrapper<AgentSession>()
                .eq(AgentSession::getUserId, userId)
                .eq(AgentSession::getAgentId, agentId)
                .orderByDesc(AgentSession::getUpdatedAt);
        return page(new Page<>(page, size), wrapper);
    }

    /**
     * 分页查询指定用户的全部会话（不限 agent），用于 dispatch 模式下
     * 在任务列表中展示用户的所有历史任务。
     */
    public IPage<AgentSession> listUserSessions(String userId, int page, int size) {
        LambdaQueryWrapper<AgentSession> wrapper = new LambdaQueryWrapper<AgentSession>()
                .eq(AgentSession::getUserId, userId)
                .orderByDesc(AgentSession::getUpdatedAt);
        return page(new Page<>(page, size), wrapper);
    }

    /**
     * 删除指定会话。
     */
    public boolean deleteSession(String userId, Long agentId, String sessionId) {
        return lambdaUpdate()
                .eq(AgentSession::getUserId, userId)
                .eq(AgentSession::getAgentId, agentId)
                .eq(AgentSession::getSessionId, sessionId)
                .remove();
    }
}
