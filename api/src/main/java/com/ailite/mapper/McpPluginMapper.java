package com.ailite.mapper;

import com.ailite.model.entity.McpPlugin;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface McpPluginMapper extends BaseMapper<McpPlugin> {

    /**
     * 查询已安装的插件列表（通过 mcp_plugin_instance 表关联）
     * 有实例记录的插件即为已安装
     */
    @Select("SELECT DISTINCT p.* FROM mcp_plugin p " +
            "INNER JOIN mcp_plugin_instance i ON p.id = i.plugin_id " +
            "ORDER BY p.id ASC")
    List<McpPlugin> selectInstalledPlugins();
}