package com.ailite.config;

import com.fasterxml.jackson.databind.ser.std.ToStringSerializer;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Jackson 配置类
 * 主要功能：将 Long 类型序列化为字符串，避免前端 JavaScript 精度丢失
 *
 * JavaScript Number 类型最大安全整数为 9007199254740991 (约 9 千万亿)
 * 而雪花算法生成的 Long 类型 ID 可能超过此值，导致精度丢失
 * 因此需要将 Long 序列化为字符串传递给前端
 */
@Configuration
public class JacksonConfig {

    @Bean
    public Jackson2ObjectMapperBuilderCustomizer jackson2ObjectMapperBuilderCustomizer() {
        return builder -> {
            // Long 类型序列化为字符串
            builder.serializerByType(Long.class, ToStringSerializer.instance);
            builder.serializerByType(Long.TYPE, ToStringSerializer.instance);
        };
    }
}