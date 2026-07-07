package com.ailite.common;

import org.springframework.beans.BeanUtils;
import org.springframework.beans.BeansException;

import java.beans.PropertyDescriptor;
import java.util.ArrayList;
import java.util.List;

/**
 * Bean 工具类，提供 Spring BeanUtils 的扩展。
 */
public final class BeanUtil {

    private BeanUtil() {}

    /**
     * 拷贝非 null 属性（用于部分更新场景，避免 null 覆盖已有值）。
     */
    public static void copyNonNullProperties(Object source, Object target) throws BeansException {
        BeanUtils.copyProperties(source, target, getNullPropertyNames(source));
    }

    private static String[] getNullPropertyNames(Object source) {
        List<String> nullNames = new ArrayList<>();
        PropertyDescriptor[] pds = BeanUtils.getPropertyDescriptors(source.getClass());
        for (PropertyDescriptor pd : pds) {
            if (pd.getReadMethod() == null || pd.getWriteMethod() == null) {
                continue;
            }
            try {
                Object value = pd.getReadMethod().invoke(source);
                if (value == null) {
                    nullNames.add(pd.getName());
                }
            } catch (Exception e) {
                // 跳过无法读取的属性
            }
        }
        return nullNames.toArray(new String[0]);
    }
}
