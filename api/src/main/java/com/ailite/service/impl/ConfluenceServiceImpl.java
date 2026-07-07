package com.ailite.service.impl;

import com.ailite.mapper.KbConfluenceConfigMapper;
import com.ailite.mapper.KbConfluenceSyncRecordMapper;
import com.ailite.mapper.KbDocumentMapper;
import com.ailite.mapper.KbKnowledgeBaseMapper;
import com.ailite.model.entity.KbConfluenceConfig;
import com.ailite.model.entity.KbConfluenceSyncRecord;
import com.ailite.model.entity.KbDocument;
import com.ailite.model.entity.KbKnowledgeBase;
import com.ailite.service.ConfluenceService;
import com.ailite.service.DocumentJobService;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.*;

/**
 * Confluence 知识同步服务 - 从 Confluence Wiki 拉取知识到知识库
 *
 * 功能:
 * 1. 测试 Confluence 连接 (使用 Basic Auth + API Token)
 * 2. 获取空间列表 (space key, name, type)
 * 3. 获取空间内的页面列表
 * 4. 获取页面内容 (HTML 转 纯文本)
 * 5. 同步页面到知识库文档 (自动创建向量化任务)
 *
 * Confluence REST API:
 * - 空间列表: /rest/api/space
 * - 页面列表: /rest/api/content?spaceKey={key}
 * - 页面内容: /rest/api/content/{id}?expand=body.storage
 *
 * 认证方式: Basic Auth (username:apiToken)
 * API Token 获取: https://id.atlassian.com/manage-profile/security/api-tokens
 *
 * @see KbConfluenceConfig Confluence 连接配置实体
 * @see KbConfluenceSyncRecord 同步记录实体
 * @see DocumentJobService 文档处理任务服务
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ConfluenceServiceImpl implements ConfluenceService {

    private final KbConfluenceConfigMapper configMapper;
    private final KbConfluenceSyncRecordMapper syncRecordMapper;
    private final KbKnowledgeBaseMapper knowledgeBaseMapper;
    private final KbDocumentMapper documentMapper;
    private final DocumentJobService documentJobService;

    private final RestTemplate restTemplate = new RestTemplate();

    /**
     * 测试 Confluence 连接是否可用
     *
     * 通过调用 /rest/api/space 接口验证认证信息是否正确
     *
     * @param url Confluence 服务地址 (如 https://company.atlassian.net/wiki)
     * @param username 用户名 (邮箱)
     * @param apiToken API Token (从 Atlassian 账户管理获取)
     * @return true 连接成功，false 连接失败
     */
    @Override
    public boolean testConnection(String url, String username, String apiToken) {
        try {
            String apiUrl = normalizeUrl(url) + "/rest/api/space?limit=1";
            HttpHeaders headers = createAuthHeaders(username, apiToken);
            HttpEntity<String> entity = new HttpEntity<>(headers);

            ResponseEntity<String> response = restTemplate.exchange(
                    apiUrl, HttpMethod.GET, entity, String.class);

            return response.getStatusCode().is2xxSuccessful();
        } catch (Exception e) {
            log.warn("Confluence 连接测试失败: {}", e.getMessage());
            return false;
        }
    }

    /**
     * 获取 Confluence 空间列表
     *
     * 调用 /rest/api/space 接口，返回所有可访问的空间信息
     * 每个空间包含: id, key (唯一标识), name, type
     *
     * @param url Confluence 服务地址
     * @param username 用户名
     * @param apiToken API Token
     * @return 空间信息列表，最多返回 50 个空间
     */
    @Override
    public List<Map<String, Object>> getSpaces(String url, String username, String apiToken) {
        try {
            String apiUrl = normalizeUrl(url) + "/rest/api/space?limit=50&status=current";
            HttpHeaders headers = createAuthHeaders(username, apiToken);
            HttpEntity<String> entity = new HttpEntity<>(headers);

            ResponseEntity<String> response = restTemplate.exchange(
                    apiUrl, HttpMethod.GET, entity, String.class);

            if (!response.getStatusCode().is2xxSuccessful()) {
                return Collections.emptyList();
            }

            JSONObject json = JSON.parseObject(response.getBody());
            JSONArray results = json.getJSONArray("results");

            List<Map<String, Object>> spaces = new ArrayList<>();
            for (int i = 0; i < results.size(); i++) {
                JSONObject space = results.getJSONObject(i);
                Map<String, Object> spaceInfo = new HashMap<>();
                spaceInfo.put("id", space.getString("id"));
                spaceInfo.put("key", space.getString("key"));
                spaceInfo.put("name", space.getString("name"));
                spaceInfo.put("type", space.getString("type"));

                // 获取页面数量
                String expand = space.getString("_expandable");
                if (expand != null && expand.contains("metadata")) {
                    spaceInfo.put("pageCount", 0); // 默认值，实际需要额外请求
                }
                spaces.add(spaceInfo);
            }
            return spaces;
        } catch (Exception e) {
            log.error("获取 Confluence 空间列表失败: {}", e.getMessage());
            return Collections.emptyList();
        }
    }

    /**
     * 获取指定空间的页面列表
     *
     * 调用 /rest/api/content 接口，返回空间内的所有页面
     * 包含页面基本信息: id, title, type, version, updatedAt
     *
     * @param url Confluence 服务地址
     * @param username 用户名
     * @param apiToken API Token
     * @param spaceKey 空间唯一标识 (如 "DEV", "DOC")
     * @param limit 最大返回数量 (默认 100)
     * @return 页面信息列表
     */
    @Override
    public List<Map<String, Object>> getPages(String url, String username, String apiToken,
                                                String spaceKey, int limit) {
        try {
            String apiUrl = normalizeUrl(url) + "/rest/api/content?spaceKey=" + spaceKey +
                    "&limit=" + limit + "&status=current&expand=version";
            HttpHeaders headers = createAuthHeaders(username, apiToken);
            HttpEntity<String> entity = new HttpEntity<>(headers);

            ResponseEntity<String> response = restTemplate.exchange(
                    apiUrl, HttpMethod.GET, entity, String.class);

            if (!response.getStatusCode().is2xxSuccessful()) {
                return Collections.emptyList();
            }

            JSONObject json = JSON.parseObject(response.getBody());
            JSONArray results = json.getJSONArray("results");

            List<Map<String, Object>> pages = new ArrayList<>();
            for (int i = 0; i < results.size(); i++) {
                JSONObject page = results.getJSONObject(i);
                Map<String, Object> pageInfo = new HashMap<>();
                pageInfo.put("id", page.getString("id"));
                pageInfo.put("title", page.getString("title"));
                pageInfo.put("type", page.getString("type"));
                pageInfo.put("spaceKey", spaceKey);

                JSONObject version = page.getJSONObject("version");
                if (version != null) {
                    pageInfo.put("version", version.getInteger("number"));
                    pageInfo.put("updatedAt", version.getString("when"));
                }
                pages.add(pageInfo);
            }
            return pages;
        } catch (Exception e) {
            log.error("获取 Confluence 页面列表失败: {}", e.getMessage());
            return Collections.emptyList();
        }
    }

    /**
     * 获取单个页面的完整内容
     *
     * 调用 /rest/api/content/{id}?expand=body.storage 接口
     * 返回页面标题和内容 (HTML 格式转换为纯文本)
     *
     * 内容转换:
     * - 移除 HTML 标签
     * - 解码 HTML 实体 (&nbsp;, &lt;, &gt;, etc.)
     * - 合并多余空白字符
     *
     * @param url Confluence 服务地址
     * @param username 用户名
     * @param apiToken API Token
     * @param pageId 页面唯一ID
     * @return 页面内容信息 (id, title, content, version, updatedAt)
     */
    @Override
    public Map<String, Object> getPageContent(String url, String username, String apiToken, String pageId) {
        try {
            String apiUrl = normalizeUrl(url) + "/rest/api/content/" + pageId +
                    "?expand=body.storage,version";
            HttpHeaders headers = createAuthHeaders(username, apiToken);
            HttpEntity<String> entity = new HttpEntity<>(headers);

            ResponseEntity<String> response = restTemplate.exchange(
                    apiUrl, HttpMethod.GET, entity, String.class);

            if (!response.getStatusCode().is2xxSuccessful()) {
                return Collections.emptyMap();
            }

            JSONObject json = JSON.parseObject(response.getBody());
            Map<String, Object> contentInfo = new HashMap<>();
            contentInfo.put("id", json.getString("id"));
            contentInfo.put("title", json.getString("title"));
            contentInfo.put("type", json.getString("type"));

            JSONObject body = json.getJSONObject("body");
            if (body != null) {
                JSONObject storage = body.getJSONObject("storage");
                if (storage != null) {
                    String htmlContent = storage.getString("value");
                    contentInfo.put("content", htmlToText(htmlContent));
                }
            }

            JSONObject version = json.getJSONObject("version");
            if (version != null) {
                contentInfo.put("version", version.getInteger("number"));
                contentInfo.put("updatedAt", version.getString("when"));
            }

            return contentInfo;
        } catch (Exception e) {
            log.error("获取 Confluence 页面内容失败: pageId={}, error={}", pageId, e.getMessage());
            return Collections.emptyMap();
        }
    }

    @Override
    public KbConfluenceConfig saveConfig(Long kbId, String url, String username, String apiToken,
                                          String spaceKey, String syncType, boolean autoSync, int syncInterval) {
        // 先删除旧配置
        configMapper.delete(new LambdaQueryWrapper<KbConfluenceConfig>()
                .eq(KbConfluenceConfig::getKnowledgeBaseId, kbId));

        KbConfluenceConfig config = new KbConfluenceConfig();
        config.setKnowledgeBaseId(kbId);
        config.setConfluenceUrl(normalizeUrl(url));
        config.setUsername(username);
        config.setApiToken(apiToken);
        config.setSpaceKey(spaceKey);
        config.setSyncType(syncType);
        config.setAutoSync(autoSync ? 1 : 0);
        config.setSyncIntervalHours(syncInterval);
        config.setIsConnected(1); // 已测试连接成功
        configMapper.insert(config);

        return config;
    }

    @Override
    public KbConfluenceConfig getConfig(Long kbId) {
        return configMapper.selectOne(new LambdaQueryWrapper<KbConfluenceConfig>()
                .eq(KbConfluenceConfig::getKnowledgeBaseId, kbId)
                .last("LIMIT 1"));
    }

    /**
     * 同步 Confluence 页面到知识库 - 核心同步流程
     *
     * 同步步骤:
     * 1. 创建同步记录 (status=syncing)
     * 2. 获取空间内所有页面列表
     * 3. 遍历页面:
     *    - 获取页面内容 (HTML 转 文本)
     *    - 创建文档记录 (source=confluence://spaceKey/pageId)
     *    - 创建向量化任务 (自动排队处理)
     * 4. 更新同步记录状态 (success/failed)
     * 5. 更新知识库文档数统计
     *
     * 文档来源标识:
     * - source 字段格式: "confluence://SPACE_KEY/PAGE_ID"
     * - 用于区分上传文档和同步文档
     * - 删除时可按 source 过滤向量
     *
     * @param kbId 知识库ID
     * @param configId Confluence 配置ID
     * @param syncType 同步类型 ("full" 全量 / "incremental" 增量)
     * @return 同步记录实体 (包含成功/失败统计)
     */
    @Override
    public KbConfluenceSyncRecord syncPages(Long kbId, Long configId, String syncType) {
        KbConfluenceConfig config = configMapper.selectById(configId);
        if (config == null) {
            throw new IllegalArgumentException("Confluence 配置不存在");
        }

        KbKnowledgeBase kb = knowledgeBaseMapper.selectById(kbId);
        if (kb == null) {
            throw new IllegalArgumentException("知识库不存在");
        }

        // 创建同步记录
        KbConfluenceSyncRecord record = new KbConfluenceSyncRecord();
        record.setConfigId(configId);
        record.setKnowledgeBaseId(kbId);
        record.setSpaceKey(config.getSpaceKey());
        record.setSyncType(syncType);
        record.setStatus("syncing");
        record.setStartedAt(LocalDateTime.now());
        syncRecordMapper.insert(record);

        int successCount = 0;
        int failCount = 0;
        StringBuilder errorMsg = new StringBuilder();

        try {
            // 获取页面列表
            List<Map<String, Object>> pages = getPages(
                    config.getConfluenceUrl(),
                    config.getUsername(),
                    config.getApiToken(),
                    config.getSpaceKey(),
                    100
            );

            record.setPageCount(pages.size());

            for (Map<String, Object> page : pages) {
                try {
                    String pageId = (String) page.get("id");
                    String title = (String) page.get("title");

                    // 获取页面内容
                    Map<String, Object> contentInfo = getPageContent(
                            config.getConfluenceUrl(),
                            config.getUsername(),
                            config.getApiToken(),
                            pageId
                    );

                    String content = (String) contentInfo.get("content");
                    if (content == null || content.isBlank()) {
                        content = title; // 无内容时至少保留标题
                    }

                    // 创建文档记录
                    KbDocument doc = new KbDocument();
                    doc.setSpaceId(kbId);
                    doc.setKnowledgeBaseId(kbId);
                    doc.setName(title + ".confluence");
                    doc.setContent(content);
                    doc.setStatus("parsing");
                    doc.setCreatorId(kb.getUserId());
                    doc.setSource("confluence://" + config.getSpaceKey() + "/" + pageId);
                    documentMapper.insert(doc);

                    // 创建向量化任务
                    documentJobService.createJob(doc);

                    successCount++;
                } catch (Exception e) {
                    failCount++;
                    if (errorMsg.length() < 500) {
                        errorMsg.append("页面 ").append(page.get("title")).append(": ")
                                .append(e.getMessage()).append("; ");
                    }
                }
            }

            record.setStatus("success");
            record.setSuccessCount(successCount);
            record.setFailCount(failCount);
            if (errorMsg.length() > 0) {
                record.setErrorMessage(errorMsg.toString());
            }
        } catch (Exception e) {
            record.setStatus("failed");
            record.setErrorMessage("同步失败: " + e.getMessage());
            log.error("Confluence 同步失败: {}", e.getMessage(), e);
        }

        record.setCompletedAt(LocalDateTime.now());
        syncRecordMapper.updateById(record);

        // 更新配置的最后同步时间
        config.setLastSyncAt(System.currentTimeMillis());
        configMapper.updateById(config);

        // 更新知识库文档数
        if (successCount > 0) {
            kb.setDocCount(kb.getDocCount() + successCount);
            knowledgeBaseMapper.updateById(kb);
        }

        return record;
    }

    @Override
    public List<KbConfluenceSyncRecord> getSyncRecords(Long kbId) {
        return syncRecordMapper.selectList(new LambdaQueryWrapper<KbConfluenceSyncRecord>()
                .eq(KbConfluenceSyncRecord::getKnowledgeBaseId, kbId)
                .orderByDesc(KbConfluenceSyncRecord::getCreatedAt)
                .last("LIMIT 20"));
    }

    /**
     * 创建 Basic Auth 认证请求头
     *
     * Confluence API 使用 Basic Auth 认证:
     * - 用户名: Atlassian 账户邮箱
     * - 密码: API Token (不是账户密码)
     *
     * @param username 用户名
     * @param apiToken API Token
     * @return 包含 Authorization 头的 HttpHeaders
     */
    private HttpHeaders createAuthHeaders(String username, String apiToken) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);

        // Basic Auth
        String auth = username + ":" + apiToken;
        String encodedAuth = Base64.getEncoder().encodeToString(auth.getBytes(StandardCharsets.UTF_8));
        headers.set("Authorization", "Basic " + encodedAuth);

        return headers;
    }

    /**
     * 标准化 Confluence URL
     *
     * 处理规则:
     * - 添加 https:// 前缀 (如果缺失)
     * - 移除末尾斜杠
     * - 移除 /wiki 后缀 (Confluence Cloud API 不需要)
     *
     * @param url 原始 URL
     * @return 标准化后的 URL
     */
    private String normalizeUrl(String url) {
        if (url == null) return "";
        url = url.trim();
        if (!url.startsWith("http://") && !url.startsWith("https://")) {
            url = "https://" + url;
        }
        // 移除末尾斜杠
        if (url.endsWith("/")) {
            url = url.substring(0, url.length() - 1);
        }
        // 移除末尾 /wiki (如果有)
        if (url.endsWith("/wiki")) {
            url = url.substring(0, url.length() - 5);
        }
        return url;
    }

    /**
     * HTML 内容转纯文本 - 简化处理
     *
     * 处理步骤:
     * 1. 移除所有 HTML 标签
     * 2. 解码常见 HTML 实体
     * 3. 合并连续空白为单个空格
     *
     * 注意: 这是一个简化实现，复杂 HTML 结构可能处理不完美
     * 生产环境建议使用专门的 HTML 解析库 (如 jsoup)
     *
     * @param html HTML 格式内容
     * @return 纯文本内容
     */
    private String htmlToText(String html) {
        if (html == null) return "";
        // 简单的 HTML 清理：移除标签，保留文本
        String text = html
                .replaceAll("<[^>]+>", "") // 移除 HTML 标签
                .replaceAll("&nbsp;", " ")
                .replaceAll("&lt;", "<")
                .replaceAll("&gt;", ">")
                .replaceAll("&amp;", "&")
                .replaceAll("&quot;", "\"")
                .replaceAll("\\s+", " ") // 合并空白
                .trim();
        return text;
    }
}