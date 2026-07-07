package com.ailite.mcp.plugin;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.ComponentScan;

@SpringBootApplication
@ComponentScan(basePackages = {"com.ailite.mcp.plugin", "com.ailite.service.client"})
public class McpPluginApplication {
    public static void main(String[] args) {
        SpringApplication.run(McpPluginApplication.class, args);
    }
}
