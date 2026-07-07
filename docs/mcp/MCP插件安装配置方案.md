# MCP 插件安装配置方案

## 1. 背景

插件在安装时可能需要管理员提供配置信息，例如：

- **API Key / 密钥**：调用外部服务所需的凭证（如 OpenAI API Key、Azure 语音服务密钥）
- **引擎选择**：对于录音转写插件，管理员可选择转写引擎（WhisperX 本地 / 阿里云 ASR / Azure 语音）
- **运行时参数**：模型路径、并发数、超时时间等

本方案基于已有的 `configSchema` 机制（`ConfigFieldDef` + 前端 `McpPluginConfigDialog`）进行扩展，覆盖从插件定义、前端采集、后端存储到运行时下发的完整链路。

## 2. 现有机制

### 2.1 ConfigFieldDef

后端 Java 类 `ConfigFieldDef` 定义了配置字段的 schema：

```java
public class ConfigFieldDef {
    private String key;            // 配置键名，如 "api_key"
    private String label;          // 展示标签，如 "API Key"
    private String type;           // 字段类型: string | password | number | select
    private boolean required;      // 是否必填
    private String defaultValue;   // 默认值
    private String description;    // 说明文字
    private List<Option> options;  // select 类型的选项列表

    public static class Option {
        private String label;      // 选项展示文字
        private String value;      // 选项值
    }
}
```

支持的类型：
- `string` — 普通文本输入
- `password` — 密码掩码输入（适合 API Key）
- `number` — 数字输入
- `select` — 下拉选择（需要提供 `options`）

### 2.2 DB 存储

`mcp_plugin` 表已有 `config_schema` 字段：

| 数据库 | 类型 | 说明 |
|--------|------|------|
| SQLite | `TEXT` | JSON 数组字符串 |
| MySQL  | `JSON` | JSON 原生类型 |

存储内容示例：

```json
[
  {
    "key": "api_key",
    "label": "API Key",
    "type": "password",
    "required": true,
    "description": "请输入服务商提供的 API Key"
  },
  {
    "key": "engine",
    "label": "转写引擎",
    "type": "select",
    "required": true,
    "defaultValue": "whisperx",
    "options": [
      { "label": "WhisperX (本地 GPU)", "value": "whisperx" },
      { "label": "阿里云 ASR", "value": "aliyun_asr" },
      { "label": "Azure 语音", "value": "azure_speech" }
    ]
  }
]
```

### 2.3 前端 McpPluginConfigDialog

`McpPluginConfigDialog.tsx` 已支持根据 `ConfigFieldDef[]` 动态渲染表单：

- `select` → `<Select>` 下拉框
- `number` → `<Input type="number">`
- `string` → `<Input>` 文本框
- `password` → `<Input type="password">` 密码框
- 必填校验、错误提示

### 2.4 安装流程现状

```
前端市场列表 → 点击安装 → GET /mcp/market/plugins
  → 返回插件信息（含 configSchema）
  → 展示 McpPluginConfigDialog（如有 configSchema）
  → 管理员填写配置 → 点击确认安装
  → POST /mcp/market/{id}/install { config: { ... } }
  → 后端接收 config → 传递给插件宿主（pyhost / jhost）
```

## 3. 插件的注册与发布

插件从开发完成到出现在市场供管理员安装，需要经过注册和发布两个阶段。

### 3.1 插件注册（创建 mcp_plugin 记录）

插件开发者或管理员在系统中注册一个插件，创建对应的 `mcp_plugin` 记录。每条记录代表一个可供市场展示和安装的插件。

**注册信息来自 `plugin.json`**（插件包根目录下的元数据文件）：

```json
{
  "pluginId": "dbquery",
  "name": "数据库查询",
  "version": "2.1.0",
  "description": "支持 MySQL/PostgreSQL 的 SQL 查询工具",
  "author": "LiteKnow官方",
  "category": "data",
  "icon": "ri-database-2-line",
  "tags": ["SQL", "数据库", "查询"],
  "launchType": "jar",
  "configSchema": [
    { "key": "jdbc_url", "label": "JDBC URL", "type": "string", "required": true },
    { "key": "username", "label": "用户名", "type": "string", "required": true },
    { "key": "password", "label": "密码", "type": "password", "required": true }
  ],
  "toolDefinitions": [
    {
      "name": "query_database",
      "description": "执行 SQL 查询语句，返回查询结果",
      "input_schema": {
        "type": "object",
        "properties": {
          "sql": { "type": "string", "description": "SQL 查询语句" },
          "database": { "type": "string", "description": "目标数据库名称" }
        },
        "required": ["sql"]
      }
    }
  ]
}
```

**`plugin.json` 字段与 `mcp_plugin` 表的映射关系：**

| plugin.json 字段 | mcp_plugin 表字段 | 说明 |
|-----------------|-------------------|------|
| `pluginId` | `plugin_key` | 插件唯一标识，全局唯一 |
| `name` | `name` | 市场展示名称 |
| `version` | `version` | 语义化版本号 |
| `description` | `description` | 市场展示描述 |
| `author` | `author` | 开发者 |
| `category` | `category` | 分类标签（data / ai / office / finance / media） |
| `icon` | `icon` | Remixicon 图标类名 |
| `tags` | `tags` | JSON 数组 |
| `launchType` | `launch_type` | python / jar |
| `configSchema` | `config_schema` | 安装配置字段定义 |
| `toolDefinitions` | `tool_definitions` | 工具定义（LLM 理解用） |

**注册方式：**

| 方式 | 说明 | 使用场景 |
|------|------|---------|
| **上传自动注册** | 上传 JAR/Python 包时自动解析 plugin.json 创建/更新 mcp_plugin 记录 | 插件包上架 |
| **API 注册** | 调用 `POST /mcp/market/plugins` 传入 JSON 数据 | CI/CD 自动化 / 第三方集成 |
| **MCP 服务注册** | 注册外部 MCP 服务 URL，自动发现工具（不走 mcp_plugin，直接写入 mcp_my_tool） | 企业自研 MCP 服务接入 |

### 3.2 插件发布（上架到市场）

注册后的插件默认是**未发布状态**（`is_market=0`），仅管理员在管理后台可见。发布流程：

```
插件开发完成
       │
       ▼
① 上传插件包
  POST /mcp/market/upload?pluginId=dbquery
  Body: multipart/file (plugin.jar / .whl)
       │
       ├── 计算 MD5 校验和
       ├── 存储到对象存储（OSS / 本地文件系统）
       ├── 更新 mcp_plugin.jar_key = objectKey
       ├── 更新 mcp_plugin.md5 = md5
       └── 更新 mcp_plugin.file_size = fileSize
       │
       ▼
② 解析 plugin.json（上传时后端自动解析）
  → 对比并更新 mcp_plugin 各字段
  → 更新 config_schema
  → 更新 tool_definitions
       │
       ▼
③ 设置 is_market=1（管理员操作 / 自动发布）
  → 插件出现在市场列表
  → 管理员可在市场看到并安装
```

**上传 API：**

```java
@PostMapping("/mcp/market/upload")
public Result<Map<String, Object>> upload(
        @RequestParam("file") MultipartFile file,
        @RequestParam("pluginId") String pluginId) {
    McpPlugin plugin = pluginService.findByIdentifier(pluginId);
    // 1. 计算 MD5
    String md5 = DigestUtils.md5DigestAsHex(file.getBytes());
    // 2. 存储文件
    String objectKey = storageService.uploadFromFile(0L, pluginId + ".jar", tempFile, "application/java-archive");
    // 3. 更新 DB
    plugin.setJarKey(objectKey);
    plugin.setMd5(md5);
    plugin.setFileSize(file.length());
    pluginService.updateById(plugin);
    // 4. 解析 plugin.json → 更新 config_schema、tool_definitions
    syncPluginMetadata(plugin, tempFile);
    return Result.success(Map.of("pluginId", pluginId, "objectKey", objectKey));
}
```

### 3.3 版本管理

插件版本基于 `plugin.json` 中的 `version` 字段管理：

| 场景 | 版本行为 | 对已安装实例的影响 |
|------|---------|-------------------|
| **首次上传** | 记录 version = plugin.json 中的版本号 | 无 |
| **重新上传（版本相同）** | 覆盖 JAR，MD5 更新，version 不变 | 下次激活时使用新 JAR |
| **上传新版本（版本号变化）** | version 更新，保留旧版本 JAR 的备份 | 不影响已运行实例 |
| **强制回滚** | 管理员指定使用旧版本 JAR | 需重启对应实例 |

**版本字段**（mcp_plugin 表）：

| 字段 | 类型 | 说明 |
|------|------|------|
| `version` | TEXT | 当前版本（来自 plugin.json） |
| `md5` | TEXT | 当前 JAR/Python 包的 MD5 校验 |
| `file_size` | INTEGER | 文件大小（字节） |
| `jar_key` | TEXT | 对象存储 key，用于下载 |

**安装时宿主校验 MD5**（避免使用损坏或不匹配的包）：

```java
// jhost 收到安装请求后
POST /api/plugins/install-by-key
{
  "pluginKey": "dbquery",
  "md5": "a1b2c3d4e5f6..."  // 前端传入，与 mcp_plugin.md5 一致
}
```

### 3.4 注册 MCP 服务（自动发现）

除了上传插件包，管理员还可以直接注册外部 MCP 服务 URL，系统自动发现其工具：

```
管理员注册 MCP 服务 URL
       │
       ▼
POST /mcp/services { name, url, description }
       │
       ├── 创建 mcp_server 记录 (source_type='self', transport_type='streamable_http')
       ├── 调用 tools/list 发现工具列表
       └── 写入 mcp_my_tool（source_type='self_registered', server_id 指向该 mcp_server）
```

这种方式的插件不需要 `mcp_plugin` 和 `mcp_plugin_instance` 表记录，工具直接对 Agent 可用。

**使用场景：**
- 企业自研的内部 MCP 服务（如内部的搜索、审批、数据查询服务）
- 第三方提供的 MCP 服务端点
- 不想走完整插件发布流程的轻量工具

**与上传插件包的区别：**

| 维度 | 上传插件包 | 注册 MCP 服务 |
|------|-----------|--------------|
| 数据链路 | `mcp_plugin` → `mcp_plugin_instance` → `mcp_my_tool` | 直接创建 `mcp_my_tool` |
| 是否需要 mcp_plugin | 是 | 否 |
| 实例管理 | 支持多实例（每个实例独立配置） | 不涉及（服务本身管理状态） |
| 配置 | 通过 configSchema 由管理员填写 | 不涉及（服务自带配置） |
| 版本管理 | 通过 mcp_plugin.version 管理 | 由服务自身管理 |
| tool_definitions | plugin.json 声明 | tools/list 自动发现 |

### 3.5 注册发布完整流程

插件上架和服务注册两条路径：

```
上传插件包路径：
管理员                             系统
     │                                │
     │  ① 创建 plugin.json            │
     │  ② 开发插件代码                │
     │  ③ 打包 JAR/WHL               │
     │                                │
     │  ④ 上传插件包 ───────────────→ │  ⑤ 存储文件 + 计算 MD5
     │                                │  ⑥ 创建/更新 mcp_plugin
     │                                │  ⑦ 解析 plugin.json 更新元数据
     │                                │
     │  ⑧ 设置上架 ─────────────────→ │  ⑨ is_market=1
     │                                │
     │  ⑩ 浏览市场 → 选择安装 ──────→ │  ⑪ 安装流程（见第5章）
     │                                │

注册 MCP 服务路径：
管理员                             系统
     │                                │
     │  ① 填写服务信息（名称/URL）    │
     │                                │
     │  ② 注册服务 ─────────────────→ │  ③ 创建 mcp_server
     │                                │  ④ tools/list 发现工具
     │                                │  ⑤ 写入 mcp_my_tool
     │                                │
     │  ⑥ 工具直接对 Agent 可用      │
```

## 4. 配置生命周期

### 4.1 插件定义阶段（插件开发者）

Java 和 Python 插件统一使用 `plugin.json` 声明元数据和 `configSchema`，放在插件包的根目录。

**plugin.json 格式（Java / Python 通用）：**

```json
{
  "pluginId": "audio-transcription",
  "name": "录音转写",
  "version": "1.0.0",
  "configSchema": [
    {
      "key": "engine",
      "label": "转写引擎",
      "type": "select",
      "required": true,
      "defaultValue": "whisperx",
      "options": [
        { "label": "WhisperX (本地 GPU)", "value": "whisperx" },
        { "label": "阿里云 ASR", "value": "aliyun_asr" },
        { "label": "Azure 语音", "value": "azure_speech" }
      ]
    },
    {
      "key": "aliyun_api_key",
      "label": "阿里云 AccessKey ID",
      "type": "password",
      "required": false,
      "description": "使用阿里云 ASR 时需要"
    },
    {
      "key": "aliyun_api_secret",
      "label": "阿里云 AccessKey Secret",
      "type": "password",
      "required": false
    },
    {
      "key": "azure_api_key",
      "label": "Azure 语音 Key",
      "type": "password",
      "required": false,
      "description": "使用 Azure 语音时需要"
    },
    {
      "key": "azure_region",
      "label": "Azure 区域",
      "type": "string",
      "required": false,
      "defaultValue": "eastasia"
    }
  ]
}
```

**Python 插件同样使用 `plugin.json`：**

```json
{
  "pluginId": "audio-transcription",
  "name": "录音转写",
  "version": "1.0.0",
  "description": "基于 FunASR / WhisperX 的语音转写插件",
  "author": "LiteKnow官方",
  "category": "media",
  "icon": "🎤",
  "tags": ["语音", "转写", "ASR"],
  "configSchema": [
    {
      "key": "engine",
      "label": "转写引擎",
      "type": "select",
      "required": true,
      "defaultValue": "funasr",
      "options": [
        { "label": "FunASR (阿里语音识别)", "value": "funasr" },
        { "label": "WhisperX (本地GPU)", "value": "whisperx" }
      ]
    }
  ]
}
```

`BasePlugin` 基类的 `get_plugin_key()` 和 `get_config_schema()` 默认从 `plugin.json` 读取，
插件子类无需再覆写这些方法（`get_routes()` / `on_activate()` / `on_deactivate()` 仍需代码实现）。

### 4.2 入库阶段（市场发布/同步）

将 `configSchema` 从 `plugin.json` 写入 `mcp_plugin.config_schema` 字段：

```java
// McpMarketService.syncPlugin()
// Java：从 JAR 内的 plugin.json 读取
// Python：从 pip 包内的 plugin.json 读取
plugin.setConfigSchema(jsonMapper.writeValueAsString(pluginDef.getConfigSchema()));
```

### 4.3 安装阶段（管理员操作）

```
管理员在后台点击"安装" → 前端查询插件详情
  → 响应中包含 configSchema
  → 如果有 configSchema → 弹出 McpPluginConfigDialog
  → 管理员填写实例名称 + 配置 → 校验通过 → POST /mcp/market/{id}/install

请求体：
{
  "name": "线上数据库",               // ← 实例名称，多实例时区分用
  "config": {
    "engine": "aliyun_asr",
    "aliyun_api_key": "LTAI5t...",
    "aliyun_api_secret": "..."
  }
}
```

### 4.4 配置存储

安装时管理员提交的配置加密后存入 `mcp_plugin_instance.config_json`：

| 字段 | 类型 | 说明 |
|------|------|------|
| `name` | TEXT | **实例名称**（如"线上数据库"、"测试数据库"），多实例时区分用 |
| `config_json` | TEXT / JSON | 管理员填写的配置键值对，加密后 JSON 格式 |

同时创建 `mcp_server` 记录作为传输层路由，配置存入 `mcp_plugin_instance.config_json`：

```sql
-- mcp_plugin：插件市场目录
--   ├── status = 'installed'
--   ├── config_schema (安装配置字段定义)
--   └── tool_definitions (工具定义，供 LLM 理解)
--         │
--         │ 安装时创建 ↓
--         │
-- mcp_plugin_instance：已安装的插件实例（持有独立配置）
--   ├── plugin_id → mcp_plugin.id
--   ├── config_json (加密的管理员配置)
--   ├── server_type → pyhost / jhost
--   └── server_id → mcp_server.id
--         │
--         │ syncTools 同步 ↓
--         │
-- mcp_my_tool：我的工具（替代 mcp_tool）
--   ├── source_type: plugin_instance / self_registered
--   ├── instance_id → mcp_plugin_instance.id
--   ├── server_id → mcp_server.id（执行路由）
--   └── input_schema: LLM 调用参数 Schema
```

配置通过 `mcp_plugin_instance` 表独立存储，每个实例持有自己的加密配置，互不隔离。

### 4.5 配置下发（安装时）

后端安装流程携带 config 到插件宿主：

**Java 插件（bootstrap）：**

```java
// POST /api/plugins/install-by-key
{
  "pluginKey": "audio-transcription",
  "config": {
    "engine": "aliyun_asr",
    "aliyun_api_key": "LTAI5t..."
  }
}
```

**Python 插件（mcp-pyhost）：**

```python
# POST /api/plugins/install
{
  "package_name": "plugin-audio-transcription",
  "config": {
    "engine": "aliyun_asr",
    "aliyun_api_key": "LTAI5t..."
  }
}
```

插件宿主收到配置后：
1. 将配置写入插件的工作目录或环境变量
2. 插件激活（`on_activate`）时读取配置

### 4.6 插件运行时读取配置

**Java 插件：**

```java
@Tool
public String transcribeAudio(String audioPath) {
    String engine = getConfig("engine"); // 从上下文获取
    if ("whisperx".equals(engine)) {
        // 调用本地 WhisperX
    } else if ("aliyun_asr".equals(engine)) {
        String ak = getConfig("aliyun_api_key");
        String sk = getConfig("aliyun_api_secret");
        // 调用阿里云 ASR
    }
}
```

**Python 插件：**

```python
class AudioTranscriptionPlugin(BasePlugin):
    def on_activate(self):
        self.engine = self.config.get("engine", "whisperx")
        if self.engine == "aliyun_asr":
            self.client = AliyunASRClient(
                ak=self.config["aliyun_api_key"],
                sk=self.config["aliyun_api_secret"],
            )
```

## 5. 插件工具输入参数（input_schema）

> **`config_schema`（第4章）** 定义的是安装时管理员填写的配置（如 API Key、引擎选择），  
> **`input_schema`（本章）** 定义的是 LLM 调用工具时传入的参数（如搜索关键词、SQL 语句）。  
> 两者用途不同但都是插件定义的一部分。

### 5.1 什么是 input_schema

每个 `mcp_my_tool` 都可以定义自己的输入参数，格式为 [JSON Schema](https://json-schema.org/)。LLM 根据 `input_schema` 知道该传什么参数、什么类型、哪些必填。

示例：知识库搜索工具的 `input_schema`：

```json
{
  "type": "object",
  "properties": {
    "query": {
      "type": "string",
      "description": "搜索关键词或问题"
    },
    "topK": {
      "type": "integer",
      "description": "返回结果数量",
      "default": 5
    },
    "searchType": {
      "type": "string",
      "enum": ["hybrid", "vector", "keyword"],
      "description": "搜索方式"
    }
  },
  "required": ["query"]
}
```

### 5.2 config_schema 与 input_schema 的关系

| 维度 | config_schema (§4) | input_schema (§5) |
|------|-------------------|-------------------|
| 用途 | 安装时管理员填写 | 调用时 LLM 传入 |
| 定义位置 | `plugin.json` | `@McpTool` / `@McpToolParam` / 函数类型注解 |
| 存储位置 | `mcp_plugin.config_schema` | `mcp_my_tool.input_schema` |
| 消费方 | 前端 `McpPluginConfigDialog` | `LlmToolAdapter` → LLM |
| 生效时机 | 安装/更新配置时 | 每次工具调用 |
| 示例 | API Key、引擎选择、设备 | 搜索关键词、SQL 语句、日期参数 |

两者是插件定义的一体两面。`input_schema` 由插件代码中的注解自动生成，详见 [MCP插件开发指南](MCP%E6%8F%92%E4%BB%B6%E5%BC%80%E5%8F%91%E6%8C%87%E5%8D%97.md)。

## 6. 密钥安全处理

### 6.1 传输安全

- 前端 → 后端：HTTPS 传输
- 后端 → 插件宿主：内网 HTTP（需确保在同一内网环境）

### 6.2 存储安全

方案：**对称加密存储**

```java
// 存储时加密
String encrypted = AESEncryptor.encrypt(configJson, SECRET_KEY);
plugin.setConfigJson(encrypted);

// 读取时解密
String decrypted = AESEncryptor.decrypt(plugin.getConfigJson(), SECRET_KEY);
```

- `SECRET_KEY` 配置在 Java 后端的 `application.yml` 中
- 每个插件实例的配置独立加密
- 加密后的密文存入 `config_json` 字段

### 6.3 前端展示安全

- `type: "password"` 的字段：
  - 编辑时显示 `••••••••`，不会回显明文
  - 提交时不带值表示"不修改"
  - 需要专门的"修改密钥"操作

### 6.4 MCP Server 认证配置

管理员注册 Streamable HTTP MCP 服务时，可配置认证方式：

| 认证类型 | 适用场景 | 配置字段 |
|---------|---------|---------|
| `none` | 内网可信服务 | 无需配置 |
| `bearer` | 外部 API 服务（如 OpenAI） | Token 值 |
| `api_key` | 自定义请求头认证 | 请求头名称 + 请求头值 |
| `basic` | HTTP 基本认证 | 用户名 + 密码 |
| `oauth2` | 需要 OAuth2 客户端凭证的服务 | Token URL + Client ID + Client Secret |

**管理员操作：**

```
注册 MCP 服务 → 填写服务 URL → 选择认证类型
  → none：直接保存
  → bearer：输入 Bearer Token（显示为密码输入框）
  → api_key：输入 Header 名称（如 X-API-Key）+ Header 值
  → basic：输入用户名 + 密码
  → oauth2：输入 Token URL + Client ID + Client Secret
```

**后端处理：**

```java
// 注册时加密存储认证配置
McpServer server = new McpServer();
server.setServerUrl("https://api.example.com/mcp");
server.setAuthType("bearer");
server.setAuthConfig(AESEncryptor.encrypt(
    JSON.toJSONString(Map.of("token", "sk-xxx...")), SECRET_KEY));
mcpServerService.save(server);

// 调用时读取并解密
String config = AESEncryptor.decrypt(server.getAuthConfig(), SECRET_KEY);
// 根据 authType 构造请求头
if ("bearer".equals(authType)) {
    String token = (String) JSON.parseObject(config).get("token");
    httpHeaders.set("Authorization", "Bearer " + token);
}
```

**内部宿主（pyhost/jhost）认证：**

- 系统内部通过预共享的 `MCP_INTERNAL_TOKEN` 认证
- Token 配置在 `application.yml` 中，两端一致
- 后端调用 pyhost/jhost 时自动携带 `Authorization: Bearer <token>` 头
- pyhost/jhost 校验请求头，不匹配返回 401
- 管理员无需手动配置

## 7. 配置更新（安装后）

### 7.1 更新入口

在插件管理页面提供"配置"按钮：

```
插件列表 → 操作 → 配置
  → GET /mcp/plugins/{id}/config → 返回 configSchema + 当前值 + 实例名称
  → 前端渲染 McpPluginConfigDialog（预填当前值）
  → 管理员可修改实例名称 + 配置 → PUT /mcp/plugins/{id}/config

请求体：
{
  "name": "线上数据库（读写分离）",   // 可选，重命名实例
  "config": { ... }                 // 可选，更新配置
}
```

### 7.2 热更新

配置更新后需要通知插件宿主：

```java
// 更新配置
plugin.setConfigJson(newEncryptedConfig);
pluginService.save(plugin);

// 通知插件宿主热更新
pluginHostClient.updateConfig(plugin.getPluginKey(), newConfig);
```

插件宿主收到更新后调用插件的 `on_config_update(new_config)`：

```python
class BasePlugin:
    def on_config_update(self, new_config: dict):
        """默认实现：替换 self.config 并重新初始化相关客户端"""
        self.config.update(new_config)
        self._reinit_clients()
```

## 8. 前端流程

### 8.1 安装弹窗流程

```
McpMarketplaceSection
  → 点击"安装"
  → 检查 plugin.configSchema 是否有内容
  → 有 → 打开 McpPluginConfigDialog
       → Dialog 标题："配置 [插件名称]"
       → 顶部增加 **实例名称** 输入框（默认：插件名称）
       → 根据 configSchema 动态渲染表单
       → 管理员填写 → 校验 → 确认
       → 调用 install API { name: "实例名称", config: formValues }
  → 无 → 打开实例名称输入弹窗（只有一个名称输入框）
       → 调用 install API { name: "实例名称", config: null }
```

### 8.2 配置编辑弹窗

```
McpPluginManageSection（管理已安装插件）
  → 点击"配置"
  → GET /mcp/plugins/{id}/settings
  → 返回 { name: "实例名称", configSchema, configValues }
  → 打开 McpPluginConfigDialog
       → 顶部显示实例名称输入框（可修改）
       → password 字段显示为占位符（已设置 / 未设置）
       → 管理员修改名称/配置 → 确认
       → PUT /mcp/plugins/{id}/settings { name: "新名称", config: formValues }
```

### 8.3 McpPluginConfigDialog 改造

现有 `McpPluginConfigDialog` 需要增加：

1. **实例名称**：顶部增加实例名称输入框
   - 安装模式：默认值为插件名称，必填
   - 编辑模式：显示当前名称，可修改
   - 同一插件下不允许同名实例
2. **编辑模式**：接受可选的初始值 `initialValues: Record<string, any>`
3. **密码占位符**：password 类型字段在编辑模式下显示 `••••••`，提交时留空表示不修改
4. **联动/条件显示**：某些字段只在特定引擎下需要（如 `aliyun_api_key` 只在 engine=aliyun_asr 时显示）

**条件显示方案：**

在 `ConfigFieldDef` 扩展 `visibleWhen` 字段（参考 §5 的 input_schema，两者是不同层面的 schema）：

```java
public class ConfigFieldDef {
    // ...原有字段
    private VisibleWhen visibleWhen; // 新增：条件显示

    public static class VisibleWhen {
        private String field;    // 依赖的字段 key
        private String equals;   // 当该字段等于此值时显示
    }
}
```

前端渲染时检查 `visibleWhen`：

```tsx
const shouldShow = (field: ConfigFieldDef) => {
    if (!field.visibleWhen) return true;
    return formValues[field.visibleWhen.field] === field.visibleWhen.equals;
};
```

示例：aliyun_api_key 只在 engine=aliyun_asr 时显示

```json
{
  "key": "aliyun_api_key",
  "label": "阿里云 AccessKey ID",
  "type": "password",
  "visibleWhen": { "field": "engine", "equals": "aliyun_asr" }
}
```

## 9. 端到端示例：录音转写插件安装

### 9.1 插件定义

录音转写插件 `plugin-audio-transcription` 配置 schema：

| key | label | type | required | 说明 |
|-----|-------|------|----------|------|
| engine | 转写引擎 | select | 是 | whisperx / aliyun_asr / azure_speech |
| whisperx_model | 模型大小 | select | 否 | tiny/base/small/medium/large-v3，默认 small |
| whisperx_device | 计算设备 | select | 否 | cuda / cpu，默认 cuda |
| aliyun_api_key | 阿里云 AccessKey ID | password | 否 | 条件显示 |
| aliyun_api_secret | 阿里云 AccessKey Secret | password | 否 | 条件显示 |
| azure_api_key | Azure 语音 Key | password | 否 | 条件显示 |
| azure_region | Azure 区域 | string | 否 | 条件显示，默认 eastasia |

### 9.2 安装操作流程

```
1. 管理员打开 MCP 市场 → 找到"录音转写"
2. 点击"安装" → 弹出配置弹窗
3. 选择引擎 "阿里云 ASR"
4. 自动显示 aliyun_api_key + aliyun_api_secret 字段
5. 填写密钥 → 点击"确认安装"
6. POST /mcp/market/{id}/install { config: { engine: "aliyun_asr", aliyun_api_key: "...", aliyun_api_secret: "..." } }
7. 后端加密存储 config → 调用 mcp-pyhost 安装插件（config 随请求下发）
8. mcp-pyhost pip install → on_activate(config) → 初始化阿里云 ASR 客户端
9. 安装完成 → 插件可用
```

### 9.3 切换引擎

如果管理员后续想切换到 Azure 语音：

```
1. 进入插件管理 → 找到"录音转写" → 点击"配置"
2. 引擎改为 "Azure 语音"
3. 填入 Azure Key + Region
4. 保存 → PUT /mcp/plugins/{id}/settings
5. 后端更新配置 → 通知 mcp-pyhost 热更新
6. 插件重新初始化 Azure 客户端
```

## 10. 配置校验

### 10.1 前端校验

- `required: true` 的字段必须填写
- `type: number` 的值必须是有效数字
- 依赖字段校验：当某个引擎被选中时，对应的密钥字段按需校验

### 10.2 后端校验

```java
// McpMarketController.install()
@PostMapping("/mcp/market/{id}/install")
public Result install(@PathVariable Long id, @RequestBody InstallRequest request) {
    McpPlugin plugin = pluginService.getById(id);
    List<ConfigFieldDef> schema = parseConfigSchema(plugin.getConfigSchema());
    validateConfig(schema, request.getConfig());  // 校验必填项、类型
    String encrypted = encryptConfig(request.getConfig());
    plugin.setConfigJson(encrypted);
    plugin.setStatus("installed");
    pluginService.updateById(plugin);

    // 创建实例：mcp_plugin_instance + 关联 mcp_server + 后续 syncTools 发现 mcp_my_tool
    createMcpServer(plugin, request.getConfig());
    // ... 执行安装
}
```

### 10.3 插件宿主校验

插件 `on_activate` 时自我校验，配置不合法时拒绝激活：

```python
def on_activate(self):
    engine = self.config.get("engine")
    if engine == "aliyun_asr":
        if not self.config.get("aliyun_api_key"):
            raise ConfigError("阿里云 ASR 需要提供 AccessKey ID")
```

## 11. 配置更新的影响范围

| 变更类型 | 影响 |
|----------|------|
| 修改 API Key | 不影响插件可用性，更新客户端凭证即可 |
| 切换引擎 | 需要重新初始化插件客户端，已安装状态不变 |
| 修改 configSchema | 需重新发布插件，已安装实例不受影响（只对新安装生效） |
| 清空配置 | 插件可能降级到默认配置或报错 |

## 12. 开放问题

1. **配置变更审计日志**：是否需要记录谁在何时修改了插件配置？
2. **密钥轮换**：是否支持定时自动轮换存储密钥（AES SecretKey）？
3. **多实例配置隔离**：同一插件安装在多个 workspace 时，配置是否应该隔离？
4. **配置导出/导入**：是否需要在迁移环境时导出插件配置？
