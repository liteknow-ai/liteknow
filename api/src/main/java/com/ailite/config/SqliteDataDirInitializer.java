package com.ailite.config;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.io.File;

/**
 * SQLite 数据目录初始化组件
 *
 * SQLite 不会自动创建数据库文件的父目录，而 HikariCP + Flyway 在启动时
 * 需要连接数据库。该组件确保 data/ 目录在 Flyway 使用 DataSource 之前存在。
 * 仅 dev profile（SQLite）生效。
 */
@Slf4j
@Component
@Profile("dev")
public class SqliteDataDirInitializer implements InitializingBean {

    @Value("${spring.datasource.url:}")
    private String jdbcUrl;

    @Override
    public void afterPropertiesSet() {
        if (jdbcUrl != null && jdbcUrl.startsWith("jdbc:sqlite:")) {
            String dbPath = jdbcUrl.substring("jdbc:sqlite:".length());
            File dbFile = new File(dbPath);
            File parentDir = dbFile.getParentFile();
            if (parentDir != null && !parentDir.exists()) {
                log.info("Creating SQLite data directory: {}", parentDir.getAbsolutePath());
                parentDir.mkdirs();
            }
        }
    }
}
