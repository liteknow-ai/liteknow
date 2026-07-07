package com.ailite.common;

import lombok.Getter;

/**
 * 统一错误码枚举
 *
 * 分类规则:
 * - 200: 成功
 * - 400-499: 客户端错误（参数、权限、资源不存在）
 * - 500-599: 服务端错误（系统、外部服务）
 * - 1xxx: 认证相关
 * - 2xxx: 参数相关
 * - 3xxx: 业务相关
 * - 5xxx: 系统相关
 * - 6xxx: 外部服务相关
 */
@Getter
public enum ResultCode {

    // ========== 成功状态 200 ==========
    SUCCESS(200, "操作成功"),

    // ========== 客户端错误 4xx ==========
    BAD_REQUEST(400, "请求参数错误"),
    UNAUTHORIZED(401, "未认证，请先登录"),
    TOKEN_INVALID(401, "Token无效或已过期"),
    ACCESS_DENIED(403, "没有访问权限"),
    NOT_FOUND(404, "资源不存在"),

    // ========== 服务端错误 5xx ==========
    FAIL(500, "操作失败"),
    SYSTEM_ERROR(500, "系统内部错误"),
    SERVICE_UNAVAILABLE(503, "服务暂时不可用"),

    // ========== 认证相关 1xxx ==========
    LOGIN_FAIL(1001, "用户名或密码错误"),
    USER_DISABLED(1002, "用户已被禁用"),
    ACCOUNT_LOCKED(1003, "账户已被锁定"),
    PASSWORD_EXPIRED(1004, "密码已过期，请修改密码"),
    TOKEN_EXPIRED(1005, "登录已过期，请重新登录"),

    // ========== 参数相关 2xxx ==========
    PARAM_ERROR(2001, "参数校验失败"),
    PARAM_MISSING(2002, "缺少必要参数"),
    PARAM_TYPE_ERROR(2003, "参数类型错误"),
    PARAM_VALUE_INVALID(2004, "参数值无效"),
    PARAM_FORMAT_ERROR(2005, "参数格式错误"),

    // ========== 业务相关 3xxx ==========
    USER_EXISTS(3001, "用户已存在"),
    USER_NOT_FOUND(3002, "用户不存在"),
    KNOWLEDGE_BASE_NOT_FOUND(3003, "知识库不存在"),
    MODEL_NOT_FOUND(3004, "模型不存在"),
    FILE_UPLOAD_FAIL(3005, "文件上传失败"),
    DOCUMENT_NOT_FOUND(3006, "文档不存在"),
    AGENT_NOT_FOUND(3007, "智能体不存在"),
    PLUGIN_NOT_FOUND(3008, "插件不存在"),
    OPERATION_FORBIDDEN(3009, "操作被禁止"),
    RESOURCE_IN_USE(3010, "资源正在使用中，无法删除"),
    DUPLICATE_NAME(3011, "名称已存在，请使用其他名称"),
    STATUS_INVALID(3012, "状态无效，无法执行操作"),

    // ========== 系统相关 5xxx ==========
    DATABASE_ERROR(5001, "数据库操作失败"),
    CONFIG_ERROR(5002, "配置错误"),
    CACHE_ERROR(5003, "缓存操作失败"),
    THREAD_POOL_ERROR(5004, "线程池处理失败"),
    IO_ERROR(5005, "IO操作失败"),
    NETWORK_ERROR(5006, "网络通信失败"),

    // ========== 外部服务相关 6xxx ==========
    AI_SERVICE_ERROR(6001, "AI服务调用失败"),
    AI_SERVICE_TIMEOUT(6002, "AI服务调用超时"),
    AI_SERVICE_UNAVAILABLE(6003, "AI服务不可用"),
    VECTOR_STORE_ERROR(6004, "向量数据库操作失败"),
    EXTERNAL_SERVICE_ERROR(6005, "外部服务调用失败"),
    MCP_PLUGIN_ERROR(6006, "MCP插件服务调用失败"),
    OCR_SERVICE_ERROR(6007, "OCR服务调用失败"),
    LLM_SERVICE_ERROR(6008, "LLM推理服务调用失败");

    private final int code;
    private final String message;

    ResultCode(int code, String message) {
        this.code = code;
        this.message = message;
    }

    /**
     * 根据错误码查找对应的枚举
     *
     * @param code 错误码
     * @return 对应的枚举，如果不存在返回 FAIL
     */
    public static ResultCode fromCode(int code) {
        for (ResultCode resultCode : values()) {
            if (resultCode.getCode() == code) {
                return resultCode;
            }
        }
        return FAIL;
    }

    /**
     * 判断是否为客户端错误（4xx）
     *
     * @return true 表示客户端错误
     */
    public boolean isClientError() {
        return code >= 400 && code < 500;
    }

    /**
     * 判断是否为服务端错误（5xx）
     *
     * @return true 表示服务端错误
     */
    public boolean isServerError() {
        return code >= 500 && code < 600;
    }
}