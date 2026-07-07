package com.ailite;

import org.springframework.boot.test.autoconfigure.web.servlet.MockMvcBuilderCustomizer;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;

import java.nio.charset.StandardCharsets;

@TestConfiguration
public class TestMockMvcConfig {

    @Bean
    public MockMvcBuilderCustomizer utf8MockMvcBuilderCustomizer() {
        return builder -> builder.defaultResponseCharacterEncoding(StandardCharsets.UTF_8);
    }
}
