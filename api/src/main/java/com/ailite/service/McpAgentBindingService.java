package com.ailite.service;

import com.ailite.model.entity.McpAgentBinding;
import com.baomidou.mybatisplus.extension.service.IService;

import java.util.List;

public interface McpAgentBindingService extends IService<McpAgentBinding> {

    List<McpAgentBinding> getByAgentId(Long agentId);

    List<McpAgentBinding> getByInstanceId(Long instanceId);

    void bind(Long agentId, Long instanceId, String toolIds);

    void unbind(Long bindingId);

    void updateBinding(Long id, String toolIds, Integer isEnabled);
}
