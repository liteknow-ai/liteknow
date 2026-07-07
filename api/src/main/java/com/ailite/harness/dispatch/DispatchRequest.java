package com.ailite.harness.dispatch;

import java.util.List;

/**
 * 智能路由聊天请求。
 */
public record DispatchRequest(
        String input,
        String sessionId,
        List<String> fileIds,
        String modelConfigId,
        Long forceAgentId,
        Long forceTeamId,
        List<Long> mentionedAgentIds,
        List<Long> mentionedTeamIds
) {}
