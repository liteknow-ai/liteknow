package com.ailite.service.impl;

import com.ailite.mapper.McpMyToolMapper;
import com.ailite.model.entity.McpMyTool;
import com.ailite.service.McpMyToolService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@RequiredArgsConstructor
public class McpMyToolServiceImpl extends ServiceImpl<McpMyToolMapper, McpMyTool> implements McpMyToolService {

    private final McpMyToolMapper myToolMapper;

    @Override
    public IPage<McpMyTool> getList(Long serverId, String keyword, Page<McpMyTool> page) {
        LambdaQueryWrapper<McpMyTool> wrapper = new LambdaQueryWrapper<>();
        if (serverId != null) {
            wrapper.eq(McpMyTool::getServerId, serverId);
        }
        if (keyword != null && !keyword.isBlank()) {
            wrapper.and(w -> w.like(McpMyTool::getName, keyword)
                    .or().like(McpMyTool::getDescription, keyword));
        }
        wrapper.orderByDesc(McpMyTool::getCreatedAt);
        return myToolMapper.selectPage(page, wrapper);
    }

    @Override
    public List<McpMyTool> getByServerId(Long serverId) {
        return myToolMapper.selectList(
                new LambdaQueryWrapper<McpMyTool>()
                        .eq(McpMyTool::getServerId, serverId)
                        .eq(McpMyTool::getIsEnabled, 1));
    }

    @Override
    public List<McpMyTool> getByInstanceId(Long instanceId) {
        return myToolMapper.selectList(
                new LambdaQueryWrapper<McpMyTool>()
                        .eq(McpMyTool::getInstanceId, instanceId)
                        .eq(McpMyTool::getIsEnabled, 1));
    }

    @Override
    public McpMyTool getDetail(Long id) {
        McpMyTool tool = myToolMapper.selectById(id);
        if (tool == null) {
            throw new IllegalArgumentException("工具不存在");
        }
        return tool;
    }

    @Override
    @Transactional
    public void batchSave(Long serverId, List<McpMyTool> tools) {
        myToolMapper.delete(new LambdaQueryWrapper<McpMyTool>().eq(McpMyTool::getServerId, serverId));
        for (McpMyTool tool : tools) {
            tool.setServerId(serverId);
            myToolMapper.insert(tool);
        }
    }

    @Override
    @Transactional
    public void deleteByInstanceId(Long instanceId) {
        myToolMapper.delete(new LambdaQueryWrapper<McpMyTool>().eq(McpMyTool::getInstanceId, instanceId));
    }
}
