package com.ailite.service;

import com.ailite.model.entity.McpMyTool;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.IService;

import java.util.List;

public interface McpMyToolService extends IService<McpMyTool> {

    IPage<McpMyTool> getList(Long serverId, String keyword, Page<McpMyTool> page);

    List<McpMyTool> getByServerId(Long serverId);

    List<McpMyTool> getByInstanceId(Long instanceId);

    McpMyTool getDetail(Long id);

    void batchSave(Long serverId, List<McpMyTool> tools);

    void deleteByInstanceId(Long instanceId);
}
