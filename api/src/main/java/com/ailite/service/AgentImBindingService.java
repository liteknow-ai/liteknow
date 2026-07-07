package com.ailite.service;

import com.ailite.model.entity.AgentImBinding;

import java.util.List;

/**
 * Agent-IM 渠道绑定服务接口
 */
public interface AgentImBindingService {

    /**
     * 获取指定 Agent 的所有 IM 绑定
     */
    List<AgentImBinding> getByAgentId(Long agentId);

    /**
     * 获取所有启用的绑定（用于 ChannelGateway 注册）
     */
    List<AgentImBinding> getAllEnabledBindings();

    /**
     * 获取指定绑定
     */
    AgentImBinding getById(Long id);

    /**
     * 创建绑定
     */
    void create(AgentImBinding binding);

    /**
     * 更新绑定
     */
    void update(AgentImBinding binding);

    /**
     * 删除绑定（软删除）
     */
    void delete(Long id);

    /**
     * 启用/禁用绑定
     */
    void setEnabled(Long id, Integer enabled);
}
