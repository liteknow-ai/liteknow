消息通知插件支持通过邮件和企业微信机器人发送消息通知。可配置 SMTP 服务或企微 Webhook 地址，发送自定义内容。

使用方法：配置 SMTP 或 Webhook 信息后，调用 send_notification 工具，选择渠道（email/wework_robot）并传入消息内容即可。

典型场景：系统告警通知、定时报表发送、运维监控提醒、团队消息广播。
