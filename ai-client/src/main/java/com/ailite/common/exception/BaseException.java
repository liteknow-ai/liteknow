package com.ailite.common.exception;

import com.ailite.common.ResultCode;
import lombok.Getter;

/**
 * 异常基类 - 所有业务异常的抽象父类
 *
 * 设计原则:
 * 1. 继承 RuntimeException，避免强制 try-catch
 * 2. 携带错误码和错误消息
 * 3. 支持自定义错误消息覆盖默认消息
 *
 * @see BusinessException 业务异常（可预期，用户操作相关）
 * @see SystemException 系统异常（不可预期，基础设施相关）
 * @see ExternalServiceException 外部服务异常（第三方服务调用）
 */
@Getter
public abstract class BaseException extends RuntimeException {

    /**
     * 错误码
     */
    private final ResultCode resultCode;

    /**
     * 详细错误消息（用于日志和调试）
     */
    private final String detailMessage;

    /**
     * 构造异常 - 使用默认消息
     *
     * @param resultCode 错误码枚举
     */
    protected BaseException(ResultCode resultCode) {
        super(resultCode.getMessage());
        this.resultCode = resultCode;
        this.detailMessage = null;
    }

    /**
     * 构造异常 - 使用自定义消息
     *
     * @param resultCode 错误码枚举
     * @param message 自定义错误消息
     */
    protected BaseException(ResultCode resultCode, String message) {
        super(message);
        this.resultCode = resultCode;
        this.detailMessage = message;
    }

    /**
     * 构造异常 - 包含原因异常
     *
     * @param resultCode 错误码枚举
     * @param message 自定义错误消息
     * @param cause 原因异常
     */
    protected BaseException(ResultCode resultCode, String message, Throwable cause) {
        super(message, cause);
        this.resultCode = resultCode;
        this.detailMessage = message;
    }

    /**
     * 获取展示给用户的错误消息
     *
     * @return 用户可见的错误消息
     */
    public String getUserMessage() {
        return detailMessage != null ? detailMessage : resultCode.getMessage();
    }
}