package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.exception.BusinessException;
import com.ailite.harness.agentscope.AgentChannelGateway;
import com.ailite.model.entity.AgentImBinding;
import com.ailite.service.AgentImBindingService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Agent-IM 渠道绑定控制器
 *
 * Agent settings 页面中配置 IM 渠道的 REST API。
 * 每个 Agent 可绑定多个 IM 平台（飞书/钉钉/企微），每个绑定有独立的 appId+secret。
 */
@RestController
@RequestMapping("/ai/agent/{agentId}/im-bindings")
@RequiredArgsConstructor
@RequirePermission("sys:config")
public class AgentImBindingController {

    private final AgentImBindingService bindingService;
    private final AgentChannelGateway channelGateway;

    /**
     * 查询 Agent 的所有 IM 绑定
     */
    @GetMapping
    public Result<List<AgentImBinding>> list(@PathVariable Long agentId) {
        return Result.success(bindingService.getByAgentId(agentId));
    }

    /**
     * 获取指定绑定
     */
    @GetMapping("/{id}")
    public Result<AgentImBinding> get(@PathVariable Long agentId, @PathVariable Long id) {
        AgentImBinding binding = bindingService.getById(id);
        if (binding == null || !binding.getAgentId().equals(agentId)) {
            throw BusinessException.notFound("IM 绑定", id);
        }
        return Result.success(binding);
    }

    /**
     * 创建 IM 绑定
     */
    @PostMapping
    @OperationLog("创建 Agent IM 绑定")
    public Result<Void> create(@PathVariable Long agentId, @RequestBody AgentImBinding binding) {
        binding.setId(null);
        binding.setAgentId(agentId);
        bindingService.create(binding);
        channelGateway.refreshChannels();
        return Result.success();
    }

    /**
     * 更新 IM 绑定
     */
    @PutMapping("/{id}")
    @OperationLog("更新 Agent IM 绑定")
    public Result<Void> update(@PathVariable Long agentId, @PathVariable Long id,
                               @RequestBody AgentImBinding binding) {
        AgentImBinding existing = bindingService.getById(id);
        if (existing == null || !existing.getAgentId().equals(agentId)) {
            throw BusinessException.notFound("IM 绑定", id);
        }
        binding.setId(id);
        binding.setAgentId(agentId);
        bindingService.update(binding);
        channelGateway.refreshChannels();
        return Result.success();
    }

    /**
     * 删除 IM 绑定
     */
    @DeleteMapping("/{id}")
    @OperationLog("删除 Agent IM 绑定")
    public Result<Void> delete(@PathVariable Long agentId, @PathVariable Long id) {
        AgentImBinding existing = bindingService.getById(id);
        if (existing == null || !existing.getAgentId().equals(agentId)) {
            throw BusinessException.notFound("IM 绑定", id);
        }
        bindingService.delete(id);
        channelGateway.refreshChannels();
        return Result.success();
    }

    /**
     * 启用/禁用绑定
     */
    @PutMapping("/{id}/enabled")
    @OperationLog("更新 Agent IM 绑定状态")
    public Result<Void> setEnabled(@PathVariable Long agentId, @PathVariable Long id,
                                   @RequestParam Integer enabled) {
        AgentImBinding existing = bindingService.getById(id);
        if (existing == null || !existing.getAgentId().equals(agentId)) {
            throw BusinessException.notFound("IM 绑定", id);
        }
        bindingService.setEnabled(id, enabled);
        channelGateway.refreshChannels();
        return Result.success();
    }
}
