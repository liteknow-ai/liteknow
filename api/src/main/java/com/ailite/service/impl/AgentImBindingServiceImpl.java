package com.ailite.service.impl;

import com.ailite.mapper.AgentImBindingMapper;
import com.ailite.model.entity.AgentImBinding;
import com.ailite.service.AgentImBindingService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Agent-IM 渠道绑定服务实现
 */
@Service
@RequiredArgsConstructor
public class AgentImBindingServiceImpl implements AgentImBindingService {

    private final AgentImBindingMapper bindingMapper;

    @Override
    public List<AgentImBinding> getByAgentId(Long agentId) {
        LambdaQueryWrapper<AgentImBinding> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(AgentImBinding::getAgentId, agentId);
        wrapper.orderByAsc(AgentImBinding::getPlatformType);
        return bindingMapper.selectList(wrapper);
    }

    @Override
    public List<AgentImBinding> getAllEnabledBindings() {
        LambdaQueryWrapper<AgentImBinding> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(AgentImBinding::getEnabled, 1);
        return bindingMapper.selectList(wrapper);
    }

    @Override
    public AgentImBinding getById(Long id) {
        return bindingMapper.selectById(id);
    }

    @Override
    @Transactional
    public void create(AgentImBinding binding) {
        bindingMapper.insert(binding);
    }

    @Override
    @Transactional
    public void update(AgentImBinding binding) {
        bindingMapper.updateById(binding);
    }

    @Override
    @Transactional
    public void delete(Long id) {
        bindingMapper.deleteById(id);
    }

    @Override
    @Transactional
    public void setEnabled(Long id, Integer enabled) {
        AgentImBinding binding = bindingMapper.selectById(id);
        if (binding != null) {
            binding.setEnabled(enabled);
            bindingMapper.updateById(binding);
        }
    }
}
