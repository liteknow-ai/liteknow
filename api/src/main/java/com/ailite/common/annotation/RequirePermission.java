package com.ailite.common.annotation;

import java.lang.annotation.*;

/**
 * 权限码校验注解。
 * 标注在 Controller 方法上，要求当前用户拥有指定的权限码。
 *
 * <pre>{@code
 * // 需要 knowledge 权限
 * @RequirePermission("knowledge")
 *
 * // 需要 kb:create 或 kb:update 任一权限
 * @RequirePermission(value = {"kb:create", "kb:update"}, logical = Logical.OR)
 *
 * // 同时需要 kb:create 和 kb:delete 权限
 * @RequirePermission(value = {"kb:create", "kb:delete"}, logical = Logical.AND)
 * }</pre>
 */
@Target({ElementType.METHOD, ElementType.TYPE})
@Retention(RetentionPolicy.RUNTIME)
@Documented
public @interface RequirePermission {

    /**
     * 需要的权限码列表。
     * 与 sys_permission 表的 code 字段对应。
     */
    String[] value() default {};

    /**
     * 多权限码时的组合逻辑。
     * OR：满足任一即可（默认）
     * AND：需全部满足
     */
    Logical logical() default Logical.OR;

    enum Logical { AND, OR }
}
