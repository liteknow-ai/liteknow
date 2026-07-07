package com.ailite.service;

import com.ailite.model.entity.AiAgentInteraction;
import com.baomidou.mybatisplus.extension.service.IService;

public interface AiAgentInteractionService extends IService<AiAgentInteraction> {

    /**
     * 查询用户与指定智能体的交互记录
     */
    AiAgentInteraction getByAgentIdAndUserId(Long agentId, Long userId);
}
