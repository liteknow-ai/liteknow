package com.ailite.service;

import com.ailite.model.entity.McpPluginInstance;
import com.baomidou.mybatisplus.extension.service.IService;

import java.util.List;

public interface McpPluginInstanceService extends IService<McpPluginInstance> {

    /**
     * 创建插件实例
     */
    McpPluginInstance create(Long pluginId, String name, String configJson, Long userId);

    /**
     * 更新实例名称和配置
     */
    void update(Long id, String name, String configJson);

    /**
     * 删除实例（级联删除关联的 mcp_server、tools、bindings）
     */
    void delete(Long id);

    /**
     * 查询某个插件的所有实例
     */
    List<McpPluginInstance> getByPluginId(Long pluginId);

    /**
     * 统计某个插件的实例数
     */
    int countByPluginId(Long pluginId);
}
