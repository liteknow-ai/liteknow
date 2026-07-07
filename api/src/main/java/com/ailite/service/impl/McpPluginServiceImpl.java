package com.ailite.service.impl;

import com.ailite.mapper.McpPluginMapper;
import com.ailite.model.entity.McpPlugin;
import com.ailite.model.entity.McpPluginInstance;
import com.ailite.service.McpPluginService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class McpPluginServiceImpl extends ServiceImpl<McpPluginMapper, McpPlugin> implements McpPluginService {

    private final McpPluginMapper pluginMapper;

    @Override
    public IPage<McpPlugin> getList(Page<McpPlugin> page) {
        LambdaQueryWrapper<McpPlugin> wrapper = new LambdaQueryWrapper<>();
        wrapper.orderByDesc(McpPlugin::getCreatedAt);
        return pluginMapper.selectPage(page, wrapper);
    }

    @Override
    public McpPlugin getDetail(Long id) {
        McpPlugin plugin = pluginMapper.selectById(id);
        if (plugin == null) {
            throw new IllegalArgumentException("插件不存在");
        }
        return plugin;
    }

    @Override
    public List<McpPlugin> listMarketPlugins() {
        LambdaQueryWrapper<McpPlugin> wrapper = new LambdaQueryWrapper<>();
        wrapper.and(w -> w.eq(McpPlugin::getIsMarket, 1)
                .or().eq(McpPlugin::getCategory, "system"));
        wrapper.orderByAsc(McpPlugin::getId);
        return pluginMapper.selectList(wrapper);
    }

    @Override
    public List<McpPlugin> listEnterprisePlugins() {
        LambdaQueryWrapper<McpPlugin> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(McpPlugin::getIsMarket, 0);
        wrapper.orderByDesc(McpPlugin::getCreatedAt);
        return pluginMapper.selectList(wrapper);
    }

    @Override
    public List<McpPlugin> listInstalled() {
        // 通过 mcp_plugin_instance 表关联查询已安装的插件
        // 有实例记录的插件即为已安装
        return pluginMapper.selectInstalledPlugins();
    }

    @Override
    public McpPlugin findByIdentifier(String identifier) {
        // 先按 ID 查
        try {
            Long id = Long.parseLong(identifier);
            McpPlugin plugin = pluginMapper.selectById(id);
            if (plugin != null) return plugin;
        } catch (NumberFormatException ignored) {
        }
        // 再按 plugin_key 查
        LambdaQueryWrapper<McpPlugin> keyWrapper = new LambdaQueryWrapper<>();
        keyWrapper.eq(McpPlugin::getPluginKey, identifier);
        McpPlugin byKey = pluginMapper.selectOne(keyWrapper);
        if (byKey != null) return byKey;
        // 最后按 name 查
        LambdaQueryWrapper<McpPlugin> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(McpPlugin::getName, identifier);
        return pluginMapper.selectOne(wrapper);
    }

    @Override
    public void saveMarketPlugin(McpPlugin plugin) {
        if (plugin.getId() != null) {
            McpPlugin existing = pluginMapper.selectById(plugin.getId());
            if (existing != null) {
                pluginMapper.updateById(plugin);
                return;
            }
        }
        plugin.setIsMarket(1);
        plugin.setStatus("active");
        pluginMapper.insert(plugin);
    }
}
