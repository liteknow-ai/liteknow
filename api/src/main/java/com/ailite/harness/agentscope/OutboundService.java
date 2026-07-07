package com.ailite.harness.agentscope;

import io.agentscope.core.message.AssistantMessage;
import io.agentscope.core.message.Msg;
import io.agentscope.harness.agent.gateway.channel.OutboundAddress;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

/**
 * IM 出站消息服务 — Agent 通过此服务向 IM 渠道主动推送消息。
 * <p>
 * Agent 端通过 OutboundSendTool 调用，经本服务路由到 ChannelManager.deliver()
 * 将消息投递给 IM 用户。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OutboundService {

    private final AgentChannelGateway channelGateway;

    /**
     * 向 IM 渠道发送消息。
     *
     * @param channelId 目标通道 ID（如 agent_42_feishu）
     * @param imUserId  目标 IM 用户 ID
     * @param text      消息文本内容
     * @param markdown  可选 Markdown 内容（部分渠道支持富文本）
     * @return 发送结果
     */
    public Map<String, Object> send(String channelId, String imUserId, String text, String markdown) {
        var channelManager = channelGateway.getChannelManager();
        if (channelManager == null) {
            return Map.of("success", false, "message", "ChannelManager 未初始化");
        }

        var channelOpt = channelManager.getChannel(channelId);
        if (channelOpt.isEmpty()) {
            log.warn("出站消息发送失败: 通道未找到 channelId={}", channelId);
            return Map.of("success", false, "message", "通道未找到: " + channelId);
        }

        try {
            String content = markdown != null && !markdown.isBlank() ? markdown : text;
            Msg message = new AssistantMessage(content);

            OutboundAddress address = OutboundAddress.direct(channelId, imUserId);
            channelManager.deliver(address, List.of(message));

            log.info("出站消息发送成功: channelId={}, imUserId={}, textLen={}",
                    channelId, imUserId, content.length());
            return Map.of("success", true, "message", "发送成功");
        } catch (Exception e) {
            log.error("出站消息发送失败: channelId={}, imUserId={}", channelId, imUserId, e);
            return Map.of("success", false, "message", "发送失败: " + e.getMessage());
        }
    }
}
