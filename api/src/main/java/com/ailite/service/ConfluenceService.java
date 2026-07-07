package com.ailite.service;

import com.ailite.model.entity.KbConfluenceConfig;
import com.ailite.model.entity.KbConfluenceSyncRecord;
import java.util.List;
import java.util.Map;

public interface ConfluenceService {

    /**
     * 测试 Confluence 连接
     */
    boolean testConnection(String url, String username, String apiToken);

    /**
     * 获取 Confluence 空间列表
     */
    List<Map<String, Object>> getSpaces(String url, String username, String apiToken);

    /**
     * 获取空间下的页面列表
     */
    List<Map<String, Object>> getPages(String url, String username, String apiToken, String spaceKey, int limit);

    /**
     * 获取页面内容
     */
    Map<String, Object> getPageContent(String url, String username, String apiToken, String pageId);

    /**
     * 保存连接配置
     */
    KbConfluenceConfig saveConfig(Long kbId, String url, String username, String apiToken, String spaceKey, String syncType, boolean autoSync, int syncInterval);

    /**
     * 获取知识库的 Confluence 配置
     */
    KbConfluenceConfig getConfig(Long kbId);

    /**
     * 同步 Confluence 页面到知识库
     */
    KbConfluenceSyncRecord syncPages(Long kbId, Long configId, String syncType);

    /**
     * 获取同步记录列表
     */
    List<KbConfluenceSyncRecord> getSyncRecords(Long kbId);
}