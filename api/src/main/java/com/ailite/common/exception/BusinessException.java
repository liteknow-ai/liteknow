package com.ailite.common.exception;

import com.ailite.common.ResultCode;

/**
 * 业务异常 - 可预期的业务逻辑错误
 *
 * 适用场景:
 * - 用户操作错误（如参数校验失败、重复操作）
 * - 业务规则违反（如知识库不存在、文档已删除）
 * - 权限不足（如无权访问某资源）
 *
 * 特点:
 * - HTTP 状态码通常为 400/403/404
 * - 错误信息需要展示给用户
 * - 不需要打印完整堆栈（仅记录关键信息）
 *
 * 使用示例:
 * <pre>
 * // 知识库不存在
 * if (kb == null) {
 *     throw new BusinessException(ResultCode.KNOWLEDGE_BASE_NOT_FOUND, "知识库ID: " + kbId);
 * }
 *
 * // 参数校验失败
 * if (StringUtils.isBlank(name)) {
 *     throw new BusinessException(ResultCode.PARAM_MISSING, "缺少参数: name");
 * }
 * </pre>
 */
public class BusinessException extends BaseException {

    /**
     * 构造业务异常 - 使用默认消息
     *
     * @param resultCode 错误码枚举
     */
    public BusinessException(ResultCode resultCode) {
        super(resultCode);
    }

    /**
     * 构造业务异常 - 使用自定义消息
     *
     * @param resultCode 错误码枚举
     * @param message 自定义错误消息（展示给用户）
     */
    public BusinessException(ResultCode resultCode, String message) {
        super(resultCode, message);
    }

    /**
     * 快速构造 - 使用 PARAM_ERROR 错误码
     *
     * @param message 错误消息
     */
    public static BusinessException paramError(String message) {
        return new BusinessException(ResultCode.PARAM_ERROR, message);
    }

    /**
     * 快速构造 - 使用 PARAM_MISSING 错误码
     *
     * @param paramName 缺少的参数名
     */
    public static BusinessException paramMissing(String paramName) {
        return new BusinessException(ResultCode.PARAM_MISSING, "缺少必要参数: " + paramName);
    }

    /**
     * 快速构造 - 使用 NOT_FOUND 错误码
     *
     * @param resourceType 资源类型（如 "知识库"、"文档"）
     * @param resourceId 资源标识
     */
    public static BusinessException notFound(String resourceType, Object resourceId) {
        return new BusinessException(ResultCode.NOT_FOUND,
                resourceType + "不存在: " + resourceId);
    }
}