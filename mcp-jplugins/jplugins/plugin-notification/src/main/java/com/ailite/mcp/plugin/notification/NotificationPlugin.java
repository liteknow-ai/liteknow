package com.ailite.mcp.plugin.notification;

import com.ailite.mcp.plugin.api.ConfigFieldDef;
import com.ailite.mcp.plugin.api.McpPlugin;
import com.ailite.mcp.plugin.api.Result;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;

import java.util.*;

public class NotificationPlugin implements McpPlugin {

    @Tool(description = "发送消息通知（邮件/企微机器人）")
    public Result send_notification(
            @ToolParam(description = "通知渠道：email / wework_robot") String channel,
            @ToolParam(description = "通知内容，根据渠道不同格式不同") Map<String, Object> payload) {
        // TODO: implement
        return Result.error("not implemented");
    }

    @Override
    public List<ConfigFieldDef> getConfigSchema() {
        return List.of(
            new ConfigFieldDef("webhook_url", "企微机器人 Webhook URL", "string", false, null, "企业微信机器人 Webhook 地址，用于发送消息通知", null),
            new ConfigFieldDef("smtp_host", "SMTP 服务器", "string", false, null, "例如 smtp.exmail.qq.com", null),
            new ConfigFieldDef("smtp_port", "SMTP 端口", "string", false, "465", "SSL 端口 465，TLS 端口 587", null),
            new ConfigFieldDef("smtp_username", "SMTP 用户名", "string", false, null, "发件邮箱地址", null),
            new ConfigFieldDef("smtp_password", "SMTP 密码", "password", false, null, "邮箱登录密码或授权码", null),
            new ConfigFieldDef("smtp_from", "发件人地址", "string", false, null, "发件人邮箱地址，默认与 SMTP 用户名相同", null)
        );
    }
}
