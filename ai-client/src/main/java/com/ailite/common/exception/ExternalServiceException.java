package com.ailite.common.exception;

import com.ailite.common.ResultCode;

/**
 * 外部服务异常 - 第三方服务调用失败
 *
 * 适用场景:
 * - AI 服务调用失败（Python AI Service、Ollama、OpenAI）
 * - 向量数据库连接失败（Milvus、ChromaDB）
 * - MCP 插件服务调用失败
 * - Confluence/Jira 等外部系统同步失败
 * - HTTP API 调用超时、连接拒绝
 *
 * 特点:
 * - HTTP 状态码通常为 500（对用户透明的内部错误）
 * - 错误信息包含服务名称便于定位
 * - 需要记录请求参数和响应状态
 * - 可能触发重试机制或降级策略
 *
 * 使用示例:
 * <pre>
 * // AI 服务调用失败
 * try {
 *     Map<String, Object> result = aiServiceClient.chatJson(query, kbIds);
 * } catch (RestClientException e) {
 *     throw new ExternalServiceException(ResultCode.AI_SERVICE_ERROR,
 *             "RAG问答调用失败", e);
 * }
 *
 * // MCP 插件调用超时
 * if (response.getStatus() == HttpStatus.REQUEST_TIMEOUT) {
 *     throw new ExternalServiceException(ResultCode.AI_SERVICE_ERROR,
 *             "MCP插件[" + pluginName + "]调用超时");
 * }
 * </pre>
 */
public class ExternalServiceException extends BaseException {

    /**
     * 外部服务名称（用于日志和监控）
     */
    private final String serviceName;

    /**
     * 请求标识（用于追踪问题，如请求ID、URL）
     */
    private final String requestIdentifier;

    /**
     * 构造外部服务异常 - 使用默认消息
     *
     * @param resultCode 错误码枚举
     */
    public ExternalServiceException(ResultCode resultCode) {
        super(resultCode);
        this.serviceName = null;
        this.requestIdentifier = null;
    }

    /**
     * 构造外部服务异常 - 使用自定义消息
     *
     * @param resultCode 错误码枚举
     * @param message 自定义错误消息
     */
    public ExternalServiceException(ResultCode resultCode, String message) {
        super(resultCode, message);
        this.serviceName = null;
        this.requestIdentifier = null;
    }

    /**
     * 构造外部服务异常 - 包含服务名称和原因
     *
     * @param resultCode 错误码枚举
     * @param serviceName 服务名称（如 "AI-Service", "Ollama", "Milvus"）
     * @param message 自定义错误消息
     * @param cause 原因异常
     */
    public ExternalServiceException(ResultCode resultCode, String serviceName,
                                    String message, Throwable cause) {
        super(resultCode, message, cause);
        this.serviceName = serviceName;
        this.requestIdentifier = null;
    }

    /**
     * 构造外部服务异常 - 包含完整信息
     *
     * @param resultCode 错误码枚举
     * @param serviceName 服务名称
     * @param requestIdentifier 请求标识（如 URL、请求ID）
     * @param message 自定义错误消息
     * @param cause 原因异常
     */
    public ExternalServiceException(ResultCode resultCode, String serviceName,
                                    String requestIdentifier, String message, Throwable cause) {
        super(resultCode, message, cause);
        this.serviceName = serviceName;
        this.requestIdentifier = requestIdentifier;
    }

    /**
     * 快速构造 - AI 服务调用失败
     *
     * @param operation 操作描述（如 "RAG问答", "向量检索"）
     * @param cause 原因异常
     */
    public static ExternalServiceException aiServiceError(String operation, Throwable cause) {
        return new ExternalServiceException(ResultCode.AI_SERVICE_ERROR,
                "AI-Service", null, operation + "调用失败", cause);
    }

    /**
     * 快速构造 - AI 服务调用失败（带请求标识）
     *
     * @param operation 操作描述
     * @param requestUrl 请求URL
     * @param cause 原因异常
     */
    public static ExternalServiceException aiServiceError(String operation,
                                                          String requestUrl, Throwable cause) {
        return new ExternalServiceException(ResultCode.AI_SERVICE_ERROR,
                "AI-Service", requestUrl, operation + "调用失败", cause);
    }

    /**
     * 快速构造 - MCP 插件服务调用失败
     *
     * @param pluginName 插件名称
     * @param message 错误消息
     */
    public static ExternalServiceException mcpPluginError(String pluginName, String message) {
        return new ExternalServiceException(ResultCode.EXTERNAL_SERVICE_ERROR,
                "MCP-Plugin", pluginName, message, null);
    }

    /**
     * 快速构造 - 向量数据库服务失败
     *
     * @param operation 操作描述（如 "向量检索", "向量入库"）
     * @param cause 原因异常
     */
    public static ExternalServiceException vectorStoreError(String operation, Throwable cause) {
        return new ExternalServiceException(ResultCode.VECTOR_STORE_ERROR,
                "VectorStore", null, operation + "失败", cause);
    }

    /**
     * 获取服务名称
     *
     * @return 服务名称，可能为 null
     */
    public String getServiceName() {
        return serviceName;
    }

    /**
     * 获取请求标识
     *
     * @return 请求标识，可能为 null
     */
    public String getRequestIdentifier() {
        return requestIdentifier;
    }

    /**
     * 获取用于日志记录的详细信息
     *
     * @return 包含服务名称和请求标识的详细信息
     */
    public String getLogDetail() {
        StringBuilder sb = new StringBuilder();
        if (serviceName != null) {
            sb.append("服务: ").append(serviceName);
        }
        if (requestIdentifier != null) {
            if (sb.length() > 0) sb.append(", ");
            sb.append("请求: ").append(requestIdentifier);
        }
        if (sb.length() == 0) {
            sb.append(getUserMessage());
        }
        return sb.toString();
    }
}