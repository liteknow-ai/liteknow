package com.ailite.common;

import com.ailite.common.exception.BaseException;
import com.ailite.common.exception.BusinessException;
import com.ailite.common.exception.ExternalServiceException;
import com.ailite.common.exception.SystemException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;

import java.util.stream.Collectors;

/**
 * 全局异常处理器 - 统一处理所有异常并返回标准化响应
 *
 * 处理策略:
 * 1. 自定义异常（BusinessException, SystemException, ExternalServiceException）:
 *    - 直接使用异常携带的错误码和消息
 *    - 业务异常：打印 warn 级别日志，不打印堆栈
 *    - 系统/外部异常：打印 error 级别日志，包含堆栈
 *
 * 2. 参数校验异常（MethodArgumentNotValidException, ConstraintViolationException）:
 *    - 提取具体的参数错误信息返回给用户
 *    - 使用 PARAM_ERROR 错误码
 *
 * 3. 安全相关异常（BadCredentialsException, AccessDeniedException）:
 *    - 使用对应的安全错误码
 *    - 不暴露敏感信息
 *
 * 4. 其他未处理异常：
 *    - 使用 FAIL/SystemError 错误码
 *    - 打印完整堆栈用于排查
 *    - 对用户展示简化消息
 */
@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    // ========== 自定义异常处理 ==========

    /**
     * 处理业务异常 - 可预期的业务逻辑错误
     *
     * 特点: 不打印完整堆栈，仅记录关键信息
     */
    @ExceptionHandler(BusinessException.class)
    public Result<Void> handleBusinessException(BusinessException e, HttpServletRequest request) {
        String requestInfo = getRequestInfo(request);
        log.warn("[业务异常] {} | 错误码: {} | 消息: {}",
                requestInfo, e.getResultCode().getCode(), e.getUserMessage());
        return Result.fail(e.getResultCode().getCode(), e.getUserMessage());
    }

    /**
     * 处理系统异常 - 不可预期的系统/基础设施错误
     *
     * 特点: 打印完整堆栈用于排查，对用户展示简化消息
     */
    @ExceptionHandler(SystemException.class)
    @ResponseStatus(HttpStatus.INTERNAL_SERVER_ERROR)
    public Result<Void> handleSystemException(SystemException e, HttpServletRequest request) {
        String requestInfo = getRequestInfo(request);
        log.error("[系统异常] {} | 错误码: {} | 消息: {} | 详情: {}",
                requestInfo, e.getResultCode().getCode(), e.getUserMessage(),
                e.getMessage(), e);
        // 系统异常对用户展示简化消息，避免暴露内部细节
        String userMessage = isSensitiveError(e.getResultCode())
                ? "系统繁忙，请稍后重试"
                : e.getUserMessage();
        return Result.fail(e.getResultCode().getCode(), userMessage);
    }

    /**
     * 处理外部服务异常 - 第三方服务调用失败
     *
     * 特点: 记录服务名称和请求标识，便于追踪问题
     */
    @ExceptionHandler(ExternalServiceException.class)
    @ResponseStatus(HttpStatus.INTERNAL_SERVER_ERROR)
    public Result<Void> handleExternalServiceException(ExternalServiceException e, HttpServletRequest request) {
        String requestInfo = getRequestInfo(request);
        String serviceInfo = e.getLogDetail();
        log.error("[外部服务异常] {} | 错误码: {} | 服务详情: {} | 消息: {}",
                requestInfo, e.getResultCode().getCode(), serviceInfo, e.getUserMessage(), e);
        // 外部服务异常对用户展示简化消息
        return Result.fail(e.getResultCode().getCode(),
                "服务暂时不可用，请稍后重试");
    }

    /**
     * 处理异常基类 - 兜底处理
     */
    @ExceptionHandler(BaseException.class)
    @ResponseStatus(HttpStatus.INTERNAL_SERVER_ERROR)
    public Result<Void> handleBaseException(BaseException e, HttpServletRequest request) {
        String requestInfo = getRequestInfo(request);
        log.error("[基础异常] {} | 错误码: {} | 消息: {}",
                requestInfo, e.getResultCode().getCode(), e.getUserMessage(), e);
        return Result.fail(e.getResultCode().getCode(), e.getUserMessage());
    }

    // ========== 参数校验异常处理 ==========

    /**
     * 处理请求体参数校验失败异常
     */
    @ExceptionHandler(MethodArgumentNotValidException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public Result<Void> handleMethodArgumentNotValidException(MethodArgumentNotValidException e,
                                                               HttpServletRequest request) {
        String message = e.getBindingResult().getFieldErrors().stream()
                .map(FieldError::getDefaultMessage)
                .collect(Collectors.joining(", "));
        log.warn("[参数校验失败] {} | 消息: {}", getRequestInfo(request), message);
        return Result.fail(ResultCode.PARAM_ERROR.getCode(), message);
    }

    /**
     * 处理请求参数校验失败异常（@RequestParam/@PathVariable）
     */
    @ExceptionHandler(ConstraintViolationException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public Result<Void> handleConstraintViolationException(ConstraintViolationException e,
                                                           HttpServletRequest request) {
        String message = e.getConstraintViolations().stream()
                .map(ConstraintViolation::getMessage)
                .collect(Collectors.joining(", "));
        log.warn("[参数校验失败] {} | 消息: {}", getRequestInfo(request), message);
        return Result.fail(ResultCode.PARAM_ERROR.getCode(), message);
    }

    // ========== 安全相关异常处理 ==========

    /**
     * 处理认证失败异常（用户名或密码错误）
     */
    @ExceptionHandler(BadCredentialsException.class)
    @ResponseStatus(HttpStatus.UNAUTHORIZED)
    public Result<Void> handleBadCredentialsException(BadCredentialsException e,
                                                      HttpServletRequest request) {
        log.warn("[认证失败] {} | 消息: {}", getRequestInfo(request), e.getMessage());
        return Result.fail(ResultCode.LOGIN_FAIL);
    }

    /**
     * 处理访问拒绝异常（权限不足）
     */
    @ExceptionHandler(AccessDeniedException.class)
    @ResponseStatus(HttpStatus.FORBIDDEN)
    public Result<Void> handleAccessDeniedException(AccessDeniedException e,
                                                    HttpServletRequest request) {
        log.warn("[访问拒绝] {} | 消息: {}", getRequestInfo(request), e.getMessage());
        return Result.fail(ResultCode.ACCESS_DENIED);
    }

    // ========== SSE 流异常处理 ==========

    /**
     * 处理 SSE 流客户端断开异常 — 浏览器刷新/关闭页面时正常发生。
     * 连接已关闭，不返回 Result 响应体（避免 text/event-stream 无转换器的二级错误）。
     */
    @ExceptionHandler(AsyncRequestNotUsableException.class)
    @ResponseStatus(HttpStatus.OK)
    public void handleAsyncRequestNotUsable(AsyncRequestNotUsableException e, HttpServletRequest request) {
        if (log.isDebugEnabled()) {
            log.debug("[SSE客户端断开] {} | 消息: {}", getRequestInfo(request), e.getMessage());
        }
    }

    // ========== 其他异常处理 ==========

    /**
     * 处理非法参数异常
     */
    @ExceptionHandler(IllegalArgumentException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public Result<Void> handleIllegalArgumentException(IllegalArgumentException e,
                                                      HttpServletRequest request) {
        log.warn("[非法参数] {} | 消息: {}", getRequestInfo(request), e.getMessage());
        return Result.fail(ResultCode.PARAM_ERROR.getCode(), e.getMessage());
    }

    /**
     * 处理运行时异常 - 兜底处理未处理的RuntimeException
     */
    @ExceptionHandler(RuntimeException.class)
    @ResponseStatus(HttpStatus.INTERNAL_SERVER_ERROR)
    public Result<Void> handleRuntimeException(RuntimeException e, HttpServletRequest request) {
        log.error("[运行时异常] {} | 消息: {}", getRequestInfo(request), e.getMessage(), e);
        return Result.fail(ResultCode.SYSTEM_ERROR.getCode(),
                "系统繁忙，请稍后重试");
    }

    /**
     * 处理所有其他异常 - 最终兜底
     */
    @ExceptionHandler(Exception.class)
    @ResponseStatus(HttpStatus.INTERNAL_SERVER_ERROR)
    public Result<Void> handleException(Exception e, HttpServletRequest request) {
        log.error("[未知异常] {} | 类型: {} | 消息: {}",
                getRequestInfo(request), e.getClass().getSimpleName(), e.getMessage(), e);
        return Result.fail(ResultCode.SYSTEM_ERROR);
    }

    // ========== 辅助方法 ==========

    /**
     * 获取请求信息（用于日志记录）
     *
     * @param request HTTP请求对象
     * @return 包含方法和URI的请求信息
     */
    private String getRequestInfo(HttpServletRequest request) {
        if (request == null) {
            return "[未知请求]";
        }
        return String.format("[%s %s]", request.getMethod(), request.getRequestURI());
    }

    /**
     * 判断是否为敏感错误（不应向用户暴露详细信息）
     *
     * @param resultCode 错误码
     * @return true 表示敏感错误
     */
    private boolean isSensitiveError(ResultCode resultCode) {
        // 数据库错误、配置错误、网络错误等不应向用户暴露详细信息
        return resultCode == ResultCode.DATABASE_ERROR
                || resultCode == ResultCode.CONFIG_ERROR
                || resultCode == ResultCode.CACHE_ERROR
                || resultCode == ResultCode.NETWORK_ERROR
                || resultCode == ResultCode.SYSTEM_ERROR;
    }
}