package com.ailite.service;

import com.ailite.config.XxlJobProperties;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.BodyInserters;
import org.springframework.web.reactive.function.client.WebClient;

/**
 * XXL-Job Admin REST API 客户端。
 * <p>
 * 用于注册、停止、删除定时任务。
 * 未启用时所有方法静默跳过，保证依赖方不受影响。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class XxlJobAdminClient {

    private final XxlJobProperties properties;

    private WebClient webClient;
    private boolean available;

    @PostConstruct
    public void init() {
        available = properties.isEnabled();
        if (!available) {
            log.info("XXL-Job 客户端未启用（ailite.xxl-job.enabled=false），API 调用将被静默跳过");
            return;
        }
        this.webClient = WebClient.builder()
                .baseUrl(properties.getAdminAddresses().split(",")[0].trim())
                .defaultHeader("Content-Type", "application/x-www-form-urlencoded;charset=utf-8")
                .build();
        log.info("XXL-Job Admin 客户端已初始化: adminAddresses={}", properties.getAdminAddresses());
    }

    /**
     * 向 XXL-Job Admin 注册新任务。
     *
     * @param executorHandler 执行器 Bean 名称
     * @param jobDesc         任务描述
     * @param cronExpr        Cron 表达式
     * @param executorParam   执行参数
     * @return XXL-Job 任务 ID
     */
    public Integer addJob(String executorHandler, String jobDesc, String cronExpr, String executorParam) {
        if (!available) return null;

        int jobGroup = queryJobGroup();

        String body = webClient.post()
                .uri("/jobinfo/add")
                .body(BodyInserters.fromFormData("jobGroup", String.valueOf(jobGroup))
                        .with("jobDesc", jobDesc)
                        .with("executorRouteStrategy", "FIRST")
                        .with("cronGen", cronExpr)
                        .with("glueType", "BEAN")
                        .with("executorHandler", executorHandler)
                        .with("executorParam", executorParam != null ? executorParam : "")
                        .with("executorBlockStrategy", "SERIAL_EXECUTION")
                        .with("executorTimeout", "300")
                        .with("executorFailRetryCount", "0")
                        .with("author", "agent")
                        .with("triggerStatus", "1"))
                .retrieve()
                .bodyToMono(String.class)
                .block();

        if (body != null && body.contains("\"code\":200")) {
            try {
                String content = body.replaceAll(".*\"content\":\"?(\\d+)\"?.*", "$1");
                return Integer.parseInt(content);
            } catch (Exception e) {
                log.warn("解析 XXL-Job addJob 响应失败: body={}", body);
            }
        }
        log.warn("XXL-Job addJob 返回异常: body={}", body);
        return null;
    }

    /**
     * 停止 XXL-Job 任务。
     *
     * @param jobId XXL-Job 任务 ID
     */
    public void stopJob(int jobId) {
        if (!available) return;

        webClient.post()
                .uri("/jobinfo/stop")
                .body(BodyInserters.fromFormData("id", String.valueOf(jobId)))
                .retrieve()
                .bodyToMono(String.class)
                .block();
    }

    /**
     * 从 XXL-Job Admin 删除任务。
     *
     * @param jobId XXL-Job 任务 ID
     */
    public void removeJob(int jobId) {
        if (!available) return;

        webClient.post()
                .uri("/jobinfo/remove")
                .body(BodyInserters.fromFormData("id", String.valueOf(jobId)))
                .retrieve()
                .bodyToMono(String.class)
                .block();
    }

    private int queryJobGroup() {
        String appname = properties.getExecutor().getAppname();
        try {
            String body = webClient.post()
                    .uri("/jobgroup/pageList")
                    .body(BodyInserters.fromFormData("start", "0")
                            .with("length", "10")
                            .with("appname", appname))
                    .retrieve()
                    .bodyToMono(String.class)
                    .block();

            if (body != null && body.contains("\"records\"")) {
                String idStr = body.replaceAll(".*\"id\":(\\d+).*", "$1");
                if (idStr.matches("\\d+")) {
                    return Integer.parseInt(idStr);
                }
            }
        } catch (Exception e) {
            log.warn("查询 XXL-Job group 失败, 使用默认 groupId=1: appname={}", appname, e);
        }
        return 1;
    }
}
