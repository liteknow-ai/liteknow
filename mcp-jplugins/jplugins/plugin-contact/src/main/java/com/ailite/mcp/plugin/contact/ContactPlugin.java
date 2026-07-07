package com.ailite.mcp.plugin.contact;

import com.ailite.mcp.plugin.api.ConfigFieldDef;
import com.ailite.mcp.plugin.api.McpPlugin;
import com.ailite.mcp.plugin.api.Result;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.lang.Nullable;

import java.util.*;

public class ContactPlugin implements McpPlugin {

    @Tool(description = "搜索联系人（支持 cn/sn/uid 查询）")
    public Result contact_search_user(
            @ToolParam(description = "搜索关键词") String keyword,
            @ToolParam(description = "搜索基路径，为空则搜索全部") @Nullable String searchBase) {
        // TODO: implement
        return Result.error("not implemented");
    }

    @Tool(description = "列出组织部门列表")
    public Result contact_list_departments() {
        // TODO: implement
        return Result.error("not implemented");
    }

    @Override
    public List<ConfigFieldDef> getConfigSchema() {
        return List.of(
                new ConfigFieldDef("ldap_url", "LDAP 服务器地址", "string", true, null, "例如 ldap://ldap.example.com:389", null),
                new ConfigFieldDef("bind_dn", "绑定 DN", "string", true, null, "例如 cn=admin,dc=example,dc=com", null),
                new ConfigFieldDef("bind_password", "绑定密码", "password", true, null, null, null),
                new ConfigFieldDef("search_base", "搜索基路径", "string", true, null, "例如 dc=example,dc=com", null),
                new ConfigFieldDef("search_filter", "搜索过滤器", "string", false, "(objectClass=person)", "LDAP 搜索过滤器", null)
        );
    }
}
