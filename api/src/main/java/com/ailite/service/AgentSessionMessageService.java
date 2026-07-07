package com.ailite.service;

import com.ailite.mapper.AgentSessionMessageMapper;
import com.ailite.model.entity.AgentSessionMessage;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * Agent 会话消息 Service — 消息持久化与查询。
 * <p>
 * 每轮对话保存 2 条记录（user + assistant），
 * sequence_number 按偶/奇分配确保顺序正确。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AgentSessionMessageService extends ServiceImpl<AgentSessionMessageMapper, AgentSessionMessage> {

    /**
     * 保存用户消息，自动分配偶数的 sequence_number（0, 2, 4...）。
     */
    public void saveUserMessage(String sessionId, String content) {
        int maxSeq = baseMapper.getMaxSequenceNumber(sessionId);
        int nextSeq = maxSeq + 1;
        if (nextSeq % 2 != 0) nextSeq++; // 确保偶数
        doSave(sessionId, "user", content, nextSeq);
    }

    /**
     * 保存助手消息，自动分配奇数的 sequence_number（1, 3, 5...）。
     */
    public void saveAssistantMessage(String sessionId, String content) {
        int maxSeq = baseMapper.getMaxSequenceNumber(sessionId);
        int nextSeq = maxSeq + 1;
        if (nextSeq % 2 == 0) nextSeq++; // 确保奇数
        doSave(sessionId, "assistant", content, nextSeq);
    }

    /**
     * 查询指定会话的所有消息（按 sequence_number 升序）。
     */
    public List<AgentSessionMessage> listMessages(String sessionId) {
        return lambdaQuery()
                .eq(AgentSessionMessage::getSessionId, sessionId)
                .orderByAsc(AgentSessionMessage::getSequenceNumber)
                .list();
    }

    /**
     * 删除指定会话的所有消息。
     */
    public boolean deleteBySessionId(String sessionId) {
        return lambdaUpdate()
                .eq(AgentSessionMessage::getSessionId, sessionId)
                .remove();
    }

    private void doSave(String sessionId, String role, String content, int sequenceNumber) {
        if (content == null || content.isBlank()) {
            log.debug("跳过空消息的持久化: sessionId={}, role={}", sessionId, role);
            return;
        }
        // TEXT 64KB 保护（MySQL TEXT 上限 65535 字节，按字符保守取 60000）
        String safeContent = content.length() > 60000 ? content.substring(0, 60000) : content;

        AgentSessionMessage msg = new AgentSessionMessage();
        msg.setSessionId(sessionId);
        msg.setRole(role);
        msg.setContent(safeContent);
        msg.setSequenceNumber(sequenceNumber);
        save(msg);
        log.debug("消息已持久化: sessionId={}, role={}, seq={}", sessionId, role, sequenceNumber);
    }
}
