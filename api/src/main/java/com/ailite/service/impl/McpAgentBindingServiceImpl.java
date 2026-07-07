package com.ailite.service.impl;

import com.ailite.mapper.McpAgentBindingMapper;
import com.ailite.model.entity.McpAgentBinding;
import com.ailite.service.McpAgentBindingService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
public class McpAgentBindingServiceImpl extends ServiceImpl<McpAgentBindingMapper, McpAgentBinding> implements McpAgentBindingService {

    private final McpAgentBindingMapper bindingMapper;

    @Override
    public List<McpAgentBinding> getByAgentId(Long agentId) {
        return bindingMapper.selectList(
                new LambdaQueryWrapper<McpAgentBinding>()
                        .eq(McpAgentBinding::getAgentId, agentId)
                        .eq(McpAgentBinding::getIsEnabled, 1));
    }

    @Override
    public List<McpAgentBinding> getByInstanceId(Long instanceId) {
        return bindingMapper.selectList(
                new LambdaQueryWrapper<McpAgentBinding>()
                        .eq(McpAgentBinding::getInstanceId, instanceId));
    }

    @Override
    public void bind(Long agentId, Long instanceId, String toolIds) {
        // 检查是否已存在绑定
        McpAgentBinding existing = bindingMapper.selectOne(
                new LambdaQueryWrapper<McpAgentBinding>()
                        .eq(McpAgentBinding::getAgentId, agentId)
                        .eq(McpAgentBinding::getInstanceId, instanceId));
        if (existing != null) {
            existing.setToolIds(toolIds);
            existing.setIsEnabled(1);
            bindingMapper.updateById(existing);
            log.info("更新Agent绑定: agent={}, instance={}", agentId, instanceId);
        } else {
            McpAgentBinding binding = new McpAgentBinding();
            binding.setAgentId(agentId);
            binding.setInstanceId(instanceId);
            binding.setToolIds(toolIds);
            binding.setIsEnabled(1);
            bindingMapper.insert(binding);
            log.info("创建Agent绑定: agent={}, instance={}", agentId, instanceId);
        }
    }

    @Override
    public void unbind(Long bindingId) {
        McpAgentBinding binding = bindingMapper.selectById(bindingId);
        if (binding != null) {
            bindingMapper.deleteById(bindingId);
            log.info("删除Agent绑定: id={}", bindingId);
        }
    }

    @Override
    public void updateBinding(Long id, String toolIds, Integer isEnabled) {
        McpAgentBinding binding = bindingMapper.selectById(id);
        if (binding == null) {
            throw new IllegalArgumentException("绑定关系不存在");
        }
        if (toolIds != null) binding.setToolIds(toolIds);
        if (isEnabled != null) binding.setIsEnabled(isEnabled);
        bindingMapper.updateById(binding);
    }
}
