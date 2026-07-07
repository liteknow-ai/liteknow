package com.ailite.harness.tools;

import com.ailite.harness.agentscope.OutboundService;
import io.agentscope.core.tool.Tool;
import io.agentscope.core.tool.ToolParam;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.Map;

/**
 * agent.core.outbound.send — 向 IM 渠道主动推送消息。
 * <p>
 * Agent 可通过此工具主动向 IM 用户发送消息（如任务完成通知、审批提醒等）。
 * 参考 PAW 的 outbound_send 工具实现。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class OutboundSendTool {

    private final OutboundService outboundService;

    @Tool(
            name = "outbound_send",
            description = "向 IM 渠道主动推送消息，可用于发送通知、提醒、任务完成状态等")
    public String outboundSend(
            @ToolParam(name = "channelId", description = "目标 IM 通道 ID，格式为 agent_{agentId}_{platformType}，如 agent_42_feishu") String channelId,
            @ToolParam(name = "imUserId", description = "目标 IM 用户的 ID（平台侧用户 ID）") String imUserId,
            @ToolParam(name = "text", description = "消息文本内容（纯文本，支持换行）") String text,
            @ToolParam(name = "markdown", description = "可选 Markdown 格式内容（部分渠道支持富文本渲染），不传则使用 text") String markdown) {

        log.info("Agent 调用 outbound_send: channelId={}, imUserId={}, textLen={}",
                channelId, imUserId, text != null ? text.length() : 0);

        Map<String, Object> result = outboundService.send(channelId, imUserId, text, markdown);
        boolean success = (boolean) result.getOrDefault("success", false);
        String message = (String) result.getOrDefault("message", "");

        if (success) {
            return "消息发送成功: " + message;
        } else {
            return "消息发送失败: " + message;
        }
    }
}
