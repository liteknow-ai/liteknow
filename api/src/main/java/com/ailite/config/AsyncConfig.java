package com.ailite.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import java.util.concurrent.ThreadPoolExecutor;

/**
 * 异步任务线程池配置
 *
 * 用于文档处理等耗时任务的异步执行，避免阻塞主调度线程。
 * 核心原则：调度器只负责任务分发，不执行具体业务逻辑。
 */
@Configuration
@EnableAsync(proxyTargetClass = true)
public class AsyncConfig {

    /**
     * 文档处理专用线程池
     *
     * 独立于调度器线程，确保 pipeline.process() 的长时间运行（如等待AI服务回调）
     * 不会阻塞定时任务调度。
     *
     * 配置说明：
     * - corePoolSize=3: 同时最多处理3个文档（与 ailite.job.batch-size 默认值匹配）
     * - maxPoolSize=5: 突发时最多5个并发
     * - queueCapacity=10: 队列缓冲
     * - AbortPolicy: 队列满时直接抛异常，调度层捕获后保持job为pending状态等待下次轮询
     */
    @Bean("documentProcessingExecutor")
    public ThreadPoolTaskExecutor documentProcessingExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(3);
        executor.setMaxPoolSize(5);
        executor.setQueueCapacity(10);
        executor.setThreadNamePrefix("doc-process-");
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.AbortPolicy());
        executor.setWaitForTasksToCompleteOnShutdown(true);
        executor.setAwaitTerminationSeconds(60);
        executor.initialize();
        return executor;
    }

    /**
     * 自动化工作流执行线程池
     *
     * 独立于文档处理线程池，避免工作流执行阻塞文档处理或其他异步任务。
     * 同时最多执行 4 个工作流，超出队列等待。
     */
    @Bean("workflowExecutor")
    public ThreadPoolTaskExecutor workflowExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(2);
        executor.setMaxPoolSize(4);
        executor.setQueueCapacity(20);
        executor.setThreadNamePrefix("workflow-exec-");
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.CallerRunsPolicy());
        executor.setWaitForTasksToCompleteOnShutdown(true);
        executor.setAwaitTerminationSeconds(30);
        executor.initialize();
        return executor;
    }
}
