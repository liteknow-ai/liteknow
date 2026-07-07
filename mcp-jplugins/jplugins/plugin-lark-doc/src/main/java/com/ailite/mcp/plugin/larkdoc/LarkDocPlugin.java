package com.ailite.mcp.plugin.larkdoc;

import com.ailite.mcp.plugin.api.ConfigFieldDef;
import com.ailite.mcp.plugin.api.McpPlugin;
import com.ailite.mcp.plugin.api.Result;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.lang.Nullable;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 飞书文档插件 — 创建、获取、更新飞书云文档。
 * <p>
 * 通过飞书 Open API 操作文档，内容支持 Markdown 格式。
 */
public class LarkDocPlugin implements McpPlugin {

    private String appId;
    private String appSecret;
    private String apiBase;
    private final ObjectMapper mapper = new ObjectMapper();

    @Override
    public void init(Map<String, String> config) {
        this.appId = config.get("app_id");
        this.appSecret = config.get("app_secret");
        this.apiBase = config.getOrDefault("api_base_url", "https://open.feishu.cn");
    }

    @Override
    public List<ConfigFieldDef> getConfigSchema() {
        return List.of(
                new ConfigFieldDef("app_id", "App ID", "string", true,
                        null, "飞书开放平台应用的 App ID", null),
                new ConfigFieldDef("app_secret", "App Secret", "password", true,
                        null, "飞书开放平台应用的 App Secret", null),
                new ConfigFieldDef("api_base_url", "API 地址", "string", false,
                        "https://open.feishu.cn",
                        "飞书 Open API 基础地址，国内飞书用 https://open.feishu.cn，国际 Lark 用 https://open.larkoffice.com",
                        null)
        );
    }

    @Tool(description = "创建飞书云文档，支持 Markdown 格式内容。返回文档标题、URL、文档ID")
    public Result create_feishu_doc(
            @ToolParam(description = "云文档标题") String title,
            @ToolParam(description = "Markdown 格式的云文档内容，使用清晰的标题层级、表格等保障内容美观，字数在8000以内") String content)
            throws Exception {

        if (title == null || title.isBlank()) {
            return Result.error("文档标题不能为空");
        }
        if (content == null || content.isBlank()) {
            return Result.error("文档内容不能为空");
        }

        FeishuClient client = buildClient();

        // 1. 创建空文档
        JsonNode doc = client.createDocument(title);
        String docId = doc.get("document_id").asText();
        String docUrl = doc.get("url").asText();

        // 2. 转换 Markdown 为飞书 blocks
        ArrayNode blocks = MdToFeishuBlocks.convert(content);

        // 3. 写入内容（将 blocks 作为 page block 的 children）
        if (blocks.size() > 0) {
            client.addBlocks(docId, docId, blocks);
        }

        return Result.ok(Map.of(
                "document_id", docId,
                "title", title,
                "url", docUrl
        ));
    }

    @Tool(description = "获取飞书云文档内容，支持飞书文档(doc/docx)和知识库(wiki)的链接格式，包括feishu.cn和larkoffice.com域名")
    public Result get_feishu_doc_content(
            @ToolParam(description = "云文档的链接，支持飞书文档(doc/docx)和知识库(wiki)的链接格式") String lark_doc_url)
            throws Exception {

        if (lark_doc_url == null || lark_doc_url.isBlank()) {
            return Result.error("文档链接不能为空");
        }

        FeishuClient client = buildClient();

        // 1. 解析 URL 获取文档 ID
        FeishuClient.ParseResult parsed = FeishuClient.parseDocUrl(lark_doc_url);
        String docId = parsed.token;
        if (parsed.wiki) {
            docId = client.resolveWikiToken(parsed.token);
        }

        // 2. 获取原始内容
        String rawContent = client.getRawContent(docId);

        return Result.ok(Map.of("content", rawContent));
    }

    @Tool(description = "更新飞书云文档内容。支持追加到文档末尾或全量覆盖。内容支持标准 Markdown 语法")
    public Result update_feishu_doc(
            @ToolParam(description = "需要更新到云文档的内容，支持标准的 Markdown 语法。使用清晰的标题层级、列表、表格等保障内容美观，字数在8000以内") String content,
            @ToolParam(description = "云文档的链接，支持飞书文档(doc/docx)和知识库(wiki)的链接格式") String lark_doc_url,
            @ToolParam(description = "文档更新类型，1: 追加到文档末尾，2: 全量覆盖文档") Integer type)
            throws Exception {

        if (content == null || content.isBlank()) {
            return Result.error("文档内容不能为空");
        }
        if (lark_doc_url == null || lark_doc_url.isBlank()) {
            return Result.error("文档链接不能为空");
        }
        if (type == null || (type != 1 && type != 2)) {
            return Result.error("更新类型无效，请使用 1（追加）或 2（覆盖）");
        }

        FeishuClient client = buildClient();

        // 1. 解析 URL
        FeishuClient.ParseResult parsed = FeishuClient.parseDocUrl(lark_doc_url);
        String docId = parsed.token;
        if (parsed.wiki) {
            docId = client.resolveWikiToken(parsed.token);
        }

        // 2. 转换 Markdown 为 blocks
        ArrayNode blocks = MdToFeishuBlocks.convert(content);
        if (blocks.size() == 0) {
            return Result.ok("内容为空，无需更新");
        }

        // 3. 执行更新
        if (type == 2) {
            // 全量覆盖：删除现有内容 block，再写入新内容
            ArrayNode existing = client.getBlockChildren(docId, docId);
            if (existing.size() > 0) {
                client.deleteBlocks(docId, docId, 0, existing.size());
            }
        }

        // 追加内容（type=1 直接追加，type=2 在删除后追加）
        client.addBlocks(docId, docId, blocks);

        return Result.ok(type == 1 ? "内容已追加到文档末尾" : "文档内容已全量覆盖");
    }

    private FeishuClient buildClient() {
        if (appId == null || appSecret == null) {
            throw new IllegalStateException("插件未初始化，缺少 app_id 或 app_secret 配置");
        }
        return FeishuClient.create(appId, appSecret, apiBase);
    }
}
