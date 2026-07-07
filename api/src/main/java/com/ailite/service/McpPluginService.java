package com.ailite.service;

import com.ailite.model.entity.McpPlugin;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.IService;

import java.util.List;

public interface McpPluginService extends IService<McpPlugin> {

    IPage<McpPlugin> getList(Page<McpPlugin> page);

    McpPlugin getDetail(Long id);

    /**
     * 获取插件市场列表（is_market = 1，官网市场插件）
     */
    List<McpPlugin> listMarketPlugins();

    /**
     * 获取企业自建插件列表（is_market = 0）
     */
    List<McpPlugin> listEnterprisePlugins();

    /**
     * 获取已安装的插件列表（通过 mcp_plugin_instance 表关联查询）
     * 有实例记录的插件即为已安装
     */
    List<McpPlugin> listInstalled();

    /**
     * 根据 pluginId 字符串标识查找插件（兼容 id 和 name）
     */
    McpPlugin findByIdentifier(String identifier);

    /**
     * 创建或更新市场插件元数据
     */
    void saveMarketPlugin(McpPlugin plugin);
}