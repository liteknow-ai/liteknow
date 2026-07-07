package com.ailite.service.impl;

import com.ailite.mapper.AiAgentInteractionMapper;
import com.ailite.model.entity.AiAgentInteraction;
import com.ailite.service.AiAgentInteractionService;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AiAgentInteractionServiceImpl extends ServiceImpl<AiAgentInteractionMapper, AiAgentInteraction> implements AiAgentInteractionService {

    private final AiAgentInteractionMapper interactionMapper;

    @Override
    public AiAgentInteraction getByAgentIdAndUserId(Long agentId, Long userId) {
        return interactionMapper.selectByAgentIdAndUserId(agentId, userId);
    }
}
