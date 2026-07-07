package com.ailite.service;

import com.ailite.dto.TestConnectionResult;
import com.ailite.model.entity.McpServer;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.IService;

public interface McpServerService extends IService<McpServer> {

    IPage<McpServer> getList(String keyword, String category, String status, Page<McpServer> page);

    McpServer create(McpServer server, Long userId);

    McpServer update(Long id, McpServer server);

    void delete(Long id);

    McpServer getDetail(Long id);

    McpServer testConnection(Long id);

    /**
     * 按配置测试连接（无副作用）：不查 DB 不写库，构造临时 client 测连通性。
     */
    TestConnectionResult testConnectionByConfig(McpServer config);

    int syncTools(Long id);

    /**
     * 根据 launch_type 查找系统预置的宿主服务
     * "python" → source_id="python-host", 其他 → "java-host"
     */
    McpServer findHostByLaunchType(String launchType);
}
