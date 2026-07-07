HTTP 请求插件用于发送 HTTP 请求调用外部 REST API。支持 GET、POST、PUT、DELETE 四种方法，可自定义请求头和超时时间。无需额外配置。

使用方法：调用 http_request 工具，传入 URL、方法、请求头、请求体和超时参数即可发起请求。

典型场景：调用第三方系统 API、触发 Webhook 通知、抓取远程数据、微服务间通信。
