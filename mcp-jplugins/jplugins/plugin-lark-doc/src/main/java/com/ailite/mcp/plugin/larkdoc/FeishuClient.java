package com.ailite.mcp.plugin.larkdoc;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 飞书 Open API 客户端。
 * <p>
 * 使用 Java 11 HttpClient 直接调用飞书 Open API。
 * 租户令牌通过 auth/v3/tenant_access_token/internal 接口获取，带内存缓存。
 */
class FeishuClient {

    private static final Pattern DOC_URL_PATTERN = Pattern.compile(
            "/(doc|docx|wiki)/([a-zA-Z0-9]+)");

    private final String appId;
    private final String appSecret;
    private final String apiBase;
    private final ObjectMapper mapper = new ObjectMapper();
    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    // 令牌缓存
    private volatile String tenantAccessToken;
    private volatile long tokenExpiryMs;

    private FeishuClient(String appId, String appSecret, String apiBase) {
        this.appId = appId;
        this.appSecret = appSecret;
        this.apiBase = apiBase;
    }

    /** 工厂方法 */
    static FeishuClient create(String appId, String appSecret, String apiBase) {
        return new FeishuClient(appId, appSecret, apiBase);
    }

    // ---- Token ----

    /** 获取租户访问令牌（带缓存和自动刷新） */
    private synchronized String getAccessToken() {
        if (tenantAccessToken != null && System.currentTimeMillis() < tokenExpiryMs) {
            return tenantAccessToken;
        }
        return refreshAccessToken();
    }

    private String refreshAccessToken() {
        try {
            ObjectNode body = mapper.createObjectNode();
            body.put("app_id", appId);
            body.put("app_secret", appSecret);

            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(apiBase + "/open-apis/auth/v3/tenant_access_token/internal"))
                    .header("Content-Type", "application/json; charset=utf-8")
                    .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)))
                    .build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            JsonNode json = mapper.readTree(resp.body());
            int code = json.get("code").asInt();
            if (code != 0) {
                throw new RuntimeException("获取 tenant_access_token 失败: code=" + code
                        + ", msg=" + json.get("msg").asText());
            }
            tenantAccessToken = json.get("tenant_access_token").asText();
            // 提前 60 秒过期，避免边界情况
            tokenExpiryMs = System.currentTimeMillis()
                    + (json.get("expire").asLong(7200) - 60) * 1000;
            return tenantAccessToken;
        } catch (RuntimeException e) {
            throw e;
        } catch (Exception e) {
            throw new RuntimeException("获取飞书 tenant_access_token 失败", e);
        }
    }

    // ---- Document API ----

    /** 创建空文档，返回 {document_id, title, url} */
    JsonNode createDocument(String title) {
        ObjectNode body = mapper.createObjectNode();
        body.put("title", title);
        return post("/open-apis/docx/v1/documents", body)
                .get("document");
    }

    /** 获取文档纯文本内容（Markdown 格式） */
    String getRawContent(String documentId) {
        JsonNode resp = get("/open-apis/docx/v1/documents/" + documentId + "/raw_content");
        return resp.get("content").asText();
    }

    // ---- Block API ----

    /** 获取 page block 的所有子 block */
    ArrayNode getBlockChildren(String documentId, String blockId) {
        ArrayNode all = mapper.createArrayNode();
        try {
            String url = "/open-apis/docx/v1/documents/" + documentId
                    + "/blocks/" + blockId + "/children?page_size=500";
            JsonNode resp = get(url);
            mergeItems(all, resp);
            String pageToken = resp.has("page_token") && !resp.get("page_token").isNull()
                    ? resp.get("page_token").asText() : null;
            boolean hasMore = resp.has("has_more") && resp.get("has_more").asBoolean();
            while (hasMore && pageToken != null) {
                url = "/open-apis/docx/v1/documents/" + documentId
                        + "/blocks/" + blockId + "/children?page_size=500&page_token=" + pageToken;
                JsonNode page = get(url);
                mergeItems(all, page);
                pageToken = page.has("page_token") && !page.get("page_token").isNull()
                        ? page.get("page_token").asText() : null;
                hasMore = page.has("has_more") && page.get("has_more").asBoolean();
            }
        } catch (Exception e) {
            throw new RuntimeException("获取 block children 失败", e);
        }
        return all;
    }

    /** 添加子 block 到指定 block（追加到末尾） */
    void addBlocks(String documentId, String blockId, ArrayNode children) {
        ObjectNode body = mapper.createObjectNode();
        body.set("children", children);
        post("/open-apis/docx/v1/documents/" + documentId
                + "/blocks/" + blockId + "/children", body);
    }

    /** 批量删除子 block */
    void deleteBlocks(String documentId, String blockId, int startIndex, int endIndex) {
        ObjectNode body = mapper.createObjectNode();
        body.put("start_index", startIndex);
        body.put("end_index", endIndex);
        delete("/open-apis/docx/v1/documents/" + documentId
                + "/blocks/" + blockId + "/children/batch_delete", body);
    }

    // ---- URL parsing ----

    /** 从飞书文档 URL 解析出文档 ID（支持 doc/docx/wiki） */
    static ParseResult parseDocUrl(String url) {
        Matcher m = DOC_URL_PATTERN.matcher(url);
        if (!m.find()) {
            throw new IllegalArgumentException("不支持的飞书文档链接格式: " + url);
        }
        String type = m.group(1);
        String token = m.group(2);
        boolean isWiki = "wiki".equals(type);
        return new ParseResult(token, isWiki);
    }

    static final class ParseResult {
        final String token;
        final boolean wiki;

        ParseResult(String token, boolean wiki) {
            this.token = token;
            this.wiki = wiki;
        }
    }

    /** 通过 wiki token 获取真正的 doc token */
    String resolveWikiToken(String wikiToken) {
        JsonNode resp = get("/open-apis/wiki/v2/spaces/get_node_info?token=" + wikiToken);
        return resp.get("node").get("obj_token").asText();
    }

    // ---- HTTP helpers ----

    private JsonNode get(String path) {
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(apiBase + path))
                    .header("Authorization", "Bearer " + getAccessToken())
                    .GET()
                    .build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            return checkResponse(resp.body());
        } catch (Exception e) {
            throw new RuntimeException("GET " + path + " 失败", e);
        }
    }

    private JsonNode post(String path, JsonNode body) {
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(apiBase + path))
                    .header("Authorization", "Bearer " + getAccessToken())
                    .header("Content-Type", "application/json; charset=utf-8")
                    .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)))
                    .build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            return checkResponse(resp.body());
        } catch (Exception e) {
            throw new RuntimeException("POST " + path + " 失败", e);
        }
    }

    private JsonNode delete(String path, JsonNode body) {
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(apiBase + path))
                    .header("Authorization", "Bearer " + getAccessToken())
                    .header("Content-Type", "application/json; charset=utf-8")
                    .method("DELETE", HttpRequest.BodyPublishers.ofString(
                            mapper.writeValueAsString(body)))
                    .build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            return checkResponse(resp.body());
        } catch (Exception e) {
            throw new RuntimeException("DELETE " + path + " 失败", e);
        }
    }

    private JsonNode checkResponse(String responseBody) {
        try {
            JsonNode root = mapper.readTree(responseBody);
            int code = root.get("code").asInt();
            if (code != 0) {
                throw new RuntimeException("飞书 API 错误: code=" + code
                        + ", msg=" + root.get("msg").asText());
            }
            return root.get("data");
        } catch (RuntimeException e) {
            throw e;
        } catch (Exception e) {
            throw new RuntimeException("解析飞书响应失败", e);
        }
    }

    private void mergeItems(ArrayNode target, JsonNode page) {
        if (page.has("items")) {
            for (JsonNode item : page.get("items")) {
                target.add(item);
            }
        }
    }
}
