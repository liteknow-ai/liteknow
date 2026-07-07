# MCP 联网搜索插件设计方案

## 整体架构

```
┌────────────────────────────────────────────────────────────┐
│                      插件市场 (api :8080)                    │
│   管理插件元数据、上架/下架、触发安装/卸载                     │
└─────────────┬──────────────────────────────────┬────────────┘
              │  install/install-by-key          │
              ▼                                  ▼
┌──────────────────────────────────┐  ┌──────────────────────┐
│    Java MCP 插件层                │  │  可选：搜索后端        │
│    (mcp-jhost :8089)              │  │                      │
│                                  │  │  SearXNG（自托管）    │
│  URLClassLoader 动态加载          │  │  或                   │
│  工具注册到 MCP Server            │  │  Bing / Google API   │
│                                  │  │                      │
│  工具：                           │  │  或                   │
│  - web_search                    │  │  DuckDuckGo（免API）  │
│  - web_fetch_page                │  │                      │
│  - web_get_search_engines        │  └──────────────────────┘
└──────────────────────────────────┘
```

**纯 Java 插件**：联网搜索不需要 GPU 模型推理，无 Python 端。Java 端直接通过 HTTP 调用搜索 API，通过 Jsoup 解析 HTML 页面内容。如需自托管 SearXNG，独立部署搜索服务实例。

| 层 | 位置 | 作用 | 示例 |
|----|------|------|------|
| **Java MCP 插件** | mcp-jhost (:8089) + jplugins | 向 LLM 注册工具，调用搜索 API、解析网页内容 | `plugin-web-search` JAR |
| **搜索后端（可选）** | 独立 Docker 容器 | 聚合搜索引擎，提供统一搜索 API | SearXNG 实例 |
| **Plugin Key** | Java 端 | 关联标识 | `web-search` |

> 此插件只有 Java 端，无需 Python 端。所有搜索和页面抓取逻辑在 Java 插件内完成。对比 audio-transcription 和 ocr-recognition，联网搜索是纯 IO 操作，不需要 GPU 或 Python 生态。

## 插件定义

| 字段 | 值 |
|------|------|
| id | `web-search` |
| plugin_key | `web-search` |
| name | 联网搜索插件 |
| description | 允许 Agent 联网搜索实时信息，支持多个搜索引擎（Bing/Google/自建 SearXNG），支持抓取指定网页内容。适用于查询最新新闻、实时数据、文档资料、竞品信息等需要联网获取的场景。 |
| category | `tool` |
| 依赖 | Jsoup（HTML 解析）+ JDK HttpClient |

## 搜索后端方案对比

### 公共搜索 API

| 方案 | 价格 | 质量 | 速率限制 | API 密钥 | 备注 |
|------|------|------|---------|---------|------|
| **Bing Web Search API** | $7/1000 次（S3） | ★★★★ | 1000/月（免费层） | 必填 | Azure 生态，企业友好，中文搜索好 |
| **Google Custom Search API** | $5/1000 次 | ★★★★ | 100次/天（免费） | 必填 | 全球最大索引，中文不如百度 |
| **Brave Search API** | $5/1000 次 | ★★★★ | 2000次/月（免费） | 必填 | 隐私优先，独立索引 |
| **DuckDuckGo** | **免费** | ★★★ | 无官方 API（需反爬） | 不需要 | 成本低，但不稳定，无 SLA |
| **SerpAPI** | $50/月 5000次 | ★★★★ | 100次/月（免费） | 必填 | 聚合 Google/Bing/Baidu，封装好 |

### 自建搜索

| 方案 | 部署方式 | 成本 | 质量 | 备注 |
|------|---------|------|------|------|
| **SearXNG** | Docker | **零 API 费**，仅服务器成本 | ★★★ | 开源元搜索引擎，聚合 70+ 搜索引擎。**推荐方案** |
| **Meilisearch** | Docker | **零 API 费**，仅服务器成本 | ★★★★ | 需自建索引，适合搜索自有内容 |
| **Tantivy/Bayard** | Docker | **零 API 费** | ★★★ | Rust 实现，全文搜索引擎 |

### 综合推荐

| 场景 | 推荐方案 | 理由 |
|------|---------|------|
| **自托管 · 隐私优先** | **SearXNG** | 零 API 费用，聚合多家搜索引擎，Docker 一键部署，支持中文 |
| **企业 · 快速接入** | **Bing Search API** | Azure 企业生态，API 稳定，中文搜索质量好，成本可控 |
| **开发测试 · 零成本** | **DuckDuckGo**（轻量封装） | 不需要 API Key，简单查询可直接使用 |
| **高精度 · 全球覆盖** | **Google Custom Search** | 全球最大索引，英文结果最佳 |

> **对本项目的建议**：默认支持 DuckDuckGo（零成本开箱即用）和 Bing Search API（企业配置）。后续可按需接入 SearXNG 自托管。

## 工具接口

### 1. `web_search` — 搜索互联网

在互联网上搜索信息，返回搜索结果摘要列表。支持指定搜索引擎和结果数量。

**能力边界**：
- 搜索范围：全球互联网（取决于所选搜索引擎的索引范围）
- 结果数量：单次最多 20 条
- 内容时效：取决于搜索引擎索引速度，通常新闻类 15 分钟-几小时
- 中文搜索：Bing/SearXNG 中文结果质量好，DuckDuckGo 中文结果一般
- 返回格式：标题 + 摘要 + URL，不包含完整正文内容
- 搜索安全：跳过 HTTPS 证书验证错误的站点

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `query` | string | 是 | 搜索关键词 |
| `engine` | string | 否 | 搜索引擎 `duckduckgo`（默认）/ `bing` / `google` / `searxng`，默认 `duckduckgo` |
| `count` | integer | 否 | 返回结果数量 1-20，默认 10 |
| `lang` | string | 否 | 语言偏好 `zh-CN`（简体中文）/ `zh`（中文）/ `en`（英文）/ `all`（不限），默认 `zh-CN`。某些搜索引擎可能不完全支持。 |
| `time_range` | string | 否 | 时间范围 `any`（不限）/ `day`（24小时内）/ `week`（一周内）/ `month`（一月内）/ `year`（一年内），默认 `any`。仅 Bing/Google 支持。 |

返回：

```json
{
  "query": "2026年人工智能发展趋势",
  "engine": "duckduckgo",
  "total_estimated": 1250000,
  "results": [
    {
      "title": "2026年人工智能十大趋势预测",
      "url": "https://example.com/ai-trends-2026",
      "snippet": "2026年人工智能将迎来重大突破，包括多模态AI、Agent自动化、边缘AI等十大趋势...",
      "source": "DuckDuckGo",
      "rank": 1
    },
    {
      "title": "AI Agent 在企业中的应用前景",
      "url": "https://example.com/ai-agent-enterprise",
      "snippet": "随着大语言模型的成熟，AI Agent 正在从概念走向企业实际应用...",
      "source": "DuckDuckGo",
      "rank": 2
    }
  ],
  "engine_suggestions": ["bing", "google"]
}
```

### 2. `web_fetch_page` — 抓取网页内容

抓取指定 URL 的网页正文内容，提取核心文本。适合阅读新闻、博客、文档等页面。

**能力边界**：
- 支持的协议：HTTP/HTTPS
- 内容提取：自动提取正文（Article 模式）或返回原始文本/原始 HTML
- 大小限制：最大抓取 1MB 内容（超出截断）
- 超时：默认 15 秒
- 编码：自动检测 UTF-8/GBK/GB2312/Big5 等常见编码
- JavaScript：不执行，仅抓取服务端渲染的 HTML

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `url` | string | 是 | 要抓取的网页 URL |
| `mode` | string | 否 | 提取模式 `article`（正文，默认）/ `raw_text`（纯文本）/ `html`（原始 HTML） |
| `timeout` | integer | 否 | 超时时间（秒），默认 15，最大 60 |

返回（`mode=article`）：

```json
{
  "url": "https://example.com/ai-trends-2026",
  "title": "2026年人工智能十大趋势预测",
  "content": "2026年人工智能将迎来重大突破。本文详细分析了以下十大趋势：\n\n1. 多模态AI的普及\n2. AI Agent 自动化\n3. 边缘AI的发展\n...（正文全文）",
  "text_length": 5230,
  "fetch_time_ms": 1250,
  "mode": "article"
}
```

`mode=raw_text` 返回：

```json
{
  "url": "https://example.com/ai-trends-2026",
  "content": "2026年人工智能十大趋势预测\n2026年人工智能将迎来重大突破...（页面所有可见文本）",
  "text_length": 8500,
  "fetch_time_ms": 1100,
  "mode": "raw_text"
}
```

`mode=html` 返回：

```json
{
  "url": "https://example.com/ai-trends-2026",
  "content": "<!DOCTYPE html><html>...（原始 HTML，按 1MB 截断）",
  "text_length": 1048576,
  "fetch_time_ms": 980,
  "mode": "html"
}
```

### 3. `web_get_search_engines` — 查询可用搜索引擎

返回当前可用的搜索引擎列表及状态。无需参数。

返回：

```json
{
  "engines": [
    {
      "id": "duckduckgo",
      "name": "DuckDuckGo",
      "available": true,
      "requires_api_key": false,
      "description": "免费搜索引擎，无需 API Key，适合日常查询"
    },
    {
      "id": "bing",
      "name": "Bing Web Search",
      "available": false,
      "requires_api_key": true,
      "description": "Azure Bing Search API，需配置 API Key"
    },
    {
      "id": "searxng",
      "name": "SearXNG",
      "available": false,
      "requires_api_key": false,
      "description": "自托管元搜索引擎，需部署 SearXNG 实例"
    }
  ]
}
```

## 核心处理流程

### 搜索流程

```
                    ┌─────────────────────┐
                    │  LLM 调用            │
                    │  web_search(query)   │
                    └────────┬────────────┘
                             │
                             ▼
                    ┌─────────────────────┐
                    │  选择搜索引擎         │
                    │                      │
                    │  duckduckgo / bing   │
                    │  / google / searxng  │
                    └────────┬────────────┘
                             │
                             ▼
                    ┌─────────────────────┐
                    │  构建搜索请求         │
                    │                      │
                    │  · 参数组装           │
                    │  · 语言偏好           │
                    │  · 时间过滤           │
                    │  · API 密钥注入       │
                    └────────┬────────────┘
                             │
                             ▼
                    ┌─────────────────────┐
                    │  调用搜索引擎 API     │
                    │                      │
                    │  HTTP GET 请求       │
                    │  超时: 10s           │
                    │  重试: 1次           │
                    └────────┬────────────┘
                             │
                    ┌────────┴────────┐
                    │                  │
                    ▼                  ▼
              ┌────────────┐   ┌────────────┐
              │ 成功         │   │ 失败/超时    │
              │             │   │            │
              │ 解析 JSON   │   │ fallback   │
              │ 提取结果     │   │ 到下一个    │
              │ 规范化输出   │   │ 搜索引擎    │
              └──────┬─────┘   └────────────┘
                     │
                     ▼
              ┌─────────────────────┐
              │  格式化返回           │
              │  title + url +      │
              │  snippet + rank     │
              └─────────────────────┘
```

### 网页抓取流程

```
                    ┌─────────────────────┐
                    │  LLM 调用            │
                    │  web_fetch_page(url) │
                    └────────┬────────────┘
                             │
                             ▼
                    ┌─────────────────────┐
                    │  HTTP GET 请求       │
                    │  · 用户代理伪装       │
                    │  · 自动 redirect     │
                    │  · 超时: 15s(可配)   │
                    │  · 最大: 1MB        │
                    └────────┬────────────┘
                             │
                             ▼
                    ┌─────────────────────┐
                    │  编码检测 + 解码      │
                    │                      │
                    │  · Content-Type       │
                    │  · meta charset       │
                    │  · auto-detect        │
                    └────────┬────────────┘
                             │
                             ▼
                    ┌─────────────────────┐
                    │  内容提取 (Jsoup)    │
                    │                      │
                    │  article 模式:       │
                    │  1. 移除 script/css  │
                    │  2. 提取 <article>   │
                    │  3. 或 heuristic     │
                    │     (较高 text/html  │
                    │      比例的区域)     │
                    │  4. 清理空白         │
                    │                      │
                    │  raw_text 模式:      │
                    │  body 全部文本        │
                    └────────┬────────────┘
                             │
                             ▼
                    ┌─────────────────────┐
                    │  格式化返回           │
                    │  title + content +   │
                    │  text_length + mode  │
                    └─────────────────────┘
```

### Fallback 策略

```
DuckDuckGo 失败
  → 检查是否配置了 Bing API Key
    → 是：自动用 Bing 重试
    → 否：返回错误 + 提示配置建议

Bing 失败（如配额用尽）
  → 如配置了备用搜索引擎 → 切换重试
  → 否则返回错误 + 剩余配额信息

所有搜索引擎都失败
  → 返回明确的错误信息 + 配置检查提示
```

## 插件实现

### Java: MCP 工具注册

```java
// WebSearchPlugin.java
public class WebSearchPlugin implements McpPlugin {
    private final WebSearchTools impl = new WebSearchTools();

    @Override
    public String getId() { return "web-search"; }

    @Override
    public String getName() { return "联网搜索插件"; }

    @Override
    public String getVersion() { return "1.0.0"; }

    @Override
    public void init(Map<String, String> config) {
        impl.init(config);
    }

    @Override
    public void destroy() { }

    @Override
    public List<PluginToolDef> getTools() {
        return List.of(
            new PluginToolDef("web_search", "搜索互联网信息，支持多个搜索引擎",
                JsonSchema.of("object", Map.of(
                    "query", Map.of("type", "string", "description", "搜索关键词"),
                    "engine", Map.of("type", "string", "description", "搜索引擎: duckduckgo/bing/google/searxng"),
                    "count", Map.of("type", "integer", "description", "返回结果数量 1-20"),
                    "lang", Map.of("type", "string", "description", "语言偏好: zh-CN/zh/en/all"),
                    "time_range", Map.of("type", "string", "description", "时间范围: any/day/week/month/year")
                ), List.of("query")),
                args -> impl.search(
                    (String) args.get("query"),
                    (String) args.getOrDefault("engine", "duckduckgo"),
                    (int) args.getOrDefault("count", 10),
                    (String) args.getOrDefault("lang", "zh-CN"),
                    (String) args.getOrDefault("time_range", "any")
                )),
            new PluginToolDef("web_fetch_page", "抓取指定URL的网页正文内容",
                JsonSchema.of("object", Map.of(
                    "url", Map.of("type", "string", "description", "网页 URL"),
                    "mode", Map.of("type", "string", "description", "提取模式: article/raw_text/html"),
                    "timeout", Map.of("type", "integer", "description", "超时时间（秒）")
                ), List.of("url")),
                args -> impl.fetchPage(
                    (String) args.get("url"),
                    (String) args.getOrDefault("mode", "article"),
                    (int) args.getOrDefault("timeout", 15)
                )),
            new PluginToolDef("web_get_search_engines", "查询可用的搜索引擎列表",
                JsonSchema.of("object", Map.of(), List.of()),
                args -> impl.getAvailableEngines())
        );
    }
}
```

### Java: 搜索引擎适配器

```java
// 搜索引擎适配器接口
interface SearchAdapter {
    String getId();
    boolean isAvailable();
    SearchResult search(String query, int count, String lang, String timeRange) throws Exception;
}

// DuckDuckGo 适配器（免 API Key）
class DuckDuckGoAdapter implements SearchAdapter {
    @Override
    public SearchResult search(String query, int count, String lang, String timeRange) {
        // 使用 DuckDuckGo Lite API 或 HTML 解析
        HttpClient client = HttpClient.newHttpClient();
        HttpRequest req = HttpRequest.newBuilder()
            .uri(URI.create("https://lite.duckduckgo.com/lite?q=" + URLEncoder.encode(query)))
            .header("User-Agent", "Mozilla/5.0")
            .GET().build();
        HttpResponse<String> resp = client.send(req, HttpResponse.BodyHandlers.ofString());
        // HTML 解析提取结果
        return parseDdgResults(resp.body(), count);
    }
}

// Bing Search API 适配器（需 API Key）
class BingAdapter implements SearchAdapter {
    @Override
    public SearchResult search(String query, int count, String lang, String timeRange) {
        String endpoint = config.get("bing.endpoint");
        String apiKey = config.get("bing.api_key");
        HttpRequest req = HttpRequest.newBuilder()
            .uri(URI.create(endpoint + "?q=" + URLEncoder.encode(query) + "&count=" + count))
            .header("Ocp-Apim-Subscription-Key", apiKey)
            .GET().build();
        HttpResponse<String> resp = client.send(req, HttpResponse.BodyHandlers.ofString());
        // JSON 解析
        return parseBingResults(resp.body(), count);
    }
}
```

### Java: 网页内容提取

```java
// 使用 Jsoup 提取正文
public String extractArticle(String html, String url) {
    Document doc = Jsoup.parse(html, url);

    // 移除无用元素
    doc.select("script, style, nav, footer, header, .sidebar, .advertisement, iframe").remove();

    // 尝试按 <article> 标签提取
    Element article = doc.selectFirst("article");
    if (article != null) {
        return article.text();
    }

    // 启发式：找 text/html 比最高的块级元素
    Element best = findBestTextBlock(doc.body());
    return best != null ? best.text() : doc.body().text();
}
```

### 插件配置

通过在 `init(config)` 中注入配置，支持多搜索引擎共存：

```yaml
# mcp-jhost 配置
plugins:
  web-search:
    # DuckDuckGo 默认可用，无需配置

    # Bing Search API（可选）
    bing:
      enabled: false
      api_key: ${BING_API_KEY}
      endpoint: https://api.bing.microsoft.com/v7.0/search

    # SearXNG 自托管（可选）
    searxng:
      enabled: false
      endpoint: http://searxng:8888/search

    # Google Custom Search（可选）
    google:
      enabled: false
      api_key: ${GOOGLE_API_KEY}
      cse_id: ${GOOGLE_CSE_ID}

    # 抓取配置
    fetch:
      user_agent: Mozilla/5.0 (compatible; LiteKnowBot/1.0)
      timeout_seconds: 15
      max_bytes: 1048576
```

## 模块结构

```
mcp-jplugins/jplugins/plugin-web-search/
├── pom.xml
├── src/main/java/com/ailite/mcp/plugin/websearch/
│   ├── WebSearchPlugin.java           # McpPlugin 实现
│   ├── WebSearchTools.java            # 工具方法入口
│   ├── model/
│   │   ├── SearchResult.java          # 搜索结果模型
│   │   └── FetchResult.java           # 页面抓取结果模型
│   ├── adapter/
│   │   ├── SearchAdapter.java         # 搜索引擎适配器接口
│   │   ├── DuckDuckGoAdapter.java     # DuckDuckGo 适配器
│   │   ├── BingAdapter.java           # Bing API 适配器
│   │   ├── GoogleAdapter.java         # Google Custom Search 适配器
│   │   └── SearXNGAdapter.java        # SearXNG 适配器
│   ├── fetcher/
│   │   ├── PageFetcher.java           # 网页抓取器
│   │   └── ArticleExtractor.java      # 正文提取（Jsoup）
│   └── config/
│       └── SearchConfig.java          # 搜索引擎配置管理
```

## 依赖变更

### pom.xml 新增依赖

```xml
<!-- plugin-web-search 依赖 -->
<dependency>
    <groupId>org.jsoup</groupId>
    <artifactId>jsoup</artifactId>
    <version>1.17.2</version>
</dependency>
```

Jsoup 是唯一新增的第三方依赖，用于 HTML 解析和正文提取。JDK HttpClient 是自带的。

## 搜索引擎选择逻辑

```java
public SearchResult search(String query, String engine, int count, String lang, String timeRange) {
    // 1. 获取请求的搜索引擎适配器
    SearchAdapter adapter = getAdapter(engine);

    // 2. 如果请求的引擎不可用，fallback 到 DuckDuckGo
    if (adapter == null || !adapter.isAvailable()) {
        adapter = getAdapter("duckduckgo");
        if (adapter == null || !adapter.isAvailable()) {
            return SearchResult.error("无可用的搜索引擎，请配置 API Key 或部署 SearXNG");
        }
    }

    // 3. 执行搜索（带重试）
    try {
        return attemptSearch(adapter, query, count, lang, timeRange);
    } catch (Exception e) {
        log.warn("搜索引擎 {} 失败: {}", engine, e.getMessage());
        // 4. 失败后尝试 fallback
        SearchAdapter fallback = findFallback(engine);
        if (fallback != null) {
            return attemptSearch(fallback, query, count, lang, timeRange);
        }
        return SearchResult.error("搜索失败: " + e.getMessage());
    }
}
```

## 与现有插件的关系

| 插件 | 关系 | 说明 |
|------|------|------|
| **httpclient** | **不依赖** | web-search 使用 HttpClient 调用搜索 API，但使用 Jsoup 解析 HTML，不依赖 httpclient 插件 |
| **file** | 无关 | 不同能力域 |
| **knowledge** | **互补** | knowledge_search 搜企业知识库，web_search 搜互联网，Agent 视场景调用 |

## 注意事项

1. **API Key 安全管理**：Bing/Google 等搜索 API Key 通过配置注入，不硬编码在代码中。建议通过环境变量或 `mcp-jhost` 的配置管理模块加载。

2. **DuckDuckGo 稳定性**：DuckDuckGo 没有官方搜索 API（lite 接口是非正式接口），可能因页面结构变化而失效。作为默认的零成本方案适合开发测试，生产环境建议配置 Bing 或 SearXNG。

3. **速率限制**：各搜索引擎都有速率限制：
   - DuckDuckGo：约 1 req/s，超过可能被临时封禁
   - Bing：按定价层，S3 层 1000 req/月 → 约 33 req/天
   - Google：100 req/天（免费），$5/1000 req（付费）
   - SearXNG：取决于服务器配置和聚合的搜索引擎限制

4. **User-Agent 伪装**：部分网站会拦截非浏览器的 HTTP 请求 `web_fetch_page` 使用模拟浏览器 UA，但仍可能被反爬机制拦截。

5. **内容合规**：联网搜索涉及对外部内容的访问，需确保：
   - 不爬取被 robots.txt 禁止的内容
   - 不用于恶意目的（批量抓取、DDoS 等）
   - 搜索结果版权归源站所有

6. **隐私考虑**：搜索关键词会发送到第三方搜索引擎。对数据安全要求高的场景，建议使用自托管 SearXNG。

7. **搜索结果缓存**：对相同的搜索查询，建议加缓存（TTL 5-10 分钟），减少 API 调用次数和提升响应速度。
