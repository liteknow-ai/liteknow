package com.ailite.config;

import org.flywaydb.core.Flyway;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;

/**
 * Flyway数据库迁移配置
 *
 * 配置Flyway用于自动管理数据库版本和迁移。
 * 当有新的迁移脚本时，Flyway会在应用启动时自动执行。
 *
 * 迁移脚本位置: src/main/resources/db/migration/
 * 脚本命名规范: V{版本号}__{描述}.sql (例如: V001__add_audit_fields.sql)
 */
@Configuration
public class FlywayConfig {

    @Value("${spring.flyway.enabled:true}")
    private boolean flywayEnabled;

    @Value("${spring.flyway.locations:classpath:db/migration}")
    private String locations;

    @Value("${spring.flyway.baseline-on-migrate:true}")
    private boolean baselineOnMigrate;

    @Value("${spring.flyway.baseline-version:0}")
    private int baselineVersion;

    /**
     * 配置Flyway Bean
     *
     * Flyway会在DataSource初始化后自动执行迁移。
     * 使用baseline-on-migrate确保对已有数据库能够正常升级。
     */
    @Bean
    public Flyway flyway(DataSource dataSource) {
        Flyway flyway = Flyway.configure()
                .dataSource(dataSource)
                .locations(locations)
                .baselineOnMigrate(baselineOnMigrate)
                .baselineVersion(String.valueOf(baselineVersion))
                .validateOnMigrate(false)  // SQLite不支持所有校验
                .outOfOrder(false)  // 严格按版本顺序执行
                .table("flyway_schema_history")  // 迁移记录表名
                .load();

        if (flywayEnabled) {
            flyway.migrate();
        }

        return flyway;
    }
}