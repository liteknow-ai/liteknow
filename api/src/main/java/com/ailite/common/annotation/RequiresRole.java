package com.ailite.common.annotation;

import java.lang.annotation.*;

/**
 * 要求指定角色的注解。
 * 使用方式：@RequiresRole({"admin", "operator"})
 */
@Target({ElementType.METHOD, ElementType.TYPE})
@Retention(RetentionPolicy.RUNTIME)
@Documented
public @interface RequiresRole {
    String[] value() default {};
}
