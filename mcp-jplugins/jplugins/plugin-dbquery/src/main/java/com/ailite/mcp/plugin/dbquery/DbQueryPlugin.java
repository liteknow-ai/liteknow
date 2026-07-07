package com.ailite.mcp.plugin.dbquery;

import com.ailite.mcp.plugin.api.ConfigFieldDef;
import com.ailite.mcp.plugin.api.McpPlugin;
import com.ailite.mcp.plugin.api.Result;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.lang.Nullable;

import java.util.*;

public class DbQueryPlugin implements McpPlugin {

    @Tool(description = "执行数据库查询（仅支持 SELECT 语句）")
    public Result db_query(
            @ToolParam(description = "SQL 查询语句") String sql,
            @ToolParam(description = "最大返回行数") @Nullable Integer maxRows,
            @ToolParam(description = "查询超时秒数") @Nullable Integer timeout) {
        // TODO: implement
        return Result.error("not implemented");
    }

    @Override
    public List<ConfigFieldDef> getConfigSchema() {
        return List.of(
                new ConfigFieldDef("jdbc_url", "JDBC 连接 URL", "string", true, null, "例如 jdbc:mysql://host:3306/db 或 jdbc:postgresql://host:5432/db", null),
                new ConfigFieldDef("username", "数据库用户名", "string", true, null, "数据库用户名", null),
                new ConfigFieldDef("password", "数据库密码", "password", true, null, "数据库密码", null),
                new ConfigFieldDef("driver_class", "JDBC 驱动类", "select", false, "com.mysql.cj.jdbc.Driver", "JDBC 驱动类", List.of(
                        new ConfigFieldDef.Option("MySQL", "com.mysql.cj.jdbc.Driver"),
                        new ConfigFieldDef.Option("PostgreSQL", "org.postgresql.Driver")
                ))
        );
    }
}
