package com.ailite.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * XXL-Job 配置属性。
 */
@Data
@Component
@ConfigurationProperties(prefix = "ailite.xxl-job")
public class XxlJobProperties {

    /** 总开关，未部署 admin 时可关闭 */
    private boolean enabled = false;

    /** Admin 地址（逗号分隔） */
    private String adminAddresses = "http://localhost:8088/xxl-job-admin";

    /** 通信 Token */
    private String accessToken = "default_token";

    /** 执行器配置 */
    private Executor executor = new Executor();

    @Data
    public static class Executor {
        /** 执行器 AppName */
        private String appname = "ailite-executor";

        /** 执行器端口 */
        private int port = 9999;

        /** 调度日志路径 */
        private String logPath = "./logs/xxl-job/jobhandler/";

        /** 调度日志保留天数 */
        private int logRetentionDays = 30;
    }
}
