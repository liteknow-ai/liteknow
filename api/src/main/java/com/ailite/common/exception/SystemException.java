package com.ailite.common.exception;

import com.ailite.common.ResultCode;

/**
 * 系统异常 - 不可预期的基础设施错误
 *
 * 适用场景:
 * - 数据库连接失败
 * - 配置错误（如配置文件缺失、配置项无效）
 * - 内存溢出、磁盘空间不足
 * - 线程池满、连接池耗尽
 * - 其他运行环境问题
 *
 * 特点:
 * - HTTP 状态码通常为 500
 * - 错误信息敏感，不应直接展示给用户
 * - 需要打印完整堆栈用于排查
 * - 可能触发告警或通知运维人员
 *
 * 使用示例:
 * <pre>
 * // 数据库连接失败
 * try {
 *     repository.save(entity);
 * } catch (DataAccessException e) {
 *     throw new SystemException(ResultCode.DATABASE_ERROR, "数据库写入失败", e);
 * }
 *
 * // 配置错误
 * if (apiKey == null) {
 *     throw new SystemException(ResultCode.CONFIG_ERROR, "缺少配置: ailite.ai.apiKey");
 * }
 * </pre>
 */
public class SystemException extends BaseException {

    /**
     * 构造系统异常 - 使用默认消息
     *
     * @param resultCode 错误码枚举
     */
    public SystemException(ResultCode resultCode) {
        super(resultCode);
    }

    /**
     * 构造系统异常 - 使用自定义消息
     *
     * @param resultCode 错误码枚举
     * @param message 自定义错误消息（用于日志，不展示给用户）
     */
    public SystemException(ResultCode resultCode, String message) {
        super(resultCode, message);
    }

    /**
     * 构造系统异常 - 包含原因异常
     *
     * @param resultCode 错误码枚举
     * @param message 自定义错误消息
     * @param cause 原因异常（用于追踪问题）
     */
    public SystemException(ResultCode resultCode, String message, Throwable cause) {
        super(resultCode, message, cause);
    }

    /**
     * 快速构造 - 使用 SYSTEM_ERROR 错误码
     *
     * @param message 错误消息
     */
    public static SystemException systemError(String message) {
        return new SystemException(ResultCode.SYSTEM_ERROR, message);
    }

    /**
     * 快速构造 - 使用 SYSTEM_ERROR 错误码，包含原因
     *
     * @param message 错误消息
     * @param cause 原因异常
     */
    public static SystemException systemError(String message, Throwable cause) {
        return new SystemException(ResultCode.SYSTEM_ERROR, message, cause);
    }

    /**
     * 快速构造 - 使用 DATABASE_ERROR 错误码
     *
     * @param message 错误消息
     */
    public static SystemException databaseError(String message) {
        return new SystemException(ResultCode.DATABASE_ERROR, message);
    }

    /**
     * 快速构造 - 使用 DATABASE_ERROR 错误码，包含原因
     *
     * @param operation 数据库操作描述
     * @param cause 原因异常
     */
    public static SystemException databaseError(String operation, Throwable cause) {
        return new SystemException(ResultCode.DATABASE_ERROR,
                "数据库操作失败: " + operation, cause);
    }
}