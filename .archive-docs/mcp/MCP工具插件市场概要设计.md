# MCP工具插件市场概要设计

> ⚠️ **已废弃**：本文档为旧版自定义 MCP Server 实现方案。  
> 新版方案已迁移至 [MCP插件市场详细设计](MCP插件市场详细设计.md)，基于 Spring AI `@Tool` 注解实现，不再需要手写 JSON-RPC 协议层。  
> 以下内容仅供参考，不再更新。

> 配套文档：[架构总览](MCP架构总览.md) · [协议与引擎实现](MCP协议与引擎实现.md) · [集成设计](MCP集成设计.md)

---

## 一、插件选型原则

基于轻知LiteKnow的**轻量化、私有化、企业级**定位，预制插件选型遵循以下原则：

1. **高价值** — 解决中小企业高频需求，开箱即用
2. **易实现** — 基于已有基础设施（企业联接器、内置引擎），无需外部依赖
3. **低风险** — 只读优先，写入操作有严格的安全沙箱
4. **可卸载** — 每个插件独立，不侵入核心系统

## 二、预制插件列表总览

| # | 插件名称 | 实现方式 | 开发量 | 价值评分 |
|---|---------|---------|--------|---------|
| 1 | 数据库查询器 | 基于数据库联接器 | 1人天 | ⭐⭐⭐⭐⭐ |
| 2 | 数据库写入器 | 基于数据库联接器 | 1人天 | ⭐⭐⭐⭐ |
| 3 | 企业通讯录查询 | 基于LDAP/通讯录联接器 | 1人天 | ⭐⭐⭐⭐⭐ |
| 4 | 通知消息发送 | 独立实现（Webhook+Email） | 2人天 | ⭐⭐⭐⭐⭐ |
| 5 | 文件管理器 | 基于内置nginx/本地存储 | 2人天 | ⭐⭐⭐⭐ |
| 6 | HTTP请求工具 | 基于HTTP API联接器 | 0.5人天 | ⭐⭐⭐⭐ |
| 7 | 日期时间工具 | 纯内置无依赖 | 0.5人天 | ⭐⭐⭐ |
| 8 | 知识库检索 | 基于内置RAG引擎 | 1人天 | ⭐⭐⭐⭐⭐ |
| 9 | 文档生成工具 | 基于Apache POI/iText | 2人天 | ⭐⭐⭐⭐ |
| 10 | 数据聚合查询 | 基于数据库+知识库 | 2人天 | ⭐⭐⭐⭐ |

---

## 三、插件详细设计

### 插件1：数据库查询器（Database Query Tool）

**描述**：允许Agent以自然语言查询企业数据库，自动生成并执行只读SQL。

**实现方式**：基于现有的数据库类型企业联接器（`EcConnector.type=database`），复用其JDBC连接配置。

**安全约束**：
- 仅允许SELECT语句，拦截INSERT/UPDATE/DELETE/DROP/ALTER/TRUNCATE
- 查询超时默认10秒，最大30秒
- 返回行数上限1000行
- 记录完整SQL和执行结果到审计日志

**工具定义**：
```json
{
  "name": "db_query",
  "description": "执行SQL查询语句查询企业数据库，仅支持只读SELECT操作。适用于查询业务数据、统计报表、查找记录等场景。",
  "inputSchema": {
    "type": "object",
    "properties": {
      "sql": {
        "type": "string",
        "description": "SQL查询语句，仅支持SELECT，例如：SELECT * FROM orders WHERE status = 'pending' LIMIT 10"
      },
      "max_rows": {
        "type": "integer",
        "description": "最大返回行数（默认50，最大1000）",
        "default": 50,
        "maximum": 1000
      }
    },
    "required": ["sql"]
  }
}
```

**实现参考**：
```java
// 复用 ConnectorServiceImpl 的数据库连接能力
public McpCallResult handleDbQuery(JsonNode args) {
    String sql = args.get("sql").asText();
    validateSelectOnly(sql); // 安全校验：拦截非SELECT语句
    int maxRows = args.has("max_rows") ? args.get("max_rows").asInt() : 50;
    
    EcConnector connector = getDatabaseConnector();
    Connection conn = DriverManager.getConnection(
        buildDatabaseUrl(connector),
        getStringConfig(connector, "username"),
        getStringConfig(connector, "password")
    );
    Statement stmt = conn.createStatement();
    stmt.setQueryTimeout(10);
    stmt.setMaxRows(maxRows);
    ResultSet rs = stmt.executeQuery(sql);
    
    List<Map<String, Object>> rows = resultSetToJson(rs);
    return McpCallResult.success(rows);
}
```

---

### 插件2：数据库写入器（Database Write Tool）

**描述**：允许Agent在受控范围内执行数据写入操作（INSERT/UPDATE），满足表单提交、状态更新等场景。

**实现方式**：基于数据库联接器，增加表白名单和字段校验。

**安全约束**：
- 仅允许对配置的白名单表执行INSERT/UPDATE
- 禁止DDL操作（DROP/ALTER/TRUNCATE/CREATE）
- 每次写入影响行数上限100行
- 所有写入操作执行前自动备份影响行（SELECT先预览）
- 写入操作必须有明确的WHERE条件（UPDATE不带WHERE时报错）

**工具定义**：
```json
{
  "name": "db_execute",
  "description": "在允许的白名单表中执行数据写入（INSERT/UPDATE）。注意：不支持DELETE、DDL操作。写入前会自动预览影响的行。",
  "inputSchema": {
    "type": "object",
    "properties": {
      "sql": {
        "type": "string",
        "description": "INSERT或UPDATE语句，仅限配置白名单中的表。UPDATE必须带WHERE条件。"
      },
      "preview_only": {
        "type": "boolean",
        "description": "如果为true，仅返回预览结果不实际执行写入",
        "default": false
      }
    },
    "required": ["sql"]
  }
}
```

**表配置**：在安装插件时由管理员配置允许写入的表和对应字段白名单，存储在 `mcp_server.auth_config` 中。

---

### 插件3：企业通讯录查询（Contact Search Tool）

**描述**：允许Agent查询企业组织架构、员工信息、部门信息。无论对接LDAP、企业微信、钉钉还是飞书，统一输出标准通讯录格式。

**实现方式**：基于已有的LDAP/WeChat/DingTalk/Feishu类型的企业联接器，将其统一封装为三个工具。

**工具定义**：
```json
{
  "tools": [
    {
      "name": "contact_search_user",
      "description": "搜索企业员工信息，支持按姓名、工号、部门、职位等条件搜索，返回员工的基本信息（姓名、工号、部门、邮箱、手机号等）。",
      "inputSchema": {
        "type": "object",
        "properties": {
          "keyword": {
            "type": "string",
            "description": "搜索关键字（匹配姓名、工号）"
          },
          "department": {
            "type": "string",
            "description": "按部门筛选"
          },
          "limit": {
            "type": "integer",
            "description": "返回数量上限",
            "default": 20
          }
        },
        "required": ["keyword"]
      }
    },
    {
      "name": "contact_list_departments",
      "description": "获取企业部门结构列表，可指定父部门ID获取子部门。",
      "inputSchema": {
        "type": "object",
        "properties": {
          "parent_id": {
            "type": "string",
            "description": "父部门ID（空则返回根部门）"
          }
        }
      }
    },
    {
      "name": "contact_get_user_detail",
      "description": "根据用户ID获取员工的详细信息，包括联系方式、职位、汇报关系等。",
      "inputSchema": {
        "type": "object",
        "properties": {
          "user_id": {
            "type": "string",
            "description": "员工ID"
          }
        },
        "required": ["user_id"]
      }
    }
  ]
}
```

**实现参考**：
```java
// 根据Connector类型路由到不同的实现
public McpCallResult handleContactSearch(String keyword, int limit) {
    EcConnector connector = getContactConnector();
    switch (connector.getType()) {
        case "ldap":
            return searchLdap(connector, keyword, limit);
        case "wechat":
            return searchWechatContact(connector, keyword, limit);
        case "dingtalk":
            return searchDingtalkContact(connector, keyword, limit);
        case "feishu":
            return searchFeishuContact(connector, keyword, limit);
        default:
            throw new McpException("不支持的通讯录类型: " + connector.getType());
    }
}
```

---

### 插件4：通知消息发送（Notification Sender）

**描述**：允许Agent通过多种渠道发送通知消息，支持邮件、企业微信机器人、钉钉机器人、飞书机器人、Webhook。

**实现方式**：独立于企业联接器，采用轻量级HTTP客户端直接调用消息通道API。在插件配置时设置通道参数（SMTP/Webhook URL/Bot Token）。

**工具定义**：
```json
{
  "tools": [
    {
      "name": "send_notification",
      "description": "发送通知消息，支持邮件、企业微信、钉钉、飞书、自定义Webhook等多种渠道。适用于审批提醒、告警通知、定时报告推送等场景。",
      "inputSchema": {
        "type": "object",
        "properties": {
          "channel": {
            "type": "string",
            "enum": ["email", "wechat_bot", "dingtalk_bot", "feishu_bot", "webhook"],
            "description": "发送渠道：email-邮件, wechat_bot-企业微信机器人, dingtalk_bot-钉钉机器人, feishu_bot-飞书机器人, webhook-自定义Webhook"
          },
          "title": {
            "type": "string",
            "description": "消息标题（邮件主题/通知标题）"
          },
          "content": {
            "type": "string",
            "description": "消息正文，支持Markdown格式"
          },
          "recipients": {
            "type": "array",
            "items": {"type": "string"},
            "description": "接收人列表（邮箱地址/用户ID/手机号，取决于channel类型）"
          }
        },
        "required": ["channel", "title", "content", "recipients"]
      }
    }
  ]
}
```

**预置通道配置**（安装时由管理员配置）：
- SMTP服务器地址、账号、密码
- 企业微信Bot Webhook URL
- 钉钉Bot Access Token
- 飞书Bot Webhook URL

---

### 插件5：文件管理器（File Manager）

**描述**：允许Agent读取和搜索企业网盘、共享目录、知识库附件中的文件。支持文件列表、内容读取、文件搜索。

**实现方式**：基于LiteKnow的文件存储服务（本地存储/MinIO/阿里云OSS），通过封装文件操作API实现。

**安全约束**：
- 文件读取仅限于配置的白名单目录
- 不支持删除操作
- 文件大小限制（默认不超过10MB的文件可读取内容）
- 仅允许读取文本类文件（txt/md/json/csv/xml/yaml/log）和Office文档

**工具定义**：
```json
{
  "tools": [
    {
      "name": "file_list",
      "description": "列出指定目录下的文件列表，支持按路径浏览企业文件目录。",
      "inputSchema": {
        "type": "object",
        "properties": {
          "path": {
            "type": "string",
            "description": "目录路径，相对于文件存储根目录"
          },
          "recursive": {
            "type": "boolean",
            "description": "是否递归列出子目录",
            "default": false
          }
        },
        "required": ["path"]
      }
    },
    {
      "name": "file_read",
      "description": "读取文本文件的内容，支持txt、markdown、json、csv、代码文件等格式。",
      "inputSchema": {
        "type": "object",
        "properties": {
          "path": {
            "type": "string",
            "description": "文件路径"
          },
          "encoding": {
            "type": "string",
            "description": "文件编码，默认UTF-8",
            "default": "UTF-8"
          }
        },
        "required": ["path"]
      }
    },
    {
      "name": "file_search",
      "description": "按文件名或内容搜索文件。",
      "inputSchema": {
        "type": "object",
        "properties": {
          "keyword": {
            "type": "string",
            "description": "搜索关键词"
          },
          "path": {
            "type": "string",
            "description": "搜索范围目录"
          }
        },
        "required": ["keyword"]
      }
    }
  ]
}
```

---

### 插件6：HTTP请求工具（HTTP Client Tool）

**描述**：允许Agent通过HTTP/HTTPS协议调用外部REST API，适用于对接各类业务系统的HTTP接口。

**实现方式**：基于现有的API类型企业联接器，或直接在插件中配置目标URL和认证信息。使用OkHttpClient实现。

**安全约束**：
- 仅允许访问管理员配置的白名单域名/IP列表
- 禁止访问内网敏感地址（127.0.0.1, 10.x.x.x, 172.16.x.x, 192.168.x.x等默认禁止，可配置放行）
- 请求超时15秒
- 响应大小上限10MB

**工具定义**：
```json
{
  "name": "http_request",
  "description": "发送HTTP请求调用外部REST API，支持GET/POST/PUT/DELETE方法。适用于获取外部系统数据、调用第三方服务接口。",
  "inputSchema": {
    "type": "object",
    "properties": {
      "url": {
        "type": "string",
        "description": "请求URL（仅允许已配置的白名单域名）"
      },
      "method": {
        "type": "string",
        "enum": ["GET", "POST", "PUT", "DELETE"],
        "description": "HTTP方法",
        "default": "GET"
      },
      "headers": {
        "type": "object",
        "description": "请求头（如：{\"Content-Type\": \"application/json\"}）"
      },
      "body": {
        "type": "object",
        "description": "请求体（GET/DELETE忽略此参数）"
      },
      "timeout": {
        "type": "integer",
        "description": "超时时间（秒），默认15",
        "default": 15
      }
    },
    "required": ["url"]
  }
}
```

---

### 插件7：日期时间工具（DateTime Utility）

**描述**：提供日期计算、时间转换、日期格式化等纯工具功能，辅助Agent处理时间相关逻辑。

**实现方式**：纯Java内置实现，无任何外部依赖。直接使用java.time包。

**工具定义**：
```json
{
  "tools": [
    {
      "name": "datetime_now",
      "description": "获取当前日期和时间信息，包括年、月、日、时、分、秒、星期几、时区。",
      "inputSchema": {
        "type": "object",
        "properties": {
          "timezone": {
            "type": "string",
            "description": "时区（如 Asia/Shanghai、America/New_York），默认为系统时区",
            "default": "Asia/Shanghai"
          }
        }
      }
    },
    {
      "name": "datetime_calc",
      "description": "日期计算：在当前日期基础上增加或减少指定的年/月/日/时/分/秒。",
      "inputSchema": {
        "type": "object",
        "properties": {
          "years": {"type": "integer", "description": "增减年数"},
          "months": {"type": "integer", "description": "增减月数"},
          "days": {"type": "integer", "description": "增减天数"},
          "hours": {"type": "integer", "description": "增减小时数"},
          "minutes": {"type": "integer", "description": "增减分钟数"},
          "format": {
            "type": "string",
            "description": "返回日期格式，如 yyyy-MM-dd HH:mm:ss",
            "default": "yyyy-MM-dd"
          }
        }
      }
    },
    {
      "name": "datetime_diff",
      "description": "计算两个日期之间的天数/小时数/分钟数差异。",
      "inputSchema": {
        "type": "object",
        "properties": {
          "start_date": {"type": "string", "description": "开始日期，格式 yyyy-MM-dd 或 yyyy-MM-dd HH:mm:ss"},
          "end_date": {"type": "string", "description": "结束日期，格式同start_date"},
          "unit": {
            "type": "string",
            "enum": ["days", "hours", "minutes", "seconds"],
            "description": "返回差异的单位",
            "default": "days"
          }
        },
        "required": ["start_date", "end_date"]
      }
    }
  ]
}
```

---

### 插件8：知识库检索（Knowledge Retriever）

**描述**：允许Agent跨知识库检索相关内容，支持全文搜索、向量搜索、混合搜索。区别于Agent自身的RAG检索，此工具允许Agent**主动调用其他知识库**或进行**精细化的检索控制**。

**实现方式**：基于LiteKnow已有的RAG引擎（Milvus向量库 + ElasticSearch全文索引），复用现有的检索接口。

**工具定义**：
```json
{
  "tools": [
    {
      "name": "knowledge_search",
      "description": "在企业知识库中搜索相关内容，支持全文搜索和语义搜索。用于查找制度文档、技术手册、FAQ等知识库内容。",
      "inputSchema": {
        "type": "object",
        "properties": {
          "query": {
            "type": "string",
            "description": "搜索关键词或问题"
          },
          "knowledge_space_ids": {
            "type": "array",
            "items": {"type": "integer"},
            "description": "限定搜索的知识空间ID列表（空表示搜索全部有权限的知识空间）"
          },
          "search_type": {
            "type": "string",
            "enum": ["hybrid", "vector", "keyword"],
            "description": "搜索方式：hybrid-混合搜索, vector-语义搜索, keyword-关键词搜索",
            "default": "hybrid"
          },
          "top_k": {
            "type": "integer",
            "description": "返回结果数量",
            "default": 5,
            "maximum": 20
          },
          "min_score": {
            "type": "number",
            "description": "最低相关度分数（0-1），低于此分数的结果不返回",
            "default": 0.3
          }
        },
        "required": ["query"]
      }
    },
    {
      "name": "knowledge_list_spaces",
      "description": "列出用户有权限访问的知识空间列表。",
      "inputSchema": {
        "type": "object",
        "properties": {}
      }
    }
  ]
}
```

---

### 插件9：文档生成工具（Document Generator）

**描述**：根据结构化数据自动生成Word文档、Excel报表、PDF文件。适用于生成周报、合同、报告等标准化文档。

**实现方式**：基于Apache POI（Word/Excel）和iText（PDF），配合预置模板引擎实现。模板由管理员在插件配置时上传。

**安全约束**：
- 生成的文档大小不超过50MB
- 不支持读取本地文件系统（仅生成新文件）
- 生成的文件存储在LiteKnow的文件存储中，可配置保留时间

**工具定义**：
```json
{
  "tools": [
    {
      "name": "doc_generate_word",
      "description": "根据模板和数据生成Word文档（.docx）。使用预置的Word模板，填充数据后生成文档。适用场景：周报、合同、公文等。",
      "inputSchema": {
        "type": "object",
        "properties": {
          "template_name": {
            "type": "string",
            "description": "模板名称（管理员预置的Word模板文件）"
          },
          "data": {
            "type": "object",
            "description": "模板填充数据，key为模板中的占位符名称，value为填充值"
          },
          "output_name": {
            "type": "string",
            "description": "输出文件名（不包含扩展名，系统自动追加.docx）"
          }
        },
        "required": ["template_name", "data", "output_name"]
      }
    },
    {
      "name": "doc_generate_excel",
      "description": "根据数据生成Excel报表（.xlsx）。适用于数据导出、统计报表等场景。",
      "inputSchema": {
        "type": "object",
        "properties": {
          "sheets": {
            "type": "array",
            "description": "Sheet定义列表",
            "items": {
              "type": "object",
              "properties": {
                "sheet_name": {"type": "string", "description": "Sheet名称"},
                "headers": {
                  "type": "array",
                  "items": {"type": "string"},
                  "description": "列标题"
                },
                "rows": {
                  "type": "array",
                  "items": {
                    "type": "array",
                    "items": {"type": "string"}
                  },
                  "description": "数据行，每行为与headers对应的值数组"
                }
              },
              "required": ["sheet_name", "headers", "rows"]
            }
          }
        },
        "required": ["sheets"]
      }
    },
    {
      "name": "doc_export_csv",
      "description": "将表格数据导出为CSV文件，适用于数据迁移和Excel打开。",
      "inputSchema": {
        "type": "object",
        "properties": {
          "headers": {
            "type": "array",
            "items": {"type": "string"},
            "description": "列标题"
          },
          "rows": {
            "type": "array",
            "items": {
              "type": "array",
              "items": {"type": "string"}
            },
            "description": "数据行"
          },
          "delimiter": {
            "type": "string",
            "description": "分隔符，默认逗号",
            "default": ","
          }
        },
        "required": ["headers", "rows"]
      }
    }
  ]
}
```

---

### 插件10：数据聚合查询（Data Aggregator）

**描述**：允许Agent跨多个数据源进行聚合查询，支持从数据库和知识库联合获取信息并进行简单统计分析。

**实现方式**：基于数据库查询器+知识库检索的组合能力，在MCP Server内部实现简单的数据合并与聚合逻辑（COUNT/SUM/AVG/MAX/MIN）。

**工具定义**：
```json
{
  "tools": [
    {
      "name": "aggregate_query",
      "description": "跨数据源聚合查询，支持从数据库和知识库联合获取数据并做统计分析。适用于需要同时查制度文档和业务数据的复杂场景。",
      "inputSchema": {
        "type": "object",
        "properties": {
          "question": {
            "type": "string",
            "description": "自然语言描述需要查询的问题，例如：『各区域销售人员的KPI完成情况，并比对销售制度中的考核标准』"
          },
          "data_sources": {
            "type": "array",
            "items": {"type": "string", "enum": ["database", "knowledge"]},
            "description": "数据来源：database-业务数据库, knowledge-知识库",
            "default": ["database", "knowledge"]
          }
        },
        "required": ["question"]
      }
    },
    {
      "name": "statistics_calc",
      "description": "对一组数据进行简单的统计分析，支持求和、平均值、最大值、最小值、计数、分组统计。",
      "inputSchema": {
        "type": "object",
        "properties": {
          "values": {
            "type": "array",
            "items": {"type": "number"},
            "description": "数值数组"
          },
          "operations": {
            "type": "array",
            "items": {"type": "string", "enum": ["sum", "avg", "max", "min", "count"]},
            "description": "需要计算的统计项",
            "default": ["sum", "avg", "max", "min"]
          },
          "group_by": {
            "type": "array",
            "items": {"type": "string"},
            "description": "分组标签（可选，传入与values等长的标签数组进行分组统计）"
          }
        },
        "required": ["values", "operations"]
      }
    }
  ]
}
```

---

## 四、插件部署架构

所有预制插件以**MCP Server进程**的形式运行，支持两种部署方式：

### 方式一：内置插件（stdio模式）

```
LiteKnow主进程
    │
    ├── MCP Engine
    │       │
    │       ├── stdio ─── 插件进程 #1（数据库查询器）
    │       ├── stdio ─── 插件进程 #2（文件管理器）
    │       ├── stdio ─── 插件进程 #3（日期时间工具）
    │       └── stdio ─── 插件进程 #4（通知发送器）
    │
    ├── 企业联接器服务
    └── 其他服务
```

### 方式二：独立部署插件（SSE模式——推荐）

```
LiteKnow主进程                    独立插件服务器
    │                                    │
    ├── MCP Engine                       ├── 插件容器（Plugin Container）
    │       │                            │       ├── SSE /plugin/db-query
    │       ├── SSE ─────────────────────►│       ├── SSE /plugin/file-mgr
    │       ├── SSE ─────────────────────►│       ├── SSE /plugin/notification
    │       ├── SSE ─────────────────────►│       └── SSE /plugin/doc-gen
    │       │                            │
    │       └── SSE ─────────────────────►│   统一认证、限流、审计层
    │                                     └── 共享连接池
    ├── 企业联接器服务
    └── 其他服务
```

**推荐方案**：采用方式二独立部署，原因：
1. 插件进程与主进程隔离，单个插件崩溃不影响主系统
2. 支持插件独立扩缩容
3. 便于插件的热加载和版本升级
4. 可通过统一的插件网关实现认证和限流

---

## 五、插件市场集成

预制插件通过插件市场进行分发和管理：

```
插件市场（Plugin Market）
    │
    ├── 预装插件（系统内置，安装即用）
    │   ├── 日期时间工具 ★
    │   ├── 数据库查询器 ★
    │   ├── 知识库检索 ★
    │   └── 通知消息发送
    │
    ├── 推荐安装（一键安装，需配置）
    │   ├── 企业通讯录查询（需配置联接器）
    │   ├── 数据库写入器（需配置白名单）
    │   ├── HTTP请求工具（需配置域名白名单）
    │   └── 文件管理器（需配置目录）
    │
    └── 高级插件（按需购买/定制）
        ├── 文档生成工具（需上传模板）
        └── 数据聚合查询（需配置数据源）
```

**插件状态流转**：
```
未安装 ──→ 已安装（未配置） ──→ 已配置（已启用） ──→ 运行中
                 │                      │
                 └── 已卸载 ←──── 已禁用 ←──┘
```

---

## 六、与实施路线的衔接

预制插件的开发纳入阶段四（商业化阶段），但**高优先级的插件提前到阶段二三**：

| 阶段 | 插件 | 优先级 |
|------|------|--------|
| 阶段二（引擎集成） | 日期时间工具、知识库检索 | P0 — 用于验证Agent+MCP集成链路 |
| 阶段三（高级能力） | 数据库查询器、通知消息发送 | P0 — 典型的企业级场景 |
| 阶段四（商业化） | 数据库写入器、企业通讯录查询、HTTP请求工具、文件管理器、文档生成工具、数据聚合查询 | P1 — 按市场需求排序 |
