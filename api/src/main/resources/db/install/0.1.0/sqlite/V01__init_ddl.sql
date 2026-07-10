-- ============================================================
-- LiteKnow 数据库结构 (SQLite 版) — DDL 部分
-- 版本: 0.1.0 (初装脚本)
-- Flyway Migration: V1__init_ddl.sql
-- ============================================================

DROP TABLE IF EXISTS sys_user;
CREATE TABLE sys_user (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID
    username        TEXT    NOT NULL,                                       -- 用户名
    password        TEXT    NOT NULL,                                       -- 密码（加密）
    nickname        TEXT    DEFAULT NULL,                                   -- 昵称
    email           TEXT    DEFAULT NULL,                                   -- 邮箱
    phone           TEXT    DEFAULT NULL,                                   -- 手机号
    avatar          TEXT    DEFAULT NULL,                                   -- 头像地址
    role_id         INTEGER DEFAULT NULL,                                   -- 角色 ID
    status          INTEGER NOT NULL DEFAULT 1,                             -- 状态：1-正常，0-禁用
    last_login_time TEXT    DEFAULT NULL,                                   -- 最后登录时间
    created_by      INTEGER DEFAULT NULL,                                   -- 创建者 ID
    updated_by      INTEGER DEFAULT NULL,                                   -- 更新者 ID
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 更新时间
    deleted         INTEGER NOT NULL DEFAULT 0,                             -- 删除标记：0-未删除，1-已删除
    need_pwd_change  INTEGER DEFAULT 0,                                      -- 是否需要改密
    password_set_at  TEXT    DEFAULT NULL,                                    -- 密码设置时间
    UNIQUE (username)
);

DROP TABLE IF EXISTS sys_role;
CREATE TABLE sys_role (
    id          INTEGER PRIMARY KEY,                                        -- 主键 ID
    role_name   TEXT    NOT NULL,                                           -- 角色名称
    role_code   TEXT    DEFAULT NULL,                                       -- 角色编码
    description TEXT    DEFAULT NULL,                                       -- 角色描述
    status      INTEGER NOT NULL DEFAULT 1,                                 -- 状态：1-正常，0-禁用
    created_by  INTEGER DEFAULT NULL,                                       -- 创建者 ID
    updated_by  INTEGER DEFAULT NULL,                                       -- 更新者 ID
    created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),     -- 创建时间
    updated_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),     -- 更新时间
    UNIQUE (role_code)
);

DROP TABLE IF EXISTS sys_permission;
CREATE TABLE sys_permission (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID
    permission_name TEXT    DEFAULT NULL,                                   -- 权限名称
    permission_code TEXT    DEFAULT NULL,                                   -- 权限编码
    type            INTEGER DEFAULT NULL,                                   -- 权限类型：menu-菜单，button-按钮，api-接口
    parent_id       INTEGER NOT NULL DEFAULT 0,                             -- 父级权限 ID
    path            TEXT    DEFAULT NULL,                                   -- 路径
    icon            TEXT    DEFAULT NULL,                                   -- 图标
    sort_order      INTEGER NOT NULL DEFAULT 0,                             -- 排序号
    created_by      INTEGER DEFAULT NULL,                                   -- 创建者 ID
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    UNIQUE (permission_code)
);

DROP TABLE IF EXISTS sys_role_permission;
CREATE TABLE sys_role_permission (
    id             INTEGER PRIMARY KEY,                                     -- 主键 ID
    role_id        INTEGER NOT NULL,                                        -- 角色 ID
    permission_id  INTEGER NOT NULL,                                        -- 权限 ID
    created_by     INTEGER DEFAULT NULL,                                    -- 创建者 ID
    updated_by     INTEGER DEFAULT NULL,                                    -- 更新者 ID
    created_at     TEXT    NOT NULL DEFAULT (datetime('now','localtime')),  -- 创建时间
    updated_at     TEXT    NOT NULL DEFAULT (datetime('now','localtime')),  -- 更新时间
    UNIQUE (role_id, permission_id)
);

DROP TABLE IF EXISTS sys_log;
CREATE TABLE sys_log (
    id          INTEGER PRIMARY KEY,                                        -- 主键 ID
    user_id     INTEGER DEFAULT NULL,                                       -- 用户 ID
    username    TEXT    DEFAULT NULL,                                       -- 用户名
    operation   TEXT    DEFAULT NULL,                                       -- 操作名称
    method      TEXT    DEFAULT NULL,                                       -- 请求方法
    params      TEXT    DEFAULT NULL,                                       -- 请求参数
    ip          TEXT    DEFAULT NULL,                                       -- IP 地址
    status      INTEGER DEFAULT NULL,                                       -- 状态：1-成功，0-失败
    error_msg   TEXT    DEFAULT NULL,                                       -- 错误信息
    duration    INTEGER DEFAULT NULL,                                       -- 耗时（毫秒）
    created_by  INTEGER DEFAULT NULL,                                       -- 创建者 ID
    created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))      -- 创建时间
);

DROP TABLE IF EXISTS kb_knowledge_base;
CREATE TABLE kb_knowledge_base (
    id                  INTEGER PRIMARY KEY,                                -- 主键 ID
    name                TEXT    NOT NULL,                                   -- 知识库名称
    description         TEXT    DEFAULT NULL,                               -- 描述
    category            TEXT    DEFAULT NULL,                               -- 分类
    parent_id           INTEGER DEFAULT NULL,                               -- 父级 ID，用于多级知识空间
    user_id             INTEGER DEFAULT NULL,                               -- 用户 ID
    creator_id          INTEGER DEFAULT NULL,                               -- 创建者 ID
    permission_strategy TEXT    DEFAULT 'private',                          -- 权限策略：private-私有，public-公开，inherited-继承
    doc_count           INTEGER NOT NULL DEFAULT 0,                         -- 文档数量
    chunk_count         INTEGER NOT NULL DEFAULT 0,                         -- 分块数量
    status              INTEGER NOT NULL DEFAULT 1,                         -- 状态：1-正常，0-禁用
    chunk_strategy      TEXT    DEFAULT 'smart',                            -- 分块策略：fixed-固定长度，paragraph-段落，smart-智能分割，table-表格专用
    chunk_size          INTEGER DEFAULT 500,                                -- 分块大小（字符数）
    overlap_size        INTEGER DEFAULT 50,                                 -- 重叠大小（字符数）
    separator           TEXT    DEFAULT '\n\n',                             -- 段落分隔符
    search_mode         TEXT    DEFAULT 'hybrid',                           -- 检索模式：semantic-语义，hybrid-混合，keyword-关键词
    similarity_threshold REAL   DEFAULT 0.3,                                -- 相似度阈值
    top_k               INTEGER DEFAULT 10,                                 -- 检索返回数量
    enable_cleaning     INTEGER DEFAULT 1,                                  -- 是否启用文本清洗
    remove_headers_footers INTEGER DEFAULT 0,                               -- 是否去除页眉页脚
    remove_empty_lines  INTEGER DEFAULT 1,                                  -- 是否去除空行
    merge_short_paragraphs INTEGER DEFAULT 1,                               -- 是否合并短段落
    created_by          INTEGER DEFAULT NULL,                               -- 创建者 ID
    updated_by          INTEGER DEFAULT NULL,                               -- 更新者 ID
    created_at          TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at          TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 更新时间
    deleted             INTEGER NOT NULL DEFAULT 0                          -- 删除标记：0-未删除，1-已删除
);

DROP TABLE IF EXISTS kb_document;
CREATE TABLE kb_document (
    id                INTEGER PRIMARY KEY,                                  -- 主键 ID
    knowledge_base_id INTEGER DEFAULT NULL,                                 -- 知识库 ID
    space_id          INTEGER DEFAULT NULL,                                 -- 知识空间 ID
    name              TEXT    DEFAULT NULL,                                 -- 文档名称
    content           TEXT    DEFAULT NULL,                                 -- 文档内容
    file_path         TEXT    DEFAULT NULL,                                 -- 文件路径
    file_type         TEXT    DEFAULT NULL,                                 -- 文件类型
    file_size         INTEGER DEFAULT NULL,                                 -- 文件大小（字节）
    chunk_count       INTEGER NOT NULL DEFAULT 0,                           -- 分块数量
    parse_status      INTEGER NOT NULL DEFAULT 0,                           -- 解析状态：0-待解析，1-解析中，2-已完成，3-失败
    parse_error       TEXT    DEFAULT NULL,                                 -- 解析错误信息
    version           INTEGER DEFAULT 1,                                    -- 版本号
    status            TEXT    DEFAULT 'active',                             -- 状态：active-正常，archived-归档，deleted-已删除
    source            TEXT    DEFAULT NULL,                                 -- 来源标识：confluence://space/pageId 或 local
    user_id           INTEGER DEFAULT NULL,                                 -- 用户 ID
    creator_id        INTEGER DEFAULT NULL,                                 -- 创建者 ID
    created_by        INTEGER DEFAULT NULL,                                 -- 创建者 ID
    updated_by        INTEGER DEFAULT NULL,                                 -- 更新者 ID
    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 更新时间
    deleted           INTEGER NOT NULL DEFAULT 0                            -- 删除标记：0-未删除，1-已删除
);

DROP TABLE IF EXISTS kb_chunk;
CREATE TABLE kb_chunk (
    id                INTEGER PRIMARY KEY,                                  -- 主键 ID
    document_id       INTEGER NOT NULL,                                     -- 文档 ID
    knowledge_base_id INTEGER NOT NULL,                                     -- 知识库 ID
    content           TEXT    NOT NULL,                                     -- 分块内容
    chunk_index       INTEGER DEFAULT NULL,                                 -- 分块序号
    vector_id         TEXT    DEFAULT NULL,                                 -- 向量 ID
    token_count       INTEGER DEFAULT NULL,                                 -- Token 数量
    metadata          TEXT    DEFAULT NULL,                                 -- 元数据（JSON）
    status            TEXT    DEFAULT 'active',                             -- 状态：active-启用，disabled-禁用
    created_by        INTEGER DEFAULT NULL,                                 -- 创建者 ID
    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')) -- 创建时间
);

DROP TABLE IF EXISTS ft_dataset;
CREATE TABLE ft_dataset (
    id          INTEGER PRIMARY KEY,                                        -- 主键 ID
    name        TEXT    NOT NULL,                                           -- 数据集名称
    description TEXT    DEFAULT NULL,                                       -- 数据集描述
    file_path   TEXT    DEFAULT NULL,                                       -- 文件路径
    data_count  INTEGER NOT NULL DEFAULT 0,                                 -- 数据数量
    format      TEXT    DEFAULT NULL,                                       -- 格式：jsonl/json/csv
    user_id     INTEGER DEFAULT NULL,                                       -- 用户 ID
    status      INTEGER NOT NULL DEFAULT 1,                                 -- 状态
    created_by  INTEGER DEFAULT NULL,                                       -- 创建者 ID
    updated_by  INTEGER DEFAULT NULL,                                       -- 更新者 ID
    created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),     -- 创建时间
    updated_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))      -- 更新时间
);

DROP TABLE IF EXISTS ft_task;
CREATE TABLE ft_task (
    id                      INTEGER PRIMARY KEY,                            -- 主键 ID
    name                    TEXT    DEFAULT NULL,                           -- 任务名称
    dataset_id              INTEGER DEFAULT NULL,                           -- 数据集 ID
    base_model              TEXT    DEFAULT NULL,                           -- 基础模型
    output_model            TEXT    DEFAULT NULL,                           -- 输出模型名称
    method                  TEXT    DEFAULT 'qlora_4bit',                   -- 训练方法: lora/qlora_4bit/qlora_8bit
    learning_rate           REAL    NOT NULL DEFAULT 0.00020000,            -- 学习率
    epochs                  INTEGER NOT NULL DEFAULT 3,                     -- 训练轮数
    batch_size              INTEGER NOT NULL DEFAULT 4,                     -- 批次大小
    gradient_accumulation_steps INTEGER DEFAULT 1,                          -- 梯度累积步数
    lora_rank               INTEGER NOT NULL DEFAULT 64,                    -- LoRA rank
    lora_alpha              INTEGER NOT NULL DEFAULT 128,                   -- LoRA alpha
    max_seq_length          INTEGER NOT NULL DEFAULT 2048,                  -- 最大序列长度
    gradient_checkpointing  INTEGER NOT NULL DEFAULT 1,                     -- 梯度检查点
    status                  INTEGER NOT NULL DEFAULT 0,                     -- 状态：0=pending/1=running/2=completed/3=failed/4=stopped
    progress                INTEGER NOT NULL DEFAULT 0,                     -- 进度（0-100）
    current_epoch           INTEGER DEFAULT 0,                              -- 当前轮次
    current_step            INTEGER DEFAULT 0,                              -- 当前步数
    total_steps             INTEGER DEFAULT 0,                              -- 总步数
    current_loss            REAL    DEFAULT 0,                              -- 当前Loss
    error_msg               TEXT    DEFAULT NULL,                           -- 错误信息
    output_path             TEXT    DEFAULT NULL,                           -- 训练完成的模型路径
    started_at              TEXT    DEFAULT NULL,                           -- 开始时间
    finished_at             TEXT    DEFAULT NULL,                           -- 结束时间
    elapsed_seconds         INTEGER DEFAULT 0,                              -- 耗时秒数
    user_id                 INTEGER DEFAULT NULL,                           -- 创建者 ID
    created_by              INTEGER DEFAULT NULL,                           -- 创建者 ID
    updated_by              INTEGER DEFAULT NULL,                           -- 更新者 ID
    created_at              TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at              TEXT    NOT NULL DEFAULT (datetime('now','localtime')) -- 更新时间
);

DROP TABLE IF EXISTS qa_conversation;
CREATE TABLE qa_conversation (
    id                INTEGER PRIMARY KEY,                                  -- 主键 ID
    title             TEXT    DEFAULT NULL,                                 -- 会话标题
    user_id           INTEGER NOT NULL,                                     -- 用户 ID
    knowledge_base_id INTEGER DEFAULT NULL,                                 -- 知识库 ID
    message_count     INTEGER NOT NULL DEFAULT 0,                           -- 消息数量
    created_by        INTEGER DEFAULT NULL,                                 -- 创建者 ID
    updated_by        INTEGER DEFAULT NULL,                                 -- 更新者 ID
    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')) -- 更新时间
);

DROP TABLE IF EXISTS qa_message;
CREATE TABLE qa_message (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID
    conversation_id INTEGER NOT NULL,                                       -- 会话 ID
    role            TEXT    NOT NULL,                                       -- 角色：user/assistant/system
    content         TEXT    NOT NULL,                                       -- 消息内容
    sources         TEXT    DEFAULT NULL,                                   -- 来源信息（JSON）
    token_count     INTEGER DEFAULT NULL,                                   -- Token 数量
    duration        INTEGER DEFAULT NULL,                                   -- 耗时（毫秒）
    created_by      INTEGER DEFAULT NULL,                                   -- 创建者 ID
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))  -- 创建时间
);

DROP TABLE IF EXISTS ai_employee;
CREATE TABLE ai_employee (
    id                       INTEGER PRIMARY KEY,                                    -- 主键 ID
    name                     TEXT    NOT NULL,                                       -- 智能体名称
    employee_no              INTEGER DEFAULT NULL,                                   -- 员工编号
    role                     TEXT    DEFAULT '助手',                                   -- 角色定位
    description              TEXT    DEFAULT NULL,                                   -- 描述
    prompt_template_code     TEXT    DEFAULT NULL,                                   -- 关联的 sys_prompt_template.code
    knowledge_space_ids      TEXT    DEFAULT '',                                     -- 关联知识库 ID 列表，逗号分隔
    avatar                   TEXT    DEFAULT '',                                     -- 头像图标名称
    opening_greeting_enabled INTEGER DEFAULT 0,                                      -- 是否启用开场白
    opening_welcome          TEXT    DEFAULT NULL,                                   -- 欢迎语内容
    opening_questions        TEXT    DEFAULT NULL,                                   -- 推荐问题列表(JSON)
    push_opening_guidance    INTEGER DEFAULT 0,                                      -- 是否启用12h推送开场引导
    attachment_enabled       INTEGER DEFAULT 0,                                      -- 是否启用附件上传
    attachment_allowed_types TEXT    DEFAULT '',                                     -- 允许上传的文件类型
    attachment_max_size      INTEGER DEFAULT 20,                                     -- 单个文件最大大小(MB)
    model_config_id          INTEGER DEFAULT NULL,                                   -- 关联的模型配置 ID
    ai_position_id           INTEGER DEFAULT NULL,                                   -- FK → ai_position.id
    status                   TEXT    DEFAULT 'active',                               -- 状态：active-启用，inactive-禁用
    creator_id               INTEGER NOT NULL,                                       -- 创建者 ID
    updated_by               INTEGER DEFAULT NULL,                                   -- 更新者 ID
    created_at               TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at               TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 更新时间
    code                     TEXT    DEFAULT NULL                                    -- 智能体编码
);

DROP TABLE IF EXISTS ai_position;
CREATE TABLE ai_position (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID
    name            TEXT    NOT NULL,                                       -- 岗位名称
    role            TEXT    DEFAULT '助手',                                   -- 角色定位
    description     TEXT    DEFAULT NULL,                                   -- 岗位描述
    prompt_template_code TEXT DEFAULT NULL,                                   -- 关联的 sys_prompt_template.code
    category        TEXT    DEFAULT 'custom',                               -- 岗位分类
    icon            TEXT    DEFAULT 'Bot',                                  -- 图标名称
    tags            TEXT    DEFAULT '',                                     -- 标签，逗号分隔
    is_system       INTEGER NOT NULL DEFAULT 0,                             -- 是否系统预置
    opening_greeting_enabled INTEGER DEFAULT 0,                             -- 是否启用开场白
    opening_welcome TEXT    DEFAULT NULL,                                   -- 欢迎语内容
    opening_questions TEXT   DEFAULT NULL,                                  -- 推荐问题列表(JSON)
    push_opening_guidance INTEGER DEFAULT 0,                                -- 是否启用12h推送开场引导
    creator_id      INTEGER DEFAULT NULL,                                   -- 创建者 ID（用户自定义）
    usage_count     INTEGER DEFAULT 0,                                      -- 使用次数
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))  -- 更新时间
);

DROP TABLE IF EXISTS mcp_plugin;
CREATE TABLE mcp_plugin (
    id                INTEGER PRIMARY KEY,                               -- 主键 ID
    name              TEXT    NOT NULL,                                  -- 名称
    description       TEXT    DEFAULT NULL,                              -- 描述
    version           TEXT    NOT NULL,                                  -- 版本号
    category          TEXT    DEFAULT NULL,                              -- 分类
    status            TEXT    DEFAULT 'active',                          -- 状态：active=可用, deprecated=已弃用, pending=待审核
    price             REAL    DEFAULT 0,                                 -- 价格
    is_free           INTEGER DEFAULT 0,                                 -- 是否免费
    subscription_type TEXT    DEFAULT 'free',                            -- 订阅类型
    icon              TEXT    DEFAULT NULL,                              -- 图标(emoji)
    tags              TEXT    DEFAULT NULL,                              -- 标签(JSON数组)
    author            TEXT    DEFAULT NULL,                              -- 作者
    jar_key           TEXT    DEFAULT NULL,                              -- JAR文件存储key
    is_market         INTEGER DEFAULT 0,                                 -- 来源：1=官网市场, 0=企业自建
    plugin_key        TEXT    DEFAULT NULL,                              -- 插件唯一标识
    launch_type       TEXT    DEFAULT 'jar',                             -- 启动类型：jar/python
    md5               TEXT    DEFAULT NULL,                              -- JAR文件MD5
    file_size         INTEGER DEFAULT NULL,                              -- JAR文件大小(字节)
    config_schema     TEXT    DEFAULT NULL,                              -- 配置字段定义(JSON)
    tool_definitions  TEXT    DEFAULT NULL,                              -- 工具定义(JSON)
    readme            TEXT    DEFAULT NULL,                              -- 插件简介（Markdown 格式）
    created_by        INTEGER DEFAULT NULL,                              -- 创建者 ID
    updated_by        INTEGER DEFAULT NULL,                              -- 更新者 ID
    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')) -- 更新时间
);

DROP TABLE IF EXISTS mcp_agent_binding;
DROP TABLE IF EXISTS mcp_my_tool;
DROP TABLE IF EXISTS mcp_plugin_instance;
DROP TABLE IF EXISTS mcp_call_log;
DROP TABLE IF EXISTS mcp_server;

CREATE TABLE IF NOT EXISTS mcp_server (
    id                INTEGER PRIMARY KEY,                                    -- 主键 ID（雪花算法）
    name              TEXT    NOT NULL,                                       -- 名称
    description       TEXT    DEFAULT NULL,                                   -- 描述
    version           TEXT    DEFAULT NULL,                                   -- 版本
    transport_type    TEXT    DEFAULT NULL,                                   -- 传输协议：stdio / sse / streamable_http
    command           TEXT    DEFAULT NULL,                                   -- stdio 启动命令
    working_dir       TEXT    DEFAULT NULL,                                   -- 工作目录
    env_vars          TEXT    DEFAULT NULL,                                   -- 环境变量（JSON）
    server_url        TEXT    DEFAULT NULL,                                   -- SSE 服务地址
    health_check_url  TEXT    DEFAULT NULL,                                   -- 健康检查地址
    auth_type         TEXT    DEFAULT NULL,                                   -- 认证类型：none/api_key/basic/bearer/oauth2
    auth_config       TEXT    DEFAULT NULL,                                   -- 认证配置（JSON）
    status            TEXT    DEFAULT NULL,                                   -- 运行状态：running/stopped/error
    error_message     TEXT    DEFAULT NULL,                                   -- 最近错误信息
    last_heartbeat    TEXT    DEFAULT NULL,                                   -- 最近心跳时间
    category          TEXT    DEFAULT NULL,                                   -- 分类
    visibility        TEXT    DEFAULT NULL,                                   -- 可见范围：private/public
    allowed_agents    TEXT    DEFAULT NULL,                                   -- 允许调用的 Agent ID 列表（逗号分隔）
    allowed_users     TEXT    DEFAULT NULL,                                   -- 允许调用的用户 ID 列表（逗号分隔）
    rate_limit        INTEGER DEFAULT NULL,                                  -- 每秒最大调用次数
    timeout_ms        INTEGER DEFAULT NULL,                                  -- 超时时间（毫秒）
    retry_count       INTEGER DEFAULT NULL,                                  -- 失败重试次数
    retry_interval    INTEGER DEFAULT NULL,                                  -- 重试间隔（毫秒）
    is_system         INTEGER DEFAULT NULL,                                  -- 是否系统预制
    icon              TEXT    DEFAULT NULL,                                  -- 图标
    tags              TEXT    DEFAULT NULL,                                  -- 标签（逗号分隔）
    source_type       TEXT    DEFAULT NULL,                                  -- 来源类型：native/connector/openapi
    source_id         TEXT    DEFAULT NULL,                                  -- 来源 ID
    connector_id      INTEGER DEFAULT NULL,                                 -- 关联的企业联接器 ID
    data_level        TEXT    DEFAULT NULL,                                  -- 数据敏感级别：PUBLIC/AGGREGATED/SENSITIVE
    created_by        INTEGER DEFAULT NULL,                                  -- 创建者 ID
    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime'))  -- 更新时间
);

CREATE TABLE IF NOT EXISTS mcp_call_log (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID
    session_id      TEXT    DEFAULT NULL,                                   -- 会话 ID
    agent_id        INTEGER DEFAULT NULL,                                   -- Agent ID
    tool_name       TEXT    DEFAULT NULL,                                   -- 工具名称
    input_params    TEXT    DEFAULT NULL,                                   -- 输入参数（JSON）
    output_result   TEXT    DEFAULT NULL,                                   -- 输出结果（JSON）
    status          TEXT    DEFAULT NULL,                                   -- 状态：success/failed
    error_message   TEXT    DEFAULT NULL,                                   -- 错误信息
    duration_ms     INTEGER DEFAULT NULL,                                   -- 耗时（毫秒）
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))  -- 创建时间
);

CREATE TABLE IF NOT EXISTS mcp_plugin_instance (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID（雪花算法）
    plugin_id       INTEGER DEFAULT NULL,                                   -- FK → mcp_plugin.id
    server_type     TEXT    DEFAULT NULL,                                   -- 宿主类型：python / java
    server_id       INTEGER DEFAULT NULL,                                   -- FK → mcp_server.id
    name            TEXT    DEFAULT NULL,                                   -- 实例名称
    config_json     TEXT    DEFAULT NULL,                                   -- 实例配置（加密JSON）
    status          TEXT    DEFAULT NULL,                                   -- 运行状态：running/stopped/error
    created_by      INTEGER DEFAULT NULL,                                   -- 创建者 ID
    updated_by      INTEGER DEFAULT NULL,                                   -- 更新者 ID
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))  -- 更新时间
);

CREATE TABLE IF NOT EXISTS mcp_my_tool (
    id                    INTEGER PRIMARY KEY,                              -- 主键 ID（雪花算法）
    name                  TEXT    NOT NULL,                                 -- 工具名称
    description           TEXT    DEFAULT NULL,                             -- 工具描述
    input_schema          TEXT    DEFAULT NULL,                             -- 输入参数 JSON Schema
    output_schema         TEXT    DEFAULT NULL,                             -- 输出结果 JSON Schema
    source_type           TEXT    DEFAULT NULL,                             -- 来源：plugin_instance / self_registered
    instance_id           INTEGER DEFAULT NULL,                             -- FK → mcp_plugin_instance.id
    server_id             INTEGER DEFAULT NULL,                             -- FK → mcp_server.id
    is_enabled            INTEGER DEFAULT NULL,                             -- 是否启用
    risk_level            TEXT    DEFAULT NULL,                             -- 风险等级：read/write/action/external/dangerous
    requires_confirmation INTEGER DEFAULT NULL,                             -- 是否需要用户确认
    visibility            TEXT    DEFAULT NULL,                             -- 可见性：public/guarded/internal/admin
    allowed_modes         TEXT    DEFAULT NULL,                             -- 允许运行模式，逗号分隔
    rate_limit            INTEGER DEFAULT NULL,                             -- 工具级每秒限流
    created_at            TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at            TEXT    NOT NULL DEFAULT (datetime('now','localtime'))  -- 更新时间
);

CREATE TABLE IF NOT EXISTS mcp_agent_binding (
    id            INTEGER PRIMARY KEY,                                      -- 主键 ID（雪花算法）
    agent_id      INTEGER NOT NULL,                                        -- Agent ID
    instance_id   INTEGER DEFAULT NULL,                                    -- MCP Plugin Instance ID
    tool_ids      TEXT    DEFAULT NULL,                                    -- 可用 Tool ID 列表（逗号分隔，空=全部）
    is_enabled    INTEGER DEFAULT NULL,                                    -- 是否启用
    created_at    TEXT    NOT NULL DEFAULT (datetime('now','localtime'))    -- 创建时间
);

DROP TABLE IF EXISTS wf_workflow;
CREATE TABLE wf_workflow (
    id          INTEGER PRIMARY KEY,                                        -- 主键 ID
    name        TEXT    NOT NULL,                                           -- 工作流名称
    description TEXT    DEFAULT NULL,                                       -- 描述
    nodes       TEXT    DEFAULT NULL,                                       -- 节点配置
    edges       TEXT    DEFAULT NULL,                                       -- 边配置
    config      TEXT    DEFAULT NULL,                                       -- 工作流全局配置（变量、参数等）
    version     INTEGER DEFAULT 1,                                          -- 版本号
    status      TEXT    DEFAULT 'draft',                                    -- 状态：draft-草稿，published-已发布，disabled-已禁用
    creator_id  INTEGER NOT NULL,                                           -- 创建者 ID
    created_by  INTEGER DEFAULT NULL,                                       -- 创建者 ID
    updated_by  INTEGER DEFAULT NULL,                                       -- 更新者 ID
    created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),     -- 创建时间
    updated_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),     -- 更新时间
    next_run_time    TEXT    DEFAULT NULL,                                   -- 下次执行时间
    last_run_time    TEXT    DEFAULT NULL,                                   -- 最后执行时间
    total_runs       INTEGER DEFAULT 0,                                      -- 总执行次数
    success_rate     REAL    DEFAULT 0                                       -- 成功率
);

DROP TABLE IF EXISTS wf_execution;
CREATE TABLE wf_execution (
    id               INTEGER PRIMARY KEY,                                   -- 主键 ID
    workflow_id      INTEGER NOT NULL,                                      -- 工作流 ID
    status           TEXT    DEFAULT 'running',                             -- 状态：running-运行中，completed-已完成，failed-失败，cancelled-已取消
    input_data       TEXT    DEFAULT NULL,                                  -- 输入数据
    output_data      TEXT    DEFAULT NULL,                                  -- 输出数据
    error_message    TEXT    DEFAULT NULL,                                  -- 错误信息
    start_time       TEXT    DEFAULT NULL,                                  -- 开始时间
    end_time         TEXT    DEFAULT NULL,                                  -- 结束时间
    node_executions  TEXT    DEFAULT NULL,                                  -- 节点执行记录
    created_by       INTEGER DEFAULT NULL,                                  -- 创建者 ID
    created_at       TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    trigger_type     TEXT    DEFAULT 'manual',                                -- 触发方式：manual-手动，schedule-定时
    duration_ms      INTEGER DEFAULT NULL,                                    -- 执行耗时（毫秒）
    updated_by       INTEGER DEFAULT NULL,                                    -- 更新者 ID
    session_id       TEXT    DEFAULT NULL                                     -- 会话 ID
);

DROP TABLE IF EXISTS ec_connector;
CREATE TABLE ec_connector (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID
    name            TEXT    NOT NULL,                                       -- 联接器名称
    type            TEXT    NOT NULL,                                       -- 类型：erp/crm/oa/database 等
    description     TEXT    DEFAULT NULL,                                   -- 描述
    status          TEXT    DEFAULT 'disconnected',                         -- 状态：connected-已连接，disconnected-未连接，error-错误
    config          TEXT    DEFAULT NULL,                                   -- 配置信息
    sync_status     TEXT    DEFAULT 'synced',                               -- 同步状态：synced-已同步，syncing-同步中，failed-同步失败
    last_sync_time  TEXT    DEFAULT NULL,                                   -- 最后同步时间
    creator_id      INTEGER NOT NULL,                                       -- 创建者 ID
    created_by      INTEGER DEFAULT NULL,                                   -- 创建者 ID
    updated_by      INTEGER DEFAULT NULL,                                   -- 更新者 ID
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))  -- 更新时间
);

DROP TABLE IF EXISTS kb_permission;
CREATE TABLE kb_permission (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID
    space_id        INTEGER NOT NULL,                                       -- 知识空间 ID
    role_id         INTEGER DEFAULT NULL,                                   -- 角色 ID
    user_id         INTEGER DEFAULT NULL,                                   -- 用户 ID
    permission_type TEXT    NOT NULL,                                       -- 权限类型：read-读取，edit-编辑，manage-管理
    created_by      INTEGER DEFAULT NULL,                                   -- 创建者 ID
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))  -- 创建时间
);

DROP TABLE IF EXISTS kb_document_version;
CREATE TABLE kb_document_version (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID
    document_id     INTEGER NOT NULL,                                       -- 文档 ID
    version_num     INTEGER NOT NULL,                                       -- 版本号
    content_diff    TEXT    DEFAULT NULL,                                   -- 内容差异
    editor_id       INTEGER NOT NULL,                                       -- 编辑者 ID
    edit_time       TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 编辑时间
    operation_log   TEXT    DEFAULT NULL,                                   -- 操作日志
    created_by      INTEGER DEFAULT NULL                                    -- 创建者 ID
);

DROP TABLE IF EXISTS sys_user_role;
CREATE TABLE sys_user_role (
    id       INTEGER PRIMARY KEY,                                           -- 主键 ID
    user_id  INTEGER NOT NULL,                                              -- 用户 ID
    role_id  INTEGER NOT NULL,                                              -- 角色 ID
    created_by INTEGER DEFAULT NULL,                                        -- 创建者 ID
    updated_by INTEGER DEFAULT NULL,                                        -- 更新者 ID
    UNIQUE (user_id, role_id)
);

DROP TABLE IF EXISTS system_config;
CREATE TABLE system_config (
    id            INTEGER PRIMARY KEY,                                      -- 主键 ID
    config_key    TEXT    NOT NULL UNIQUE,                                  -- 配置键名
    config_value  TEXT    DEFAULT NULL,                                     -- 配置值
    config_type   TEXT    DEFAULT 'other',                                  -- 配置类型: platform/system/enterprise
    description   TEXT    DEFAULT NULL,                                     -- 配置描述
    created_by    INTEGER DEFAULT NULL,                                     -- 创建者 ID
    updated_by    INTEGER DEFAULT NULL,                                     -- 更新者 ID
    created_at    TEXT    DEFAULT (datetime('now', 'localtime')),           -- 创建时间
    updated_at    TEXT    DEFAULT (datetime('now', 'localtime'))            -- 更新时间
);
CREATE INDEX IF NOT EXISTS idx_system_config_type ON system_config(config_type);

DROP TABLE IF EXISTS sys_audit_log;
CREATE TABLE sys_audit_log (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID
    operation_type  TEXT    NOT NULL,                                       -- 操作类型：create/update/delete/train/deploy/rollback/sample
    operation       TEXT    NOT NULL,                                       -- 操作名称
    details         TEXT    DEFAULT NULL,                                   -- 操作详情
    target_type     TEXT    NOT NULL,                                       -- 目标类型：dataset/task/model/version/user/role/knowledge/workflow/connector/plugin
    target_id       TEXT    DEFAULT NULL,                                   -- 目标 ID
    target_name     TEXT    DEFAULT NULL,                                   -- 目标名称
    operator_id     INTEGER DEFAULT NULL,                                   -- 操作者 ID
    operator_name   TEXT    DEFAULT NULL,                                   -- 操作者名称
    operator_role   TEXT    DEFAULT NULL,                                   -- 操作者角色
    ip              TEXT    DEFAULT NULL,                                   -- IP 地址
    status          TEXT    DEFAULT 'success',                              -- 状态：success/failed/warning
    duration        INTEGER DEFAULT 0,                                      -- 耗时（毫秒）
    created_by      INTEGER DEFAULT NULL,                                   -- 创建者 ID
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))  -- 创建时间
);

DROP TABLE IF EXISTS kb_document_job;
CREATE TABLE kb_document_job (
    id                INTEGER PRIMARY KEY,                                  -- 主键 ID
    document_id       INTEGER NOT NULL,                                     -- 文档 ID
    knowledge_base_id INTEGER NOT NULL,                                     -- 知识库 ID
    file_key          TEXT    NOT NULL,                                     -- 对象存储 key
    status            TEXT    NOT NULL DEFAULT 'pending',                   -- 状态：pending/processing/completed/failed
    retry_count       INTEGER NOT NULL DEFAULT 0,                           -- 已重试次数
    max_retries       INTEGER NOT NULL DEFAULT 3,                           -- 最大重试次数
    progress          INTEGER NOT NULL DEFAULT 0,                           -- 进度 0-100
    current_step      TEXT    DEFAULT '',                                   -- 当前处理步骤描述
    error_message     TEXT    DEFAULT NULL,                                 -- 错误信息
    created_by        INTEGER DEFAULT NULL,                                 -- 创建者 ID
    updated_by        INTEGER DEFAULT NULL,                                 -- 更新者 ID
    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')) -- 更新时间
);

DROP TABLE IF EXISTS model_download_job;
CREATE TABLE model_download_job (
    id                INTEGER PRIMARY KEY,                                  -- 主键 ID
    model_id          TEXT    NOT NULL,                                     -- 模型标识 (如 qwen2.5-7b-ollama)
    model_name        TEXT    NOT NULL,                                     -- 模型显示名称
    engine            TEXT    NOT NULL DEFAULT 'ollama',                    -- 引擎类型: ollama / vllm / direct
    pull_name         TEXT    NOT NULL,                                     -- Ollama pull 名称或 HuggingFace repo_id
    status            TEXT    NOT NULL DEFAULT 'pending',                   -- 状态：pending/running/completed/failed
    retry_count       INTEGER NOT NULL DEFAULT 0,                           -- 已重试次数
    max_retries       INTEGER NOT NULL DEFAULT 3,                           -- 最大重试次数
    progress          INTEGER NOT NULL DEFAULT 0,                           -- 进度 0-100
    current_step      TEXT    DEFAULT '',                                   -- 当前步骤描述
    error_message     TEXT    DEFAULT NULL,                                 -- 错误信息
    created_by        INTEGER DEFAULT NULL,                                 -- 创建者用户ID
    updated_by        INTEGER DEFAULT NULL,                                 -- 更新者 ID
    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')) -- 更新时间
);
CREATE INDEX IF NOT EXISTS idx_model_download_job_status ON model_download_job(status);

DROP TABLE IF EXISTS kb_recall_history;
CREATE TABLE kb_recall_history (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID
    query           TEXT    NOT NULL,                                       -- 查询文本
    space_id        INTEGER NOT NULL,                                       -- 知识空间 ID
    space_name      TEXT    DEFAULT NULL,                                   -- 知识空间名称
    top_k           INTEGER NOT NULL DEFAULT 5,                             -- 返回数量
    retrieve_type   TEXT    DEFAULT 'semantic',                             -- 检索类型
    results_json    TEXT    DEFAULT NULL,                                   -- 检索结果 JSON
    rating          TEXT    DEFAULT NULL,                                   -- 评分
    issues          TEXT    DEFAULT NULL,                                   -- 问题描述
    notes           TEXT    DEFAULT NULL,                                   -- 备注
    duration        INTEGER DEFAULT 0,                                      -- 耗时(ms)
    created_by      INTEGER DEFAULT NULL,                                   -- 创建人 ID
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))  -- 创建时间
);

DROP TABLE IF EXISTS kb_evaluation_task;
CREATE TABLE kb_evaluation_task (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID
    name            TEXT    NOT NULL,                                       -- 任务名称
    model           TEXT    DEFAULT NULL,                                   -- 模型名称
    dataset         TEXT    DEFAULT NULL,                                   -- 数据集
    metrics         TEXT    DEFAULT NULL,                                   -- 评估指标
    status          TEXT    NOT NULL DEFAULT 'pending',                     -- 状态
    progress        INTEGER NOT NULL DEFAULT 0,                             -- 进度 0-100
    score           REAL    DEFAULT NULL,                                   -- 综合得分
    description     TEXT    DEFAULT NULL,                                   -- 描述
    created_by      INTEGER DEFAULT NULL,                                   -- 创建人 ID
    updated_by      INTEGER DEFAULT NULL,                                   -- 更新者 ID
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    completed_at    TEXT    DEFAULT NULL                                    -- 完成时间
);

DROP TABLE IF EXISTS kb_confluence_config;
CREATE TABLE kb_confluence_config (
    id                    INTEGER PRIMARY KEY,                              -- 主键 ID
    knowledge_base_id     INTEGER NOT NULL,                                 -- 知识库 ID
    confluence_url        TEXT NOT NULL,                                    -- Confluence 地址
    username              TEXT NOT NULL,                                    -- 用户名/邮箱
    api_token             TEXT NOT NULL,                                    -- API Token
    space_key             TEXT,                                             -- 空间标识
    space_name            TEXT,                                             -- 空间名称
    sync_type             TEXT DEFAULT 'incremental',                       -- 同步类型：full-全量，incremental-增量
    auto_sync             INTEGER DEFAULT 0,                                -- 自动同步：0-否，1-是
    sync_interval_hours   INTEGER DEFAULT 24,                               -- 同步间隔(小时)
    is_connected          INTEGER DEFAULT 0,                                -- 是否已连接：0-否，1-是
    last_sync_at          INTEGER,                                          -- 最后同步时间戳
    created_by            INTEGER DEFAULT NULL,                             -- 创建者 ID
    updated_by            INTEGER DEFAULT NULL,                             -- 更新者 ID
    created_at            TEXT DEFAULT (datetime('now','localtime')),       -- 创建时间
    updated_at            TEXT DEFAULT (datetime('now','localtime'))        -- 更新时间
);

DROP TABLE IF EXISTS kb_confluence_sync_record;
CREATE TABLE kb_confluence_sync_record (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID
    config_id       INTEGER NOT NULL,                                       -- 配置 ID
    knowledge_base_id INTEGER NOT NULL,                                     -- 知识库 ID
    space_key       TEXT,                                                   -- 空间标识
    space_name      TEXT,                                                   -- 空间名称
    sync_type       TEXT NOT NULL,                                          -- 同步类型
    status          TEXT NOT NULL DEFAULT 'syncing',                        -- 状态：syncing-同步中，success-成功，failed-失败
    page_count      INTEGER DEFAULT 0,                                      -- 页面总数
    success_count   INTEGER DEFAULT 0,                                      -- 成功数
    fail_count      INTEGER DEFAULT 0,                                      -- 失败数
    error_message   TEXT,                                                   -- 错误信息
    started_at      TEXT,                                                   -- 开始时间
    completed_at    TEXT,                                                   -- 完成时间
    created_by      INTEGER DEFAULT NULL,                                   -- 创建者 ID
    created_at      TEXT DEFAULT (datetime('now','localtime'))              -- 创建时间
);

DROP TABLE IF EXISTS ai_model_config;
CREATE TABLE ai_model_config (
    id            INTEGER PRIMARY KEY,                                      -- 主键 ID
    name          TEXT    NOT NULL,                                         -- 模型名称
    type          TEXT    NOT NULL,                                         -- 模型类型: api/local
    provider      TEXT    NOT NULL,                                         -- 提供商: openai/anthropic/deepseek/qwen/llama/custom
    api_key       TEXT    DEFAULT NULL,                                     -- API 密钥
    api_endpoint  TEXT    DEFAULT NULL,                                     -- API 端点
    model_name    TEXT    DEFAULT NULL,                                     -- 模型标识
    model_path    TEXT    DEFAULT NULL,                                     -- 模型路径(本地模型)
    adapter_path  TEXT    DEFAULT NULL,                                     -- LoRA adapter路径
    gpu_enabled   INTEGER DEFAULT 0,                                        -- 是否启用GPU
    max_tokens    INTEGER DEFAULT 4096,                                     -- 最大Token数
    temperature   REAL    DEFAULT 0.7,                                      -- 温度参数
    enabled       INTEGER DEFAULT 0,                                        -- 是否启用
    is_default    INTEGER DEFAULT 0,                                        -- 是否默认模型
    sort_order    INTEGER DEFAULT 0,                                        -- 排序
    remarks       TEXT    DEFAULT NULL,                                     -- 备注
    creator_id    INTEGER DEFAULT NULL,                                     -- 创建者 ID
    created_by    INTEGER DEFAULT NULL,                                     -- 创建者 ID
    updated_by    INTEGER DEFAULT NULL,                                     -- 更新者 ID
    created_at    TEXT    DEFAULT (datetime('now','localtime')),            -- 创建时间
    updated_at    TEXT    DEFAULT (datetime('now','localtime'))             -- 更新时间
);
CREATE INDEX IF NOT EXISTS idx_ai_model_config_type ON ai_model_config(type);
CREATE INDEX IF NOT EXISTS idx_ai_model_config_provider ON ai_model_config(provider);
CREATE INDEX IF NOT EXISTS idx_ai_model_config_enabled ON ai_model_config(enabled);

DROP TABLE IF EXISTS model_download_registry;
CREATE TABLE model_download_registry (
    id                INTEGER PRIMARY KEY,                                  -- 主键 ID
    model_id          TEXT    NOT NULL UNIQUE,                              -- 模型唯一标识 (如 qwen2.5-7b-ollama)
    name              TEXT    NOT NULL,                                     -- 模型显示名称
    engine            TEXT    NOT NULL DEFAULT 'ollama',                    -- 引擎类型: ollama / vllm / direct
    pull_name         TEXT    NOT NULL,                                     -- Ollama pull 名称或 HuggingFace repo_id
    disk_size_gb      REAL    NOT NULL DEFAULT 0,                           -- 下载大小 (GB)
    ram_required_gb   REAL    NOT NULL DEFAULT 8,                           -- 最低 RAM (GB)
    vram_required_gb  REAL    NOT NULL DEFAULT 0,                           -- 最低 VRAM (GB, 0=CPU only)
    supports_cpu      INTEGER NOT NULL DEFAULT 1,                           -- 是否支持纯 CPU 运行
    requires_os       TEXT    DEFAULT NULL,                                 -- 限制 OS: linux/windows/darwin
    requires_arch     TEXT    DEFAULT NULL,                                 -- 限制 arch: x86_64/arm64
    requires_gpu      INTEGER DEFAULT NULL,                                 -- True=必须 GPU, NULL=不限
    description       TEXT    DEFAULT '',                                   -- 模型描述
    recommended_for   TEXT    DEFAULT '',                                   -- 推荐场景 (逗号分隔)
    sort_order        INTEGER NOT NULL DEFAULT 0,                           -- 排序号
    model_type        TEXT    DEFAULT '', -- 模型架构类型: qwen2 / llama / glm / baichuan
    size_label        TEXT    DEFAULT '', -- 参数量标签: 7B / 8B / 9B / 14B
    context_length    INTEGER DEFAULT 0,         -- 上下文长度 (token 数)
    enabled           INTEGER NOT NULL DEFAULT 1,                           -- 是否启用
    created_by        INTEGER DEFAULT NULL,                                 -- 创建者 ID
    updated_by        INTEGER DEFAULT NULL,                                 -- 更新者 ID
    created_at        TEXT    DEFAULT (datetime('now','localtime')),        -- 创建时间
    updated_at        TEXT    DEFAULT (datetime('now','localtime'))         -- 更新时间
);
CREATE INDEX IF NOT EXISTS idx_model_download_registry_engine ON model_download_registry(engine);
CREATE INDEX IF NOT EXISTS idx_model_download_registry_enabled ON model_download_registry(enabled);

CREATE TABLE IF NOT EXISTS model_provider (
    id              TEXT    PRIMARY KEY,                                    -- 提供商标识 (如 openai/deepseek)
    name            TEXT    NOT NULL,                                       -- 显示名称
    type            TEXT    NOT NULL DEFAULT 'api',                         -- 类型: api/local
    default_endpoint TEXT   DEFAULT NULL,                                   -- 默认 API 端点
    default_models  TEXT    DEFAULT NULL,                                   -- 默认模型列表 (JSON 数组)
    sort_order      INTEGER NOT NULL DEFAULT 0,                             -- 排序号
    enabled         INTEGER NOT NULL DEFAULT 1,                             -- 是否启用
    created_at      TEXT    DEFAULT (datetime('now','localtime')),          -- 创建时间
    updated_at      TEXT    DEFAULT (datetime('now','localtime'))           -- 更新时间
);

-- ============================================================
-- 开放平台表
-- ============================================================

DROP TABLE IF EXISTS open_platform_config;
CREATE TABLE open_platform_config (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,                         -- 主键 ID
    config_key      TEXT    NOT NULL UNIQUE,                                   -- 配置键
    config_value    TEXT    DEFAULT NULL,                                      -- 配置值
    description     TEXT    DEFAULT NULL,                                      -- 配置描述
    status          INTEGER DEFAULT 1,                                         -- 状态：1-启用，0-禁用
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')),    -- 创建时间
    updated_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))     -- 更新时间
);

DROP TABLE IF EXISTS open_platform_api_key;
CREATE TABLE open_platform_api_key (
    id INTEGER PRIMARY KEY AUTOINCREMENT,                                   -- 主键 ID
    name TEXT NOT NULL,                                                     -- 名称
    api_key TEXT NOT NULL UNIQUE,                                           -- API 密钥
    enabled INTEGER DEFAULT 1,                                              -- 是否启用
    expire_time TEXT DEFAULT NULL,                                          -- 过期时间
    total_calls INTEGER DEFAULT 0,                                          -- 总调用次数
    monthly_calls INTEGER DEFAULT 0,                                        -- 月调用次数
    last_call_time TEXT DEFAULT NULL,                                       -- 最后调用时间
    deleted INTEGER DEFAULT 0,                                              -- 删除标记：0-未删除，1-已删除
    created_at TEXT DEFAULT (datetime('now', 'localtime')),                 -- 创建时间
    updated_at TEXT DEFAULT (datetime('now', 'localtime')),                 -- 更新时间
    created_by INTEGER DEFAULT NULL,                                        -- 创建者 ID
    updated_by INTEGER DEFAULT NULL                                         -- 更新者 ID
);

DROP TABLE IF EXISTS open_im_channel_config;
CREATE TABLE open_im_channel_config (
    id INTEGER PRIMARY KEY AUTOINCREMENT,                                   -- 主键 ID
    platform_type TEXT NOT NULL UNIQUE,                                     -- 平台类型：feishu/dingtalk/wecom/wechat
    app_id TEXT DEFAULT NULL,                                               -- 应用 ID
    app_secret TEXT DEFAULT NULL,                                           -- 应用密钥
    corp_id TEXT DEFAULT NULL,                                              -- 企业 ID（企业微信）
    agent_id TEXT DEFAULT NULL,                                             -- 应用 Agent ID
    webhook_url TEXT DEFAULT NULL,                                          -- Webhook URL
    token TEXT DEFAULT NULL,                                                -- 验证 Token
    encoding_aes_key TEXT DEFAULT NULL,                                     -- 消息加解密密钥
    mini_program_app_id TEXT DEFAULT NULL,                                  -- 小程序 AppID
    mini_program_secret TEXT DEFAULT NULL,                                  -- 小程序 Secret
    status TEXT DEFAULT 'disconnected',                                     -- 状态
    enabled INTEGER DEFAULT 0,                                              -- 是否启用
    security_level TEXT DEFAULT 'medium',                                   -- 安全级别：low/medium/high
    require_audit INTEGER DEFAULT 0,                                        -- 是否需审核：0-否，1-是
    max_response_length INTEGER DEFAULT 2000,                               -- 最大响应长度
    allowed_content_types TEXT DEFAULT 'text,image,file',                   -- 允许的内容类型
    extra_config TEXT DEFAULT NULL,                                         -- 额外配置（JSON）
    deleted INTEGER DEFAULT 0,                                              -- 删除标记：0-未删除，1-已删除
    created_at TEXT DEFAULT (datetime('now', 'localtime')),                 -- 创建时间
    updated_at TEXT DEFAULT (datetime('now', 'localtime')),                 -- 更新时间
    created_by INTEGER DEFAULT NULL,                                        -- 创建者 ID
    updated_by INTEGER DEFAULT NULL                                         -- 更新者 ID
);

DROP TABLE IF EXISTS open_external_capability;
CREATE TABLE open_external_capability (
    id INTEGER PRIMARY KEY AUTOINCREMENT,                                   -- 主键 ID
    type TEXT NOT NULL,                                                     -- 能力类型
    name TEXT NOT NULL,                                                     -- 名称
    description TEXT DEFAULT NULL,                                          -- 描述
    source_id INTEGER NOT NULL,                                             -- 来源 ID
    endpoint TEXT NOT NULL,                                                 -- 接入端点
    access_key TEXT NOT NULL,                                               -- 访问密钥
    channels TEXT DEFAULT '[]',                                             -- 渠道列表（JSON）
    status TEXT DEFAULT 'active',                                           -- 状态
    allow_anonymous INTEGER DEFAULT 0,                                      -- 允许匿名：0-否，1-是
    rate_limit INTEGER DEFAULT 100,                                         -- 速率限制（每分钟）
    response_mode TEXT DEFAULT 'sync',                                      -- 响应模式：sync/async
    timeout INTEGER DEFAULT 30,                                             -- 超时时间（秒）
    extra_config TEXT DEFAULT NULL,                                         -- 额外配置（JSON）
    deleted INTEGER DEFAULT 0,                                              -- 删除标记：0-未删除，1-已删除
    created_at TEXT DEFAULT (datetime('now', 'localtime')),                 -- 创建时间
    updated_at TEXT DEFAULT (datetime('now', 'localtime')),                 -- 更新时间
    created_by INTEGER DEFAULT NULL,                                        -- 创建者 ID
    updated_by INTEGER DEFAULT NULL                                         -- 更新者 ID
);

DROP TABLE IF EXISTS agent_im_binding;
CREATE TABLE agent_im_binding (
    id INTEGER PRIMARY KEY AUTOINCREMENT,                                   -- 主键 ID
    agent_id INTEGER NOT NULL,                                              -- FK → ai_employee.id
    platform_type TEXT NOT NULL,                                            -- 平台类型：feishu/dingtalk/wecom
    binding_name TEXT DEFAULT NULL,                                         -- 渠道别名
    app_id TEXT DEFAULT NULL,                                               -- App ID
    app_secret TEXT DEFAULT NULL,                                           -- App Secret
    corp_id TEXT DEFAULT NULL,                                              -- 企业ID（企业微信专用）
    platform_agent_id TEXT DEFAULT NULL,                                    -- AgentId（企业微信专用）
    token TEXT DEFAULT NULL,                                                -- Token（Webhook 验证）
    encoding_aes_key TEXT DEFAULT NULL,                                     -- EncodingAESKey
    extra_config TEXT DEFAULT NULL,                                         -- 扩展配置（JSON）
    status TEXT DEFAULT 'disconnected',                                     -- 连接状态
    enabled INTEGER DEFAULT 1,                                              -- 是否启用：0-禁用，1-启用
    deleted INTEGER DEFAULT 0,                                              -- 删除标记
    created_at TEXT DEFAULT (datetime('now', 'localtime')),                 -- 创建时间
    updated_at TEXT DEFAULT (datetime('now', 'localtime')),                 -- 更新时间
    created_by INTEGER DEFAULT NULL,                                        -- 创建者 ID
    updated_by INTEGER DEFAULT NULL                                         -- 更新者 ID
);

DROP TABLE IF EXISTS open_platform_access_log;
CREATE TABLE open_platform_access_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,                                   -- 主键 ID
    access_time TEXT NOT NULL,                                              -- 访问时间
    platform TEXT NOT NULL,                                                 -- 平台
    user_type TEXT NOT NULL,                                                -- 用户类型
    user_id TEXT DEFAULT NULL,                                              -- 用户 ID
    user_name TEXT DEFAULT NULL,                                            -- 用户名称
    source_ip TEXT DEFAULT NULL,                                            -- 来源 IP
    action TEXT NOT NULL,                                                   -- 操作动作
    resource_id TEXT DEFAULT NULL,                                          -- 资源 ID
    resource_name TEXT DEFAULT NULL,                                        -- 资源名称
    request_content TEXT DEFAULT NULL,                                      -- 请求内容
    response_content TEXT DEFAULT NULL,                                     -- 响应内容
    status TEXT NOT NULL,                                                   -- 状态
    duration INTEGER DEFAULT 0,                                             -- 耗时（毫秒）
    tools_called TEXT DEFAULT NULL,                                         -- 调用的工具列表
    is_sensitive INTEGER DEFAULT 0,                                         -- 是否敏感操作：0-否，1-是
    sensitive_words TEXT DEFAULT NULL,                                      -- 命中的敏感词
    api_key_id INTEGER DEFAULT NULL,                                        -- API 密钥 ID
    created_at TEXT DEFAULT (datetime('now', 'localtime'))                  -- 创建时间
);

DROP TABLE IF EXISTS skill_git_repo;
CREATE TABLE skill_git_repo (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,                    -- 主键 ID
    name              TEXT    NOT NULL,                                     -- 仓库显示名称
    url               TEXT    NOT NULL,                                     -- Git 仓库地址
    branch            TEXT    DEFAULT NULL,                                 -- 分支（为空则默认 main）
    conflict_strategy TEXT    DEFAULT NULL,                                 -- 冲突策略: skip/override/rename
    enabled           INTEGER NOT NULL DEFAULT 1,                          -- 是否启用：1-启用，0-停用
    description       TEXT    DEFAULT NULL,                                 -- 描述
    last_sync_status  TEXT    DEFAULT NULL,                                 -- 最近同步状态: success/error
    last_sync_message TEXT    DEFAULT NULL,                                 -- 最近同步消息
    last_sync_at      TEXT    DEFAULT NULL,                                 -- 最近同步时间
    created_by        INTEGER DEFAULT NULL,                                 -- 创建者 ID
    updated_by        INTEGER DEFAULT NULL,                                 -- 更新者 ID
    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 更新时间
    UNIQUE (url)
);

-- ============================================================
-- 索引
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_ai_agent_creator_id ON ai_employee(creator_id);
CREATE INDEX IF NOT EXISTS idx_ai_agent_status ON ai_employee(status);
CREATE INDEX IF NOT EXISTS idx_mcp_plugin_category ON mcp_plugin(category);
CREATE INDEX IF NOT EXISTS idx_mcp_plugin_status ON mcp_plugin(status);
CREATE INDEX IF NOT EXISTS idx_mcp_server_status ON mcp_server(status);
CREATE INDEX IF NOT EXISTS idx_mcp_server_visibility ON mcp_server(visibility);
CREATE INDEX IF NOT EXISTS idx_mcp_call_log_session ON mcp_call_log(session_id);
CREATE INDEX IF NOT EXISTS idx_mcp_call_log_agent ON mcp_call_log(agent_id);
CREATE INDEX IF NOT EXISTS idx_mcp_call_log_created ON mcp_call_log(created_at);
CREATE INDEX IF NOT EXISTS idx_mcp_plugin_instance_plugin ON mcp_plugin_instance(plugin_id);
CREATE INDEX IF NOT EXISTS idx_mcp_plugin_instance_server ON mcp_plugin_instance(server_id);
CREATE INDEX IF NOT EXISTS idx_mcp_my_tool_instance ON mcp_my_tool(instance_id);
CREATE INDEX IF NOT EXISTS idx_mcp_my_tool_server ON mcp_my_tool(server_id);
CREATE INDEX IF NOT EXISTS idx_mcp_agent_binding_agent ON mcp_agent_binding(agent_id);
CREATE INDEX IF NOT EXISTS idx_mcp_agent_binding_instance ON mcp_agent_binding(instance_id);
CREATE INDEX IF NOT EXISTS idx_wf_workflow_creator_id ON wf_workflow(creator_id);
CREATE INDEX IF NOT EXISTS idx_wf_workflow_status ON wf_workflow(status);
CREATE INDEX IF NOT EXISTS idx_wf_execution_workflow_id ON wf_execution(workflow_id);
CREATE INDEX IF NOT EXISTS idx_wf_execution_status ON wf_execution(status);
CREATE INDEX IF NOT EXISTS idx_ec_connector_type ON ec_connector(type);
CREATE INDEX IF NOT EXISTS idx_ec_connector_status ON ec_connector(status);
CREATE INDEX IF NOT EXISTS idx_ec_connector_creator_id ON ec_connector(creator_id);
CREATE INDEX IF NOT EXISTS idx_kb_permission_space_id ON kb_permission(space_id);
CREATE INDEX IF NOT EXISTS idx_kb_permission_role_id ON kb_permission(role_id);
CREATE INDEX IF NOT EXISTS idx_kb_permission_user_id ON kb_permission(user_id);
CREATE INDEX IF NOT EXISTS idx_kb_document_version_document_id ON kb_document_version(document_id);
CREATE INDEX IF NOT EXISTS idx_sys_user_role_role_id ON sys_user_role(role_id);
CREATE INDEX IF NOT EXISTS idx_sys_audit_log_operation_type ON sys_audit_log(operation_type);
CREATE INDEX IF NOT EXISTS idx_sys_audit_log_target_type ON sys_audit_log(target_type);
CREATE INDEX IF NOT EXISTS idx_sys_audit_log_operator_id ON sys_audit_log(operator_id);
CREATE INDEX IF NOT EXISTS idx_sys_audit_log_status ON sys_audit_log(status);
CREATE INDEX IF NOT EXISTS idx_sys_audit_log_created_at ON sys_audit_log(created_at);
CREATE INDEX IF NOT EXISTS idx_kb_document_job_status ON kb_document_job(status);
CREATE INDEX IF NOT EXISTS idx_kb_document_job_document_id ON kb_document_job(document_id);
CREATE INDEX IF NOT EXISTS idx_kb_recall_history_space_id ON kb_recall_history(space_id);
CREATE INDEX IF NOT EXISTS idx_kb_recall_history_created_at ON kb_recall_history(created_at);
CREATE INDEX IF NOT EXISTS idx_kb_evaluation_task_status ON kb_evaluation_task(status);
CREATE INDEX IF NOT EXISTS idx_kb_evaluation_task_created_at ON kb_evaluation_task(created_at);
CREATE INDEX IF NOT EXISTS idx_kb_confluence_config_kb_id ON kb_confluence_config(knowledge_base_id);
CREATE INDEX IF NOT EXISTS idx_kb_confluence_sync_record_kb_id ON kb_confluence_sync_record(knowledge_base_id);
CREATE INDEX IF NOT EXISTS idx_kb_confluence_sync_record_status ON kb_confluence_sync_record(status);
CREATE INDEX IF NOT EXISTS idx_kb_confluence_sync_record_created_at ON kb_confluence_sync_record(created_at);
CREATE INDEX IF NOT EXISTS idx_api_key_enabled ON open_platform_api_key(enabled);
CREATE INDEX IF NOT EXISTS idx_api_key_deleted ON open_platform_api_key(deleted);
CREATE INDEX IF NOT EXISTS idx_im_config_enabled ON open_im_channel_config(enabled);
CREATE INDEX IF NOT EXISTS idx_im_config_deleted ON open_im_channel_config(deleted);
CREATE INDEX IF NOT EXISTS idx_ext_capability_type ON open_external_capability(type);
CREATE INDEX IF NOT EXISTS idx_ext_capability_status ON open_external_capability(status);
CREATE INDEX IF NOT EXISTS idx_ext_capability_source_id ON open_external_capability(source_id);
CREATE INDEX IF NOT EXISTS idx_ext_capability_deleted ON open_external_capability(deleted);
CREATE INDEX IF NOT EXISTS idx_binding_agent_id ON agent_im_binding(agent_id);
CREATE INDEX IF NOT EXISTS idx_binding_platform_type ON agent_im_binding(platform_type);
CREATE INDEX IF NOT EXISTS idx_binding_enabled ON agent_im_binding(enabled);
CREATE INDEX IF NOT EXISTS idx_binding_deleted ON agent_im_binding(deleted);
CREATE UNIQUE INDEX IF NOT EXISTS idx_binding_agent_platform ON agent_im_binding(agent_id, platform_type);
CREATE INDEX IF NOT EXISTS idx_log_access_time ON open_platform_access_log(access_time);
CREATE INDEX IF NOT EXISTS idx_log_platform ON open_platform_access_log(platform);
CREATE INDEX IF NOT EXISTS idx_log_user_type ON open_platform_access_log(user_type);
CREATE INDEX IF NOT EXISTS idx_log_action ON open_platform_access_log(action);
CREATE INDEX IF NOT EXISTS idx_log_status ON open_platform_access_log(status);
CREATE INDEX IF NOT EXISTS idx_log_api_key_id ON open_platform_access_log(api_key_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_system_template_name ON ai_position(name, is_system);

-- ============================================================
-- Agent 记忆系统
-- ============================================================

CREATE TABLE IF NOT EXISTS agent_conversation_memory (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id        TEXT    NOT NULL,
    agent_id          INTEGER NOT NULL,
    tenant_id         INTEGER NOT NULL,
    user_id           INTEGER NOT NULL,
    bookend_start     TEXT,
    bookend_end       TEXT,
    compressed_body   TEXT,
    turn_count        INTEGER DEFAULT 0,
    token_count       INTEGER DEFAULT 0,
    tool_call_count   INTEGER DEFAULT 0,
    summary           TEXT,
    keywords          TEXT,
    started_at        TEXT    NOT NULL,
    last_active_at    TEXT,
    ended_at          TEXT,
    status            TEXT    DEFAULT 'active',
    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    UNIQUE(session_id)
);

CREATE INDEX IF NOT EXISTS idx_conv_user_agent ON agent_conversation_memory(user_id, agent_id);
CREATE INDEX IF NOT EXISTS idx_conv_tenant_time ON agent_conversation_memory(tenant_id, last_active_at);
CREATE INDEX IF NOT EXISTS idx_conv_status_time ON agent_conversation_memory(status, last_active_at);

CREATE TABLE IF NOT EXISTS agent_long_term_memory (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id         INTEGER NOT NULL,
    user_id           INTEGER NOT NULL,
    agent_id          INTEGER,
    memory_type       TEXT    NOT NULL,
    content           TEXT    NOT NULL,
    summary           TEXT,
    embedding_id      TEXT,
    importance        INTEGER DEFAULT 5,
    confidence        REAL    DEFAULT 0.80,
    ttl_seconds       INTEGER,
    expires_at        TEXT,
    last_accessed_at  TEXT,
    access_count      INTEGER DEFAULT 0,
    source_session    TEXT,
    extracted_by      TEXT    DEFAULT 'auto',
    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_ltm_user_type ON agent_long_term_memory(user_id, memory_type);
CREATE INDEX IF NOT EXISTS idx_ltm_importance ON agent_long_term_memory(importance);
CREATE INDEX IF NOT EXISTS idx_ltm_expires ON agent_long_term_memory(expires_at);
CREATE INDEX IF NOT EXISTS idx_ltm_agent ON agent_long_term_memory(agent_id);

-- ============================================================
-- skill_auto_discovery: Skill 自动发现日志表
-- ============================================================
CREATE TABLE IF NOT EXISTS skill_auto_discovery (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id        TEXT    NOT NULL,
    agent_id          INTEGER NOT NULL,
    trigger_type      TEXT    NOT NULL,
    discovered_name   TEXT,
    discovered_desc   TEXT,
    tool_sequence     TEXT    NOT NULL,
    execution_path    TEXT,
    success_metric    REAL,
    draft_generated   INTEGER DEFAULT 0,
    draft_skill_id    INTEGER,
    approved          INTEGER DEFAULT 0,
    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_discovery_agent ON skill_auto_discovery(agent_id);
CREATE INDEX IF NOT EXISTS idx_discovery_trigger ON skill_auto_discovery(trigger_type);

-- ============================================================
-- skill_eval: Skill 质量评测表
-- ============================================================
CREATE TABLE IF NOT EXISTS skill_eval (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    skill_id           INTEGER NOT NULL,
    eval_type          TEXT    NOT NULL,
    accuracy_score     REAL,
    completeness_score REAL,
    relevance_score    REAL,
    efficiency_score   REAL,
    overall_score      REAL,
    issues             TEXT,
    suggestions        TEXT,
    eval_context       TEXT,
    evaluated_by       INTEGER,
    created_at         TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_eval_skill ON skill_eval(skill_id);
CREATE INDEX IF NOT EXISTS idx_eval_score ON skill_eval(overall_score);

-- ============================================================
-- sys_intent_scenario: 意图场景定义表
-- ============================================================
CREATE TABLE IF NOT EXISTS sys_intent_scenario (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    domain          TEXT    NOT NULL,
    scenario        TEXT    NOT NULL UNIQUE,
    display_name    TEXT    NOT NULL,
    description     TEXT,
    keywords_must   TEXT,
    keywords_should TEXT,
    keywords_exclude TEXT,
    keyword_threshold INTEGER DEFAULT 1,
    example_queries TEXT,
    match_strategy  TEXT    DEFAULT 'hybrid',
    min_confidence  REAL    DEFAULT 0.5,
    provenance      TEXT    DEFAULT 'system',
    state           TEXT    DEFAULT 'published',
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_scenario_domain ON sys_intent_scenario(domain);
CREATE INDEX IF NOT EXISTS idx_scenario_state ON sys_intent_scenario(state);

-- ============================================================
-- sys_retrieval_routing: 检索路由规则表
-- ============================================================
CREATE TABLE IF NOT EXISTS sys_retrieval_routing (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    domain            TEXT    NOT NULL,
    scenario          TEXT    NOT NULL,
    retrieval_level   TEXT    NOT NULL,
    priority          INTEGER DEFAULT 0,
    top_k             INTEGER DEFAULT 5,
    inject_position   TEXT    DEFAULT 'system_prompt',
    l1_hint           TEXT,
    negation_check    INTEGER DEFAULT 0,
    negation_action   TEXT    DEFAULT 'downgrade',
    provenance        TEXT    DEFAULT 'system',
    state             TEXT    DEFAULT 'published',
    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_routing_domain_scenario ON sys_retrieval_routing(domain, scenario);
CREATE INDEX IF NOT EXISTS idx_routing_state ON sys_retrieval_routing(state);

-- ============================================================
-- Skill 相关表
-- ============================================================

CREATE TABLE IF NOT EXISTS skill (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    name                TEXT    NOT NULL,
    display_name        TEXT,
    description         TEXT,
    category            TEXT,
    icon                TEXT,
    prompt_hint         TEXT,
    execution_rules     TEXT,
    category_path       TEXT,
    tags                TEXT,
    provenance          TEXT    DEFAULT 'manual',
    created_by_agent_id INTEGER,
    state               TEXT    DEFAULT 'draft',
    approved_by         INTEGER,
    approved_at         TEXT,
    pinned              INTEGER DEFAULT 0,
    stale_at            TEXT,
    archived_at         TEXT,
    archive_reason      TEXT,
    version             INTEGER DEFAULT 1,
    changelog           TEXT,
    owner_id            INTEGER,
    snapshot_backup     TEXT,
    global_default      INTEGER DEFAULT 0,
    install_count       INTEGER DEFAULT 0,
    storage_path        TEXT    DEFAULT NULL,
    package_key         TEXT    DEFAULT NULL,
    created_at          TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at          TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_skill_category ON skill(category);
CREATE INDEX IF NOT EXISTS idx_skill_state ON skill(state);
CREATE INDEX IF NOT EXISTS idx_skill_name ON skill(name);

CREATE TABLE IF NOT EXISTS skill_stats (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    skill_id          INTEGER NOT NULL UNIQUE,
    use_count         INTEGER DEFAULT 0,
    success_count     INTEGER DEFAULT 0,
    avg_duration_ms   INTEGER,
    last_used_at      TEXT,
    last_eval_score   REAL,
    last_eval_id      INTEGER,
    last_eval_at      TEXT,
    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (skill_id) REFERENCES skill(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS skill_tool (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    skill_id    INTEGER NOT NULL,
    tool_id     INTEGER NOT NULL,
    sort_order  INTEGER DEFAULT 0,
    is_required INTEGER DEFAULT 0,
    usage_hint  TEXT,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    UNIQUE(skill_id, tool_id),
    FOREIGN KEY (skill_id) REFERENCES skill(id) ON DELETE CASCADE,
    FOREIGN KEY (tool_id) REFERENCES mcp_my_tool(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS skill_binding (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    skill_id      INTEGER NOT NULL,
    provenance    TEXT    NOT NULL,
    user_id       INTEGER,
    config_json   TEXT,
    is_enabled    INTEGER DEFAULT 1,
    created_by    INTEGER,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at    TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    UNIQUE(skill_id, provenance, user_id),
    FOREIGN KEY (skill_id) REFERENCES skill(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_skill_binding_provenance ON skill_binding(provenance);
CREATE INDEX IF NOT EXISTS idx_skill_binding_user ON skill_binding(user_id);
CREATE INDEX IF NOT EXISTS idx_skill_binding_skill ON skill_binding(skill_id);

CREATE TABLE IF NOT EXISTS skill_version (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    skill_id      INTEGER NOT NULL,
    version       INTEGER NOT NULL,
    snapshot_json TEXT    NOT NULL,
    changelog     TEXT,
    created_by    INTEGER,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    UNIQUE(skill_id, version),
    FOREIGN KEY (skill_id) REFERENCES skill(id) ON DELETE CASCADE
);

-- ============================================================
-- 审批流表
-- ============================================================

CREATE TABLE IF NOT EXISTS mcp_approval (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id            INTEGER,
    conversation_id     INTEGER,
    session_id          TEXT,
    tool_instance_id    INTEGER,
    tool_name           TEXT    NOT NULL,
    skill_id            INTEGER,
    input_json          TEXT    NOT NULL,
    status              TEXT    NOT NULL DEFAULT 'pending',
    requested_by        INTEGER,
    approver_id         INTEGER,
    reason              TEXT,
    comment             TEXT,
    expires_at          TEXT,
    approved_at         TEXT,
    rejected_at         TEXT,
    created_at          TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at          TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (tool_instance_id) REFERENCES mcp_my_tool(id) ON DELETE SET NULL,
    FOREIGN KEY (skill_id) REFERENCES skill(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_approval_agent_id ON mcp_approval(agent_id);
CREATE INDEX IF NOT EXISTS idx_approval_conversation_id ON mcp_approval(conversation_id);
CREATE INDEX IF NOT EXISTS idx_approval_session_id ON mcp_approval(session_id);
CREATE INDEX IF NOT EXISTS idx_approval_status ON mcp_approval(status);
CREATE INDEX IF NOT EXISTS idx_approval_approver_id ON mcp_approval(approver_id);
CREATE INDEX IF NOT EXISTS idx_approval_requested_by ON mcp_approval(requested_by);
CREATE INDEX IF NOT EXISTS idx_approval_created_at ON mcp_approval(created_at);

-- ============================================================
-- 工具统计表
-- ============================================================

CREATE TABLE IF NOT EXISTS mcp_tool_stats (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    tool_instance_id  INTEGER NOT NULL UNIQUE,
    use_count         INTEGER DEFAULT 0,
    success_count     INTEGER DEFAULT 0,
    fail_count        INTEGER DEFAULT 0,
    avg_duration_ms   INTEGER,
    last_used_at      TEXT,
    last_agent_id     INTEGER,
    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (tool_instance_id) REFERENCES mcp_my_tool(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_tool_stats_tool_instance ON mcp_tool_stats(tool_instance_id);

-- ============================================================
-- 专家团队表
-- ============================================================

CREATE TABLE IF NOT EXISTS ai_team (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT    NOT NULL,
    description     TEXT,
    type            TEXT    DEFAULT 'template' CHECK(type IN ('template','team')),
    source_template_id INTEGER DEFAULT NULL,
    category        TEXT,
    icon            TEXT,
    team_config     TEXT    NOT NULL,
    execution_mode  TEXT    NOT NULL DEFAULT 'serial',
    dispatch_enabled INTEGER NOT NULL DEFAULT 0,
    dispatch_category TEXT DEFAULT NULL,
    is_enabled      INTEGER DEFAULT 1,
    use_count       INTEGER DEFAULT 0,
    avg_score       REAL,
    created_by      INTEGER,
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_expert_team_category ON ai_team(category);
CREATE INDEX IF NOT EXISTS idx_expert_team_enabled ON ai_team(is_enabled);

CREATE TABLE IF NOT EXISTS ai_team_exec_log (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    team_id         INTEGER NOT NULL,
    agent_id        INTEGER,
    session_id      TEXT,
    input_text      TEXT    NOT NULL,
    output_text     TEXT,
    status          TEXT    NOT NULL DEFAULT 'running',
    execution_mode  TEXT,
    step_count      INTEGER DEFAULT 0,
    duration_ms     INTEGER DEFAULT 0,
    error_message   TEXT,
    score           REAL,
    started_at      TEXT,
    completed_at    TEXT,
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (team_id) REFERENCES ai_team(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_exec_log_team_id ON ai_team_exec_log(team_id);
CREATE INDEX IF NOT EXISTS idx_exec_log_agent_id ON ai_team_exec_log(agent_id);
CREATE INDEX IF NOT EXISTS idx_exec_log_session_id ON ai_team_exec_log(session_id);
CREATE INDEX IF NOT EXISTS idx_exec_log_status ON ai_team_exec_log(status);

-- ============================================================
-- Prompt 模板表
-- ============================================================

CREATE TABLE IF NOT EXISTS sys_prompt_template (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    code            TEXT    DEFAULT NULL,
    name            TEXT    NOT NULL UNIQUE,
    display_name    TEXT    NOT NULL DEFAULT '',
    description     TEXT,
    category        TEXT    NOT NULL DEFAULT 'general',
    variables       TEXT,
    tags            TEXT    DEFAULT '',
    version         INTEGER NOT NULL DEFAULT 1,
    status          TEXT    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
    created_by      INTEGER DEFAULT 0,
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_prompt_template_code ON sys_prompt_template(code);
CREATE INDEX IF NOT EXISTS idx_prompt_template_category ON sys_prompt_template(category);
CREATE INDEX IF NOT EXISTS idx_prompt_template_status ON sys_prompt_template(status);

CREATE TABLE IF NOT EXISTS sys_prompt_i18n (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    template_id     INTEGER NOT NULL REFERENCES sys_prompt_template(id) ON DELETE CASCADE,
    locale          TEXT    NOT NULL,
    content         TEXT    NOT NULL,
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    UNIQUE (template_id, locale)
);

CREATE TABLE IF NOT EXISTS sys_prompt_version (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    template_id     INTEGER NOT NULL REFERENCES sys_prompt_template(id) ON DELETE CASCADE,
    version         INTEGER NOT NULL,
    content         TEXT    NOT NULL,
    variables       TEXT,
    created_by      INTEGER DEFAULT 0,
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    UNIQUE (template_id, version)
);

CREATE TABLE IF NOT EXISTS sys_prompt_override (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    template_id     INTEGER NOT NULL REFERENCES sys_prompt_template(id) ON DELETE CASCADE,
    agent_id        INTEGER NOT NULL,
    content         TEXT,
    variables       TEXT,
    is_enabled      INTEGER NOT NULL DEFAULT 1,
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    UNIQUE (template_id, agent_id)
);

CREATE TABLE IF NOT EXISTS sys_prompt_eval (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    template_id     INTEGER NOT NULL REFERENCES sys_prompt_template(id) ON DELETE CASCADE,
    version         INTEGER NOT NULL,
    input_text      TEXT,
    output_text     TEXT,
    score           REAL,
    feedback        TEXT,
    created_by      INTEGER DEFAULT 0,
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_prompt_eval_template ON sys_prompt_eval(template_id, version);

CREATE TABLE IF NOT EXISTS sys_prompt_fragment (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT    NOT NULL UNIQUE,
    content         TEXT    NOT NULL,
    category        TEXT    NOT NULL DEFAULT 'general',
    tags            TEXT    DEFAULT '',
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_prompt_fragment_category ON sys_prompt_fragment(category);

-- ============================================================
-- sys_dispatch_rule: 智能路由规则表
-- ============================================================
CREATE TABLE IF NOT EXISTS sys_dispatch_rule (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    priority    INTEGER  NOT NULL DEFAULT 0,
    domain      TEXT     DEFAULT NULL,
    scenario    TEXT     DEFAULT NULL,
    keywords    TEXT     DEFAULT NULL,
    target_type TEXT     NOT NULL,
    target_id   INTEGER  NOT NULL,
    fallback    INTEGER  NOT NULL DEFAULT 0,
    status      TEXT     NOT NULL DEFAULT 'active',
    description TEXT     DEFAULT NULL,
    created_by  TEXT     DEFAULT NULL,
    created_at  TEXT     NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at  TEXT     NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_dispatch_rule_status ON sys_dispatch_rule(status);
CREATE INDEX IF NOT EXISTS idx_dispatch_rule_domain_scenario ON sys_dispatch_rule(domain, scenario);

-- ============================================================
-- agent_session_message: 会话消息持久化
-- ============================================================
CREATE TABLE IF NOT EXISTS agent_session_message (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id      TEXT    NOT NULL,
    role            TEXT    NOT NULL,
    content         TEXT    DEFAULT NULL,
    sequence_number INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_msg_session_id ON agent_session_message(session_id);
CREATE INDEX IF NOT EXISTS idx_msg_session_seq ON agent_session_message(session_id, sequence_number);

-- ============================================================
-- sys_workflow_template: 工作流模板
-- ============================================================
CREATE TABLE IF NOT EXISTS sys_workflow_template (
    id         INTEGER NOT NULL PRIMARY KEY,
    name       TEXT    NOT NULL,
    description TEXT,
    category   TEXT    DEFAULT '效率提升',
    tags       TEXT,
    config     TEXT,
    prompt     TEXT    NOT NULL,
    icon       TEXT    DEFAULT 'robot',
    icon_bg    TEXT    DEFAULT '#e6f7ff',
    icon_color TEXT    DEFAULT '#1890ff',
    usage_count INTEGER DEFAULT 0,
    status     TEXT    DEFAULT 'active',
    created_at TEXT    DEFAULT (datetime('now','localtime')),
    updated_at TEXT    DEFAULT (datetime('now','localtime'))
);

-- ============================================================
-- skill_install_log: Skill 安装操作日志
-- ============================================================
CREATE TABLE IF NOT EXISTS skill_install_log (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    skill_id       INTEGER NOT NULL,
    provenance     TEXT    NOT NULL,
    user_id        INTEGER,
    action         TEXT    NOT NULL,
    status         TEXT    NOT NULL DEFAULT 'pending',
    detail         TEXT,
    review_comment TEXT,
    reviewer_id    INTEGER,
    reviewed_at    TEXT,
    operated_by    INTEGER,
    created_at     TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (skill_id) REFERENCES skill(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_skill_install_log_skill  ON skill_install_log(skill_id);
CREATE INDEX IF NOT EXISTS idx_skill_install_log_user   ON skill_install_log(user_id);
CREATE INDEX IF NOT EXISTS idx_skill_install_log_status ON skill_install_log(status);
CREATE INDEX IF NOT EXISTS idx_skill_install_log_action ON skill_install_log(action);

-- ============================================================
-- Agent 会话、计划、定时任务、交互记录
-- ============================================================
CREATE TABLE IF NOT EXISTS agent_session (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID（雪花算法）
    user_id         TEXT    DEFAULT NULL,                                   -- 用户 ID
    agent_id        INTEGER DEFAULT NULL,                                   -- Agent ID
    session_id      TEXT    DEFAULT NULL,                                   -- 会话 ID
    title           TEXT    DEFAULT NULL,                                   -- 会话标题
    message_count   INTEGER DEFAULT NULL,                                   -- 消息数
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))  -- 更新时间
);

CREATE TABLE IF NOT EXISTS agent_session_state (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID（雪花算法）
    user_id         TEXT    DEFAULT NULL,                                   -- 用户 ID
    session_id      TEXT    DEFAULT NULL,                                   -- 会话 ID
    state_key       TEXT    DEFAULT NULL,                                   -- 状态键
    state_value     TEXT    DEFAULT NULL,                                   -- 状态值 JSON
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))  -- 更新时间
);

CREATE TABLE IF NOT EXISTS agent_plan (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID（雪花算法）
    agent_id        INTEGER DEFAULT NULL,                                   -- 所属 Agent ID
    user_id         INTEGER DEFAULT NULL,                                   -- 创建用户 ID
    tenant_id       INTEGER DEFAULT NULL,                                   -- 租户 ID
    session_id      TEXT    DEFAULT NULL,                                   -- 关联会话 ID
    goal            TEXT    DEFAULT NULL,                                   -- 计划目标
    steps           TEXT    DEFAULT NULL,                                   -- 步骤列表（JSON）
    status          TEXT    DEFAULT NULL,                                   -- 状态：pending/in_progress/completed/failed
    completed_step  INTEGER DEFAULT NULL,                                   -- 当前完成的步骤序号
    result          TEXT    DEFAULT NULL,                                   -- 执行结果输出
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))  -- 更新时间
);

CREATE TABLE IF NOT EXISTS agent_schedule (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID（雪花算法）
    agent_id        INTEGER DEFAULT NULL,                                   -- 所属 Agent ID
    user_id         INTEGER DEFAULT NULL,                                   -- 创建用户 ID
    tenant_id       INTEGER DEFAULT NULL,                                   -- 租户 ID
    name            TEXT    DEFAULT NULL,                                   -- 任务名称
    description     TEXT    DEFAULT NULL,                                   -- 任务描述
    cron_expr       TEXT    DEFAULT NULL,                                   -- Cron 表达式
    task_type       TEXT    DEFAULT NULL,                                   -- 任务类型
    task_params     TEXT    DEFAULT NULL,                                   -- 任务参数（JSON）
    status          TEXT    DEFAULT NULL,                                   -- 状态：active/paused/completed/failed
    xxl_job_id      INTEGER DEFAULT NULL,                                  -- XXL-Job 任务 ID
    total_run_count INTEGER DEFAULT 0,                                      -- 总运行次数
    last_run_at     TEXT    DEFAULT NULL,                                   -- 上次运行时间
    last_run_result TEXT    DEFAULT NULL,                                   -- 上次运行结果
    start_at        TEXT    DEFAULT NULL,                                   -- 生效开始时间
    end_at          TEXT    DEFAULT NULL,                                   -- 生效结束时间
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))  -- 更新时间
);

CREATE TABLE IF NOT EXISTS ai_agent_interaction (
    id                INTEGER PRIMARY KEY,                                  -- 主键 ID（雪花算法）
    agent_id          INTEGER DEFAULT NULL,                                 -- 智能体 ID
    user_id           INTEGER DEFAULT NULL,                                 -- 用户 ID
    last_interact_time TEXT   DEFAULT NULL,                                 -- 最后交互时间
    created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime')), -- 创建时间
    updated_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime'))  -- 更新时间
);

CREATE TABLE IF NOT EXISTS agent_expert_team_exec_log (
    id              INTEGER PRIMARY KEY,                                    -- 主键 ID（雪花算法）
    team_id         INTEGER DEFAULT NULL,                                   -- 团队 ID
    agent_id        INTEGER DEFAULT NULL,                                   -- Agent ID
    session_id      TEXT    DEFAULT NULL,                                   -- 会话 ID
    input_text      TEXT    DEFAULT NULL,                                   -- 输入文本
    output_text     TEXT    DEFAULT NULL,                                   -- 输出文本
    status          TEXT    DEFAULT NULL,                                   -- 状态：running/success/failed
    execution_mode  TEXT    DEFAULT NULL,                                   -- 执行模式
    step_count      INTEGER DEFAULT 0,                                      -- 步骤数
    duration_ms     INTEGER DEFAULT 0,                                      -- 耗时（毫秒）
    error_message   TEXT    DEFAULT NULL,                                   -- 错误信息
    expert_bindings TEXT    DEFAULT NULL,                                   -- 专家绑定快照（JSON）
    score           REAL    DEFAULT NULL,                                   -- 评分
    started_at      TEXT    DEFAULT NULL,                                   -- 开始时间
    completed_at    TEXT    DEFAULT NULL,                                   -- 完成时间
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))  -- 创建时间
);

CREATE INDEX IF NOT EXISTS idx_agent_session_user ON agent_session(user_id);
CREATE INDEX IF NOT EXISTS idx_agent_session_agent ON agent_session(agent_id);
CREATE INDEX IF NOT EXISTS idx_agent_session_session ON agent_session(session_id);
CREATE INDEX IF NOT EXISTS idx_agent_session_state_session ON agent_session_state(session_id);
CREATE INDEX IF NOT EXISTS idx_agent_plan_session ON agent_plan(session_id);
CREATE INDEX IF NOT EXISTS idx_agent_plan_agent ON agent_plan(agent_id);
CREATE INDEX IF NOT EXISTS idx_agent_schedule_agent ON agent_schedule(agent_id);
CREATE INDEX IF NOT EXISTS idx_agent_schedule_status ON agent_schedule(status);
CREATE INDEX IF NOT EXISTS idx_ai_agent_interaction_agent ON ai_agent_interaction(agent_id);
CREATE INDEX IF NOT EXISTS idx_ai_agent_interaction_user ON ai_agent_interaction(user_id);
CREATE INDEX IF NOT EXISTS idx_expert_team_exec_log_team ON agent_expert_team_exec_log(team_id);
CREATE INDEX IF NOT EXISTS idx_expert_team_exec_log_session ON agent_expert_team_exec_log(session_id);
CREATE INDEX IF NOT EXISTS idx_skill_git_repo_enabled ON skill_git_repo(enabled);

