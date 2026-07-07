package com.ailite.mcp.plugin.api;

import java.io.Serializable;

/**
 * 统一的插件返回值封装。
 * <p>
 * 所有插件 {@code @Tool} 方法应返回此对象，替代 {@code Map.of(...)} / {@code Object} 等原始类型。
 * Jackson 自动序列化为 JSON，格式：{"ok": true/false, "message": "...", "data": ...}
 */
public class Result<T> implements Serializable {

    private boolean ok;
    private String message;
    private T data;

    public Result() {}

    private Result(boolean ok, String message, T data) {
        this.ok = ok;
        this.message = message;
        this.data = data;
    }

    public static Result ok() {
        return new Result(true, null, null);
    }

    public static Result ok(Object data) {
        return new Result(true, null, data);
    }

    public static Result ok(String message, Object data) {
        return new Result(true, message, data);
    }

    public static Result error(String message) {
        return new Result(false, message, null);
    }

    public static Result error(String message, Object data) {
        return new Result(false, message, data);
    }

    public boolean isOk() {
        return ok;
    }

    public String getMessage() {
        return message;
    }

    public Object getData() {
        return data;
    }
}
