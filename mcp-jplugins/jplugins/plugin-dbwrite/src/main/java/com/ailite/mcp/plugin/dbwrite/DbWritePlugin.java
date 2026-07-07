package com.ailite.mcp.plugin.dbwrite;

import com.ailite.mcp.plugin.api.ConfigFieldDef;
import com.ailite.mcp.plugin.api.McpPlugin;
import com.ailite.mcp.plugin.api.Result;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.lang.Nullable;

import java.sql.*;
import java.util.*;

public class DbWritePlugin implements McpPlugin {

    private String jdbcUrl;
    private String username;
    private String password;

    @Override
    public void init(Map<String, String> config) {
        this.jdbcUrl = config.get("jdbc_url");
        this.username = config.get("username");
        this.password = config.get("password");
        String driverClass = config.get("driver_class");
        if (driverClass != null && !driverClass.isBlank()) {
            try {
                Class.forName(driverClass);
            } catch (ClassNotFoundException ignored) {
                // 驱动未在 classpath 中，JDBC 4+ 自动加载不受影响
            }
        }
    }

    private Connection getConnection() throws SQLException {
        if (jdbcUrl == null || jdbcUrl.isBlank()) {
            throw new SQLException("JDBC URL 未配置");
        }
        return DriverManager.getConnection(jdbcUrl, username, password);
    }

    @Tool(description = "执行数据库写入操作（INSERT/UPDATE/DELETE，UPDATE/DELETE 必须包含 WHERE 条件）")
    public Result db_execute(
            @ToolParam(description = "SQL 写入语句") String sql,
            @ToolParam(description = "是否仅预览影响行数而不实际执行") @Nullable Boolean preview) {
        if (sql == null || sql.isBlank()) {
            return Result.error("SQL 语句不能为空");
        }

        String trimmed = sql.trim().toUpperCase();
        boolean isUpdateOrDelete = trimmed.startsWith("UPDATE") || trimmed.startsWith("DELETE");

        if (isUpdateOrDelete && !trimmed.contains("WHERE")) {
            return Result.error("UPDATE/DELETE 语句必须包含 WHERE 条件以防止误操作");
        }

        boolean isPreview = Boolean.TRUE.equals(preview);
        Connection conn = null;
        try {
            conn = getConnection();
            if (isPreview) {
                conn.setAutoCommit(false);
            }

            try (Statement stmt = conn.createStatement()) {
                int affectedRows = stmt.executeUpdate(sql);

                if (isPreview) {
                    conn.rollback();
                    return Result.ok(
                            "预览模式：将影响 " + affectedRows + " 行数据（未实际执行）",
                            Map.of("preview", true, "affectedRows", affectedRows)
                    );
                } else {
                    return Result.ok(
                            "成功执行，影响 " + affectedRows + " 行数据",
                            Map.of("affectedRows", affectedRows)
                    );
                }
            }
        } catch (SQLException e) {
            return Result.error("执行失败: " + e.getMessage());
        } finally {
            if (conn != null) {
                try {
                    if (isPreview) {
                        conn.setAutoCommit(true);
                    }
                    conn.close();
                } catch (SQLException ignored) {
                }
            }
        }
    }

    @Override
    public List<ConfigFieldDef> getConfigSchema() {
        return List.of(
                new ConfigFieldDef("jdbc_url", "JDBC 连接 URL", "string", true, null, "例如 jdbc:mysql://host:3306/db 或 jdbc:postgresql://host:5432/db", null),
                new ConfigFieldDef("username", "数据库用户名", "string", true, null, "数据库用户名", null),
                new ConfigFieldDef("password", "数据库密码", "password", true, null, "数据库密码", null),
                new ConfigFieldDef("driver_class", "JDBC 驱动类", "select", false, "com.mysql.cj.jdbc.Driver", "JDBC 驱动类", List.of(
                        new ConfigFieldDef.Option("MySQL", "com.mysql.cj.jdbc.Driver"),
                        new ConfigFieldDef.Option("PostgreSQL", "org.postgresql.Driver"),
                        new ConfigFieldDef.Option("Oracle", "oracle.jdbc.OracleDriver"),
                        new ConfigFieldDef.Option("SQL Server", "com.microsoft.sqlserver.jdbc.SQLServerDriver"),
                        new ConfigFieldDef.Option("SQLite", "org.sqlite.JDBC"),
                        new ConfigFieldDef.Option("H2", "org.h2.Driver")
                ))
        );
    }
}
