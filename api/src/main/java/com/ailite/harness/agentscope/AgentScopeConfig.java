package com.ailite.harness.agentscope;

import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

/**
 * AgentScope 全局配置。
 * <p>
 * 按 (userId, agentId) 隔离的工作区目录，确保多用户数据隔离。
 *
 * <pre>
 * {workspaceDir}/
 * ├── users/{userId}/agents/{agentId}/   # 每用户独立 workspace
 * └── shared/                             # 公共资源
 * </pre>
 */
@Slf4j
@Configuration
public class AgentScopeConfig {

    @Value("${ailite.agentscope.workspace:${user.home}/.liteknow/agentscope}")
    private String workspaceDir;

    // ----- AgentScope 模型默认值（DB 配置缺失时的兜底）-----

    @Value("${ailite.agentscope.model.default:qwen2.5:7b}")
    private String defaultModel;

    @Value("${ailite.agentscope.model.openai-base-url:http://localhost:11434/v1}")
    private String openaiBaseUrl;

    /**
     * Ollama 默认地址；优先从现有 ailite.ollama.host 继承。
     */
    @Value("${ailite.agentscope.model.ollama-base-url:${ailite.ollama.host:http://localhost:11434}}")
    private String ollamaBaseUrl;

    @Value("${ailite.agentscope.model.api-key:EMPTY}")
    private String apiKey;

    /**
     * 模型上下文窗口大小（num_ctx），默认 8192。
     * Ollama 模型的 context window 大小，值越大模型需要更多显存。
     * 实际生效值取决于模型支持的最大上下文长度（如 qwen2.5 支持 32768）。
     */
    @Value("${ailite.agentscope.model.num-ctx:8192}")
    private int numCtx;

    @PostConstruct
    void init() {
        try {
            Path dir = Paths.get(workspaceDir);
            Files.createDirectories(dir);
            log.info("AgentScope 工作区已初始化: {}", dir.toAbsolutePath());
        } catch (Exception e) {
            log.warn("AgentScope 工作区初始化失败: {}", e.getMessage());
        }
    }

    /**
     * 获取指定用户的 Agent 工作区路径。
     * <p>
     * 路径格式: {workspaceDir}/users/{userId}/agents/{agentId}/
     * 确保不同用户的数据完全隔离。
     * <p>
     * 注意：AgentScope 的 {@code IsolationScope.USER} 命名空间机制会在此路径基础上
     * 追加 {@code /{userId}} 作为用户级子目录。如需直接操作文件系统（绕过 AgentScope
     * 命名空间），请使用 {@link #resolveUserWorkspace(Long, Long)}。
     */
    public Path resolveWorkspace(Long userId, Long agentId) {
        Path dir = Paths.get(workspaceDir)
                .resolve("users")
                .resolve(userId != null ? String.valueOf(userId) : "anon")
                .resolve("agents")
                .resolve(String.valueOf(agentId));
        try {
            Files.createDirectories(dir);
        } catch (Exception e) {
            log.warn("用户工作区目录创建失败: {}", dir, e);
        }
        return dir;
    }

    /**
     * 获取指定用户在 AgentScope {@code IsolationScope.USER} 命名空间下的实际路径。
     * <p>
     * 路径格式: {workspaceDir}/users/{userId}/agents/{agentId}/{userId}/
     * <p>
     * AgentScope 使用 {@code IsolationScope.USER} 时，所有文件操作会通过
     * {@code NamespaceFactory} 在相对路径前追加 {@code userId/} 前缀。此方法返回
     * 的就是这个命名空间后的真实目录路径，供直接文件系统操作使用（如模板初始化、
     * 工作区文件列表）。
     */
    public Path resolveUserWorkspace(Long userId, Long agentId) {
        Path agentDir = resolveWorkspace(userId, agentId);
        if (userId != null) {
            Path userDir = agentDir.resolve(String.valueOf(userId));
            try {
                Files.createDirectories(userDir);
            } catch (Exception e) {
                log.warn("用户命名空间目录创建失败: {}", userDir, e);
            }
            return userDir;
        }
        return agentDir;
    }

    /**
     * 获取全局共享工作区路径（公共资源）。
     */
    public Path getSharedPath() {
        Path dir = Paths.get(workspaceDir).resolve("shared");
        try {
            Files.createDirectories(dir);
        } catch (Exception e) {
            log.warn("共享目录创建失败: {}", dir, e);
        }
        return dir;
    }

    public Path getWorkspacePath() {
        return Paths.get(workspaceDir);
    }

    // ----- Model 默认值 getters -----

    public String getDefaultModel() {
        return defaultModel;
    }

    public String getOpenaiBaseUrl() {
        return openaiBaseUrl;
    }

    public String getOllamaBaseUrl() {
        return ollamaBaseUrl;
    }

    public String getApiKey() {
        return apiKey;
    }

    public int getNumCtx() {
        return numCtx;
    }
}
