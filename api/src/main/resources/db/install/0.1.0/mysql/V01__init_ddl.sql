-- ============================================================
-- LiteKnow 数据库结构 (MySQL 版) — DDL 部分
-- 版本: 0.1.0 (初装脚本)
-- Engine: InnoDB, Charset: utf8mb4
-- ============================================================

DROP TABLE IF EXISTS sys_user;
CREATE TABLE sys_user (
    id              BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    username        VARCHAR(100) NOT NULL COMMENT '用户名',
    password        VARCHAR(255) NOT NULL COMMENT '密码（加密）',
    nickname        VARCHAR(100) DEFAULT NULL COMMENT '昵称',
    email           VARCHAR(200) DEFAULT NULL COMMENT '邮箱',
    phone           VARCHAR(50)  DEFAULT NULL COMMENT '手机号',
    avatar          VARCHAR(500) DEFAULT NULL COMMENT '头像地址',
    role_id         BIGINT       DEFAULT NULL COMMENT '角色 ID',
    status          TINYINT      NOT NULL DEFAULT 1 COMMENT '状态：1-正常，0-禁用',
    last_login_time DATETIME     DEFAULT NULL COMMENT '最后登录时间',
    created_by      BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    updated_by      BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    deleted         TINYINT      NOT NULL DEFAULT 0 COMMENT '删除标记：0-未删除，1-已删除',
    need_pwd_change  TINYINT      DEFAULT 0 COMMENT '是否需要修改密码',
    password_set_at  DATETIME     DEFAULT NULL COMMENT '密码设置时间',
    UNIQUE KEY uk_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='系统用户表';

DROP TABLE IF EXISTS sys_role;
CREATE TABLE sys_role (
    id          BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    role_name   VARCHAR(100) NOT NULL COMMENT '角色名称',
    role_code   VARCHAR(100) DEFAULT NULL COMMENT '角色编码',
    description VARCHAR(500) DEFAULT NULL COMMENT '角色描述',
    status      TINYINT      NOT NULL DEFAULT 1 COMMENT '状态：1-正常，0-禁用',
    created_by  BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    updated_by  BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    UNIQUE KEY uk_role_code (role_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='系统角色表';

DROP TABLE IF EXISTS sys_permission;
CREATE TABLE sys_permission (
    id              BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    permission_name VARCHAR(100) DEFAULT NULL COMMENT '权限名称',
    permission_code VARCHAR(200) DEFAULT NULL COMMENT '权限编码',
    type            VARCHAR(20)  DEFAULT NULL COMMENT '权限类型：menu-菜单，button-按钮，api-接口',
    parent_id       BIGINT       NOT NULL DEFAULT 0 COMMENT '父级权限 ID',
    path            VARCHAR(500) DEFAULT NULL COMMENT '路径',
    icon            VARCHAR(100) DEFAULT NULL COMMENT '图标',
    sort_order      INT          NOT NULL DEFAULT 0 COMMENT '排序号',
    created_by      BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    UNIQUE KEY uk_permission_code (permission_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='系统权限表';

DROP TABLE IF EXISTS sys_role_permission;
CREATE TABLE sys_role_permission (
    id             BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    role_id        BIGINT   NOT NULL COMMENT '角色 ID',
    permission_id  BIGINT   NOT NULL COMMENT '权限 ID',
    created_by     BIGINT   DEFAULT NULL COMMENT '创建者 ID',
    updated_by     BIGINT   DEFAULT NULL COMMENT '更新者 ID',
    created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    UNIQUE KEY uk_role_permission (role_id, permission_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='角色权限关联表';

DROP TABLE IF EXISTS sys_log;
CREATE TABLE sys_log (
    id          BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    user_id     BIGINT       DEFAULT NULL COMMENT '用户 ID',
    username    VARCHAR(100) DEFAULT NULL COMMENT '用户名',
    operation   VARCHAR(500) DEFAULT NULL COMMENT '操作名称',
    method      VARCHAR(200) DEFAULT NULL COMMENT '请求方法',
    params      TEXT         DEFAULT NULL COMMENT '请求参数',
    ip          VARCHAR(50)  DEFAULT NULL COMMENT 'IP 地址',
    status      TINYINT      DEFAULT NULL COMMENT '状态：1-成功，0-失败',
    error_msg   TEXT         DEFAULT NULL COMMENT '错误信息',
    duration    INT          DEFAULT NULL COMMENT '耗时（毫秒）',
    created_by  BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='系统操作日志表';

DROP TABLE IF EXISTS kb_knowledge_base;
CREATE TABLE kb_knowledge_base (
    id                  BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    name                VARCHAR(200) NOT NULL COMMENT '知识库名称',
    description         TEXT         DEFAULT NULL COMMENT '描述',
    category            VARCHAR(100) DEFAULT NULL COMMENT '分类',
    parent_id           BIGINT       DEFAULT NULL COMMENT '父级 ID，用于多级知识空间',
    user_id             BIGINT       DEFAULT NULL COMMENT '用户 ID',
    creator_id          BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    permission_strategy VARCHAR(30)  DEFAULT 'private' COMMENT '权限策略：private-私有，public-公开，inherited-继承',
    doc_count           INT          NOT NULL DEFAULT 0 COMMENT '文档数量',
    chunk_count         INT          NOT NULL DEFAULT 0 COMMENT '分块数量',
    status              TINYINT      NOT NULL DEFAULT 1 COMMENT '状态：1-正常，0-禁用',
    chunk_strategy      VARCHAR(30)  DEFAULT 'smart' COMMENT '分块策略：fixed-固定长度，paragraph-段落，smart-智能分割，table-表格专用',
    chunk_size          INT          DEFAULT 500 COMMENT '分块大小（字符数）',
    overlap_size        INT          DEFAULT 50 COMMENT '重叠大小（字符数）',
    separator           VARCHAR(100) DEFAULT '\\n\\n' COMMENT '段落分隔符',
    search_mode         VARCHAR(30)  DEFAULT 'hybrid' COMMENT '检索模式：semantic-语义，hybrid-混合，keyword-关键词',
    similarity_threshold DOUBLE      DEFAULT 0.3 COMMENT '相似度阈值',
    top_k               INT          DEFAULT 10 COMMENT '检索返回数量',
    enable_cleaning     TINYINT      DEFAULT 1 COMMENT '是否启用文本清洗',
    remove_headers_footers TINYINT   DEFAULT 0 COMMENT '是否去除页眉页脚',
    remove_empty_lines  TINYINT      DEFAULT 1 COMMENT '是否去除空行',
    merge_short_paragraphs TINYINT   DEFAULT 1 COMMENT '是否合并短段落',
    created_by          BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    updated_by          BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    deleted             TINYINT      NOT NULL DEFAULT 0 COMMENT '删除标记：0-未删除，1-已删除'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='知识库表';

DROP TABLE IF EXISTS kb_document;
CREATE TABLE kb_document (
    id                BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    knowledge_base_id BIGINT       DEFAULT NULL COMMENT '知识库 ID',
    space_id          BIGINT       DEFAULT NULL COMMENT '知识空间 ID',
    name              VARCHAR(500) DEFAULT NULL COMMENT '文档名称',
    content           LONGTEXT     DEFAULT NULL COMMENT '文档内容',
    file_path         VARCHAR(1000) DEFAULT NULL COMMENT '文件路径',
    file_type         VARCHAR(50)  DEFAULT NULL COMMENT '文件类型',
    file_size         BIGINT       DEFAULT NULL COMMENT '文件大小（字节）',
    chunk_count       INT          NOT NULL DEFAULT 0 COMMENT '分块数量',
    parse_status      TINYINT      NOT NULL DEFAULT 0 COMMENT '解析状态：0-待解析，1-解析中，2-已完成，3-失败',
    parse_error       TEXT         DEFAULT NULL COMMENT '解析错误信息',
    version           INT          DEFAULT 1 COMMENT '版本号',
    status            VARCHAR(20)  DEFAULT 'active' COMMENT '状态：active-正常，archived-归档，deleted-已删除',
    source            VARCHAR(500) DEFAULT NULL COMMENT '来源标识：confluence://space/pageId 或 local',
    user_id           BIGINT       DEFAULT NULL COMMENT '用户 ID',
    creator_id        BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    created_by        BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    updated_by        BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    deleted           TINYINT      NOT NULL DEFAULT 0 COMMENT '删除标记：0-未删除，1-已删除'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='知识文档表';

DROP TABLE IF EXISTS kb_chunk;
CREATE TABLE kb_chunk (
    id                BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    document_id       BIGINT   NOT NULL COMMENT '文档 ID',
    knowledge_base_id BIGINT   NOT NULL COMMENT '知识库 ID',
    content           LONGTEXT NOT NULL COMMENT '分块内容',
    chunk_index       INT      DEFAULT NULL COMMENT '分块序号',
    vector_id         VARCHAR(100) DEFAULT NULL COMMENT '向量 ID',
    token_count       INT      DEFAULT NULL COMMENT 'Token 数量',
    metadata          TEXT     DEFAULT NULL COMMENT '元数据（JSON）',
    status            VARCHAR(20) DEFAULT 'active' COMMENT '状态：active-启用，disabled-禁用',
    created_by        BIGINT   DEFAULT NULL COMMENT '创建者 ID',
    created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='文档分块表';

DROP TABLE IF EXISTS ft_dataset;
CREATE TABLE ft_dataset (
    id          BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    name        VARCHAR(200) NOT NULL COMMENT '数据集名称',
    description TEXT         DEFAULT NULL COMMENT '数据集描述',
    file_path   VARCHAR(1000) DEFAULT NULL COMMENT '文件路径',
    data_count  INT          NOT NULL DEFAULT 0 COMMENT '数据数量',
    format      VARCHAR(20)  DEFAULT NULL COMMENT '格式：jsonl/json/csv',
    user_id     BIGINT       DEFAULT NULL COMMENT '用户 ID',
    status      TINYINT      NOT NULL DEFAULT 1 COMMENT '状态',
    created_by  BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    updated_by  BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='微调数据集表';

DROP TABLE IF EXISTS ft_task;
CREATE TABLE ft_task (
    id                      BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    name                    VARCHAR(200) DEFAULT NULL COMMENT '任务名称',
    dataset_id              BIGINT       DEFAULT NULL COMMENT '数据集 ID',
    base_model              VARCHAR(200) DEFAULT NULL COMMENT '基础模型',
    output_model            VARCHAR(200) DEFAULT NULL COMMENT '输出模型名称',
    method                  VARCHAR(50)  DEFAULT 'qlora_4bit' COMMENT '训练方法: lora/qlora_4bit/qlora_8bit',
    learning_rate           DOUBLE       NOT NULL DEFAULT 0.00020000 COMMENT '学习率',
    epochs                  INT          NOT NULL DEFAULT 3 COMMENT '训练轮数',
    batch_size              INT          NOT NULL DEFAULT 4 COMMENT '批次大小',
    gradient_accumulation_steps INT      DEFAULT 1 COMMENT '梯度累积步数',
    lora_rank               INT          NOT NULL DEFAULT 64 COMMENT 'LoRA rank',
    lora_alpha              INT          NOT NULL DEFAULT 128 COMMENT 'LoRA alpha',
    max_seq_length          INT          NOT NULL DEFAULT 2048 COMMENT '最大序列长度',
    gradient_checkpointing  TINYINT      NOT NULL DEFAULT 1 COMMENT '梯度检查点',
    status                  TINYINT      NOT NULL DEFAULT 0 COMMENT '状态：0=pending/1=running/2=completed/3=failed/4=stopped',
    progress                TINYINT      NOT NULL DEFAULT 0 COMMENT '进度（0-100）',
    current_epoch           INT          DEFAULT 0 COMMENT '当前轮次',
    current_step            INT          DEFAULT 0 COMMENT '当前步数',
    total_steps             INT          DEFAULT 0 COMMENT '总步数',
    current_loss            DOUBLE       DEFAULT 0 COMMENT '当前Loss',
    error_msg               TEXT         DEFAULT NULL COMMENT '错误信息',
    output_path             VARCHAR(1000) DEFAULT NULL COMMENT '训练完成的模型路径',
    started_at              DATETIME     DEFAULT NULL COMMENT '开始时间',
    finished_at             DATETIME     DEFAULT NULL COMMENT '结束时间',
    elapsed_seconds         INT          DEFAULT 0 COMMENT '耗时秒数',
    user_id                 BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    created_by              BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    updated_by              BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at              DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at              DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='微调任务表';

DROP TABLE IF EXISTS qa_conversation;
CREATE TABLE qa_conversation (
    id                BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    title             VARCHAR(200) DEFAULT NULL COMMENT '会话标题',
    user_id           BIGINT       NOT NULL COMMENT '用户 ID',
    knowledge_base_id BIGINT       DEFAULT NULL COMMENT '知识库 ID',
    message_count     INT          NOT NULL DEFAULT 0 COMMENT '消息数量',
    created_by        BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    updated_by        BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='问答会话表';

DROP TABLE IF EXISTS qa_message;
CREATE TABLE qa_message (
    id              BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    conversation_id BIGINT   NOT NULL COMMENT '会话 ID',
    role            VARCHAR(20) NOT NULL COMMENT '角色：user/assistant/system',
    content         LONGTEXT NOT NULL COMMENT '消息内容',
    sources         TEXT     DEFAULT NULL COMMENT '来源信息（JSON）',
    token_count     INT      DEFAULT NULL COMMENT 'Token 数量',
    duration        INT      DEFAULT NULL COMMENT '耗时（毫秒）',
    created_by      BIGINT   DEFAULT NULL COMMENT '创建者 ID',
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='问答消息表';

DROP TABLE IF EXISTS ai_employee;
CREATE TABLE ai_employee (
    id                       BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    name                     VARCHAR(100) NOT NULL COMMENT '智能体名称',
    employee_no              INT          DEFAULT NULL COMMENT '员工编号',
    role                     VARCHAR(100) DEFAULT '助手' COMMENT '角色定位',
    description              TEXT         DEFAULT NULL COMMENT '描述',
    prompt_template_code     VARCHAR(100) DEFAULT NULL COMMENT '关联的 sys_prompt_template.code',
    knowledge_space_ids      TEXT         DEFAULT '' COMMENT '关联知识库 ID 列表，逗号分隔',
    avatar                   VARCHAR(200) DEFAULT '' COMMENT '头像图标名称',
    opening_greeting_enabled TINYINT      DEFAULT 0 COMMENT '是否启用开场白',
    opening_welcome          TEXT         DEFAULT NULL COMMENT '欢迎语内容',
    opening_questions        TEXT         DEFAULT NULL COMMENT '推荐问题列表(JSON)',
    push_opening_guidance    TINYINT      DEFAULT 0 COMMENT '是否启用12h推送开场引导',
    attachment_enabled       TINYINT      DEFAULT 0 COMMENT '是否启用附件上传',
    attachment_allowed_types TEXT         DEFAULT '' COMMENT '允许上传的文件类型',
    attachment_max_size      INT          DEFAULT 20 COMMENT '单个文件最大大小(MB)',
    model_config_id          BIGINT       DEFAULT NULL COMMENT '关联的模型配置 ID',
    ai_position_id           BIGINT       DEFAULT NULL COMMENT 'FK → ai_position.id',
    status                   VARCHAR(20)  DEFAULT 'active' COMMENT '状态：active-启用，inactive-禁用',
    creator_id               BIGINT       NOT NULL COMMENT '创建者 ID',
    updated_by               BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at               DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at               DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    code                     VARCHAR(100) DEFAULT NULL COMMENT '智能体编码'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='数字员工表';

DROP TABLE IF EXISTS ai_position;
CREATE TABLE ai_position (
    id              BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    name            VARCHAR(200) NOT NULL COMMENT '岗位名称',
    role            VARCHAR(100) DEFAULT '助手' COMMENT '角色定位',
    description     TEXT         DEFAULT NULL COMMENT '岗位描述',
    prompt_template_code VARCHAR(100) DEFAULT NULL COMMENT '关联的 sys_prompt_template.code',
    category        VARCHAR(50)  DEFAULT 'custom' COMMENT '岗位分类',
    icon            VARCHAR(100) DEFAULT 'Bot' COMMENT '图标名称',
    tags            VARCHAR(500) DEFAULT '' COMMENT '标签，逗号分隔',
    is_system       TINYINT      NOT NULL DEFAULT 0 COMMENT '是否系统预置',
    opening_greeting_enabled TINYINT DEFAULT 0 COMMENT '是否启用开场白',
    opening_welcome TEXT        DEFAULT NULL COMMENT '欢迎语内容',
    opening_questions TEXT     DEFAULT NULL COMMENT '推荐问题列表(JSON)',
    push_opening_guidance TINYINT DEFAULT 0 COMMENT '是否启用12h推送开场引导',
    creator_id      BIGINT       DEFAULT NULL COMMENT '创建者 ID（用户自定义）',
    usage_count     INT          DEFAULT 0 COMMENT '使用次数',
    created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI 岗位表';

DROP TABLE IF EXISTS mcp_plugin;
CREATE TABLE mcp_plugin (
    id                BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    name              VARCHAR(200) NOT NULL COMMENT '名称',
    description       TEXT         DEFAULT NULL COMMENT '描述',
    version           VARCHAR(50)  NOT NULL COMMENT '版本号',
    category          VARCHAR(100) DEFAULT NULL COMMENT '分类',
    status            VARCHAR(20)  DEFAULT 'active' COMMENT '状态：active=可用, deprecated=已弃用, pending=待审核',
    price             DOUBLE       DEFAULT 0 COMMENT '价格',
    is_free           TINYINT      DEFAULT 0 COMMENT '是否免费',
    subscription_type VARCHAR(50)  DEFAULT 'free' COMMENT '订阅类型',
    icon              VARCHAR(100) DEFAULT NULL COMMENT '图标(emoji)',
    tags              TEXT         DEFAULT NULL COMMENT '标签(JSON数组)',
    author            VARCHAR(200) DEFAULT NULL COMMENT '作者',
    jar_key           VARCHAR(500) DEFAULT NULL COMMENT 'JAR文件存储key',
    is_market         TINYINT      DEFAULT 0 COMMENT '来源：1=官网市场, 0=企业自建',
    plugin_key        VARCHAR(200) DEFAULT NULL COMMENT '插件唯一标识',
    launch_type       VARCHAR(20)  DEFAULT 'jar' COMMENT '启动类型：jar/python',
    md5               VARCHAR(64)  DEFAULT NULL COMMENT 'JAR文件MD5',
    file_size         BIGINT       DEFAULT NULL COMMENT 'JAR文件大小(字节)',
    config_schema     TEXT         DEFAULT NULL COMMENT '配置字段定义(JSON)',
    tool_definitions  TEXT         DEFAULT NULL COMMENT '工具定义(JSON)',
    readme            TEXT         DEFAULT NULL COMMENT '插件简介（Markdown 格式）',
    created_by        BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    updated_by        BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='MCP 插件表';

DROP TABLE IF EXISTS mcp_server;
CREATE TABLE IF NOT EXISTS mcp_server (
    id                BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID（雪花算法）',
    name              VARCHAR(200) NOT NULL COMMENT '名称',
    description       TEXT         DEFAULT NULL COMMENT '描述',
    version           VARCHAR(50)  DEFAULT NULL COMMENT '版本',
    transport_type    VARCHAR(20)  DEFAULT NULL COMMENT '传输协议：stdio / sse / streamable_http',
    command           TEXT         DEFAULT NULL COMMENT 'stdio 启动命令',
    working_dir       VARCHAR(500) DEFAULT NULL COMMENT '工作目录',
    env_vars          TEXT         DEFAULT NULL COMMENT '环境变量（JSON）',
    server_url        VARCHAR(500) DEFAULT NULL COMMENT 'SSE 服务地址',
    health_check_url  VARCHAR(500) DEFAULT NULL COMMENT '健康检查地址',
    auth_type         VARCHAR(20)  DEFAULT NULL COMMENT '认证类型：none/api_key/basic/bearer/oauth2',
    auth_config       TEXT         DEFAULT NULL COMMENT '认证配置（JSON）',
    status            VARCHAR(20)  DEFAULT NULL COMMENT '运行状态：running/stopped/error',
    error_message     TEXT         DEFAULT NULL COMMENT '最近错误信息',
    last_heartbeat    DATETIME     DEFAULT NULL COMMENT '最近心跳时间',
    category          VARCHAR(100) DEFAULT NULL COMMENT '分类',
    visibility        VARCHAR(30)  DEFAULT NULL COMMENT '可见范围：private/public',
    allowed_agents    TEXT         DEFAULT NULL COMMENT '允许调用的 Agent ID 列表（逗号分隔）',
    allowed_users     TEXT         DEFAULT NULL COMMENT '允许调用的用户 ID 列表（逗号分隔）',
    rate_limit        INT          DEFAULT NULL COMMENT '每秒最大调用次数',
    timeout_ms        INT          DEFAULT NULL COMMENT '超时时间（毫秒）',
    retry_count       INT          DEFAULT NULL COMMENT '失败重试次数',
    retry_interval    INT          DEFAULT NULL COMMENT '重试间隔（毫秒）',
    is_system         TINYINT      DEFAULT NULL COMMENT '是否系统预制',
    icon              VARCHAR(100) DEFAULT NULL COMMENT '图标',
    tags              VARCHAR(500) DEFAULT NULL COMMENT '标签（逗号分隔）',
    source_type       VARCHAR(50)  DEFAULT NULL COMMENT '来源类型：native/connector/openapi',
    source_id         VARCHAR(200) DEFAULT NULL COMMENT '来源 ID',
    connector_id      BIGINT       DEFAULT NULL COMMENT '关联的企业联接器 ID',
    data_level        VARCHAR(30)  DEFAULT NULL COMMENT '数据敏感级别：PUBLIC/AGGREGATED/SENSITIVE',
    created_by        BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='MCP 服务器表';

DROP TABLE IF EXISTS mcp_call_log;
CREATE TABLE IF NOT EXISTS mcp_call_log (
    id              BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    session_id      VARCHAR(100) DEFAULT NULL COMMENT '会话 ID',
    agent_id        BIGINT   DEFAULT NULL COMMENT 'Agent ID',
    tool_name       VARCHAR(200) DEFAULT NULL COMMENT '工具名称',
    input_params    TEXT     DEFAULT NULL COMMENT '输入参数（JSON）',
    output_result   TEXT     DEFAULT NULL COMMENT '输出结果（JSON）',
    status          VARCHAR(20)  DEFAULT NULL COMMENT '状态：success/failed',
    error_message   TEXT     DEFAULT NULL COMMENT '错误信息',
    duration_ms     INT      DEFAULT NULL COMMENT '耗时（毫秒）',
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='MCP 调用日志表';

DROP TABLE IF EXISTS mcp_plugin_instance;
CREATE TABLE IF NOT EXISTS mcp_plugin_instance (
    id              BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID（雪花算法）',
    plugin_id       BIGINT   DEFAULT NULL COMMENT 'FK → mcp_plugin.id',
    server_type     VARCHAR(20) DEFAULT NULL COMMENT '宿主类型：python / java',
    server_id       BIGINT   DEFAULT NULL COMMENT 'FK → mcp_server.id',
    name            VARCHAR(200) DEFAULT NULL COMMENT '实例名称',
    config_json     TEXT     DEFAULT NULL COMMENT '实例配置（加密JSON）',
    status          VARCHAR(20) DEFAULT NULL COMMENT '运行状态：running/stopped/error',
    created_by      BIGINT   DEFAULT NULL COMMENT '创建者 ID',
    updated_by      BIGINT   DEFAULT NULL COMMENT '更新者 ID',
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='MCP 插件实例表';

DROP TABLE IF EXISTS mcp_my_tool;
CREATE TABLE IF NOT EXISTS mcp_my_tool (
    id                    BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID（雪花算法）',
    name                  VARCHAR(200) NOT NULL COMMENT '工具名称',
    description           TEXT         DEFAULT NULL COMMENT '工具描述',
    input_schema          TEXT         DEFAULT NULL COMMENT '输入参数 JSON Schema',
    output_schema         TEXT         DEFAULT NULL COMMENT '输出结果 JSON Schema',
    source_type           VARCHAR(50)  DEFAULT NULL COMMENT '来源：plugin_instance / self_registered',
    instance_id           BIGINT       DEFAULT NULL COMMENT 'FK → mcp_plugin_instance.id',
    server_id             BIGINT       DEFAULT NULL COMMENT 'FK → mcp_server.id',
    is_enabled            TINYINT      DEFAULT NULL COMMENT '是否启用',
    risk_level            VARCHAR(30)  DEFAULT NULL COMMENT '风险等级：read/write/action/external/dangerous',
    requires_confirmation TINYINT      DEFAULT NULL COMMENT '是否需要用户确认',
    visibility            VARCHAR(30)  DEFAULT NULL COMMENT '可见性：public/guarded/internal/admin',
    allowed_modes         VARCHAR(200) DEFAULT NULL COMMENT '允许运行模式，逗号分隔',
    rate_limit            INT          DEFAULT NULL COMMENT '工具级每秒限流',
    created_at            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='MCP 工具表';

DROP TABLE IF EXISTS mcp_agent_binding;
CREATE TABLE IF NOT EXISTS mcp_agent_binding (
    id            BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID（雪花算法）',
    agent_id      BIGINT   NOT NULL COMMENT 'Agent ID',
    instance_id   BIGINT   DEFAULT NULL COMMENT 'MCP Plugin Instance ID',
    tool_ids      TEXT     DEFAULT NULL COMMENT '可用 Tool ID 列表（逗号分隔，空=全部）',
    is_enabled    TINYINT  DEFAULT NULL COMMENT '是否启用',
    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='MCP Agent 绑定表';

DROP TABLE IF EXISTS wf_workflow;
CREATE TABLE wf_workflow (
    id          BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    name        VARCHAR(200) NOT NULL COMMENT '工作流名称',
    description TEXT         DEFAULT NULL COMMENT '描述',
    nodes       TEXT         DEFAULT NULL COMMENT '节点配置',
    edges       TEXT         DEFAULT NULL COMMENT '边配置',
    config      TEXT         DEFAULT NULL COMMENT '工作流全局配置（变量、参数等）',
    version     INT          DEFAULT 1 COMMENT '版本号',
    status      VARCHAR(20)  DEFAULT 'draft' COMMENT '状态：draft-草稿，published-已发布，disabled-已禁用',
    creator_id  BIGINT       NOT NULL COMMENT '创建者 ID',
    created_by  BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    updated_by  BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    next_run_time    DATETIME     DEFAULT NULL COMMENT '下次运行时间',
    last_run_time    DATETIME     DEFAULT NULL COMMENT '上次运行时间',
    total_runs       INT          DEFAULT 0 COMMENT '总运行次数',
    success_rate     DOUBLE       DEFAULT 0 COMMENT '成功率'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='工作流表';

DROP TABLE IF EXISTS wf_execution;
CREATE TABLE wf_execution (
    id               BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    workflow_id      BIGINT   NOT NULL COMMENT '工作流 ID',
    status           VARCHAR(20) DEFAULT 'running' COMMENT '状态：running-运行中，completed-已完成，failed-失败，cancelled-已取消',
    input_data       TEXT     DEFAULT NULL COMMENT '输入数据',
    output_data      TEXT     DEFAULT NULL COMMENT '输出数据',
    error_message    TEXT     DEFAULT NULL COMMENT '错误信息',
    start_time       DATETIME DEFAULT NULL COMMENT '开始时间',
    end_time         DATETIME DEFAULT NULL COMMENT '结束时间',
    node_executions  TEXT     DEFAULT NULL COMMENT '节点执行记录',
    created_by       BIGINT   DEFAULT NULL COMMENT '创建者 ID',
    created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    trigger_type     VARCHAR(30) DEFAULT 'manual' COMMENT '触发类型',
    duration_ms      INT DEFAULT NULL COMMENT '耗时(毫秒)',
    updated_by       BIGINT DEFAULT NULL COMMENT '更新者 ID',
    session_id       VARCHAR(100) DEFAULT NULL COMMENT '会话 ID'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='工作流执行记录表';

DROP TABLE IF EXISTS ec_connector;
CREATE TABLE ec_connector (
    id              BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    name            VARCHAR(200) NOT NULL COMMENT '联接器名称',
    type            VARCHAR(50)  NOT NULL COMMENT '类型：erp/crm/oa/database 等',
    description     TEXT         DEFAULT NULL COMMENT '描述',
    status          VARCHAR(30)  DEFAULT 'disconnected' COMMENT '状态：connected-已连接，disconnected-未连接，error-错误',
    config          TEXT         DEFAULT NULL COMMENT '配置信息',
    sync_status     VARCHAR(30)  DEFAULT 'synced' COMMENT '同步状态：synced-已同步，syncing-同步中，failed-同步失败',
    last_sync_time  DATETIME     DEFAULT NULL COMMENT '最后同步时间',
    creator_id      BIGINT       NOT NULL COMMENT '创建者 ID',
    created_by      BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    updated_by      BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='企业联接器表';

DROP TABLE IF EXISTS kb_permission;
CREATE TABLE kb_permission (
    id              BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    space_id        BIGINT   NOT NULL COMMENT '知识空间 ID',
    role_id         BIGINT   DEFAULT NULL COMMENT '角色 ID',
    user_id         BIGINT   DEFAULT NULL COMMENT '用户 ID',
    permission_type VARCHAR(30) NOT NULL COMMENT '权限类型：read-读取，edit-编辑，manage-管理',
    created_by      BIGINT   DEFAULT NULL COMMENT '创建者 ID',
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='知识库权限表';

DROP TABLE IF EXISTS kb_document_version;
CREATE TABLE kb_document_version (
    id              BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    document_id     BIGINT   NOT NULL COMMENT '文档 ID',
    version_num     INT      NOT NULL COMMENT '版本号',
    content_diff    LONGTEXT DEFAULT NULL COMMENT '内容差异',
    editor_id       BIGINT   NOT NULL COMMENT '编辑者 ID',
    edit_time       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '编辑时间',
    operation_log   TEXT     DEFAULT NULL COMMENT '操作日志',
    created_by      BIGINT   DEFAULT NULL COMMENT '创建者 ID'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='文档版本表';

DROP TABLE IF EXISTS sys_user_role;
CREATE TABLE sys_user_role (
    id       BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    user_id  BIGINT NOT NULL COMMENT '用户 ID',
    role_id  BIGINT NOT NULL COMMENT '角色 ID',
    created_by BIGINT DEFAULT NULL COMMENT '创建者 ID',
    updated_by BIGINT DEFAULT NULL COMMENT '更新者 ID',
    UNIQUE KEY uk_user_role (user_id, role_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户角色关联表';

DROP TABLE IF EXISTS system_config;
CREATE TABLE system_config (
    id            BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    config_key    VARCHAR(200) NOT NULL COMMENT '配置键名',
    config_value  TEXT         DEFAULT NULL COMMENT '配置值',
    config_type   VARCHAR(50)  DEFAULT 'other' COMMENT '配置类型: platform/system/enterprise',
    description   TEXT         DEFAULT NULL COMMENT '配置描述',
    created_by    BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    updated_by    BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at    DATETIME     DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at    DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    UNIQUE KEY uk_config_key (config_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='系统配置表';
CREATE INDEX idx_system_config_type ON system_config(config_type);

DROP TABLE IF EXISTS sys_audit_log;
CREATE TABLE sys_audit_log (
    id              BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    operation_type  VARCHAR(50)  NOT NULL COMMENT '操作类型：create/update/delete/train/deploy/rollback/sample',
    operation       VARCHAR(200) NOT NULL COMMENT '操作名称',
    details         TEXT         DEFAULT NULL COMMENT '操作详情',
    target_type     VARCHAR(50)  NOT NULL COMMENT '目标类型：dataset/task/model/version/user/role/knowledge/workflow/connector/plugin',
    target_id       VARCHAR(100) DEFAULT NULL COMMENT '目标 ID',
    target_name     VARCHAR(200) DEFAULT NULL COMMENT '目标名称',
    operator_id     BIGINT       DEFAULT NULL COMMENT '操作者 ID',
    operator_name   VARCHAR(100) DEFAULT NULL COMMENT '操作者名称',
    operator_role   VARCHAR(100) DEFAULT NULL COMMENT '操作者角色',
    ip              VARCHAR(50)  DEFAULT NULL COMMENT 'IP 地址',
    status          VARCHAR(20)  DEFAULT 'success' COMMENT '状态：success/failed/warning',
    duration        INT          DEFAULT 0 COMMENT '耗时（毫秒）',
    created_by      BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='审计日志表';

DROP TABLE IF EXISTS kb_document_job;
CREATE TABLE kb_document_job (
    id                BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    document_id       BIGINT       NOT NULL COMMENT '文档 ID',
    knowledge_base_id BIGINT       NOT NULL COMMENT '知识库 ID',
    file_key          VARCHAR(500) NOT NULL COMMENT '对象存储 key',
    status            VARCHAR(20)  NOT NULL DEFAULT 'pending' COMMENT '状态：pending/processing/completed/failed',
    retry_count       TINYINT      NOT NULL DEFAULT 0 COMMENT '已重试次数',
    max_retries       TINYINT      NOT NULL DEFAULT 3 COMMENT '最大重试次数',
    progress          TINYINT      NOT NULL DEFAULT 0 COMMENT '进度 0-100',
    current_step      VARCHAR(200) DEFAULT '' COMMENT '当前处理步骤描述',
    error_message     TEXT         DEFAULT NULL COMMENT '错误信息',
    created_by        BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    updated_by        BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='文档处理任务表';

DROP TABLE IF EXISTS model_download_job;
CREATE TABLE model_download_job (
    id                BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    model_id          VARCHAR(200) NOT NULL COMMENT '模型标识 (如 qwen2.5-7b-ollama)',
    model_name        VARCHAR(200) NOT NULL COMMENT '模型显示名称',
    engine            VARCHAR(50)  NOT NULL DEFAULT 'ollama' COMMENT '引擎类型: ollama / vllm / direct',
    pull_name         VARCHAR(500) NOT NULL COMMENT 'Ollama pull 名称或 HuggingFace repo_id',
    status            VARCHAR(20)  NOT NULL DEFAULT 'pending' COMMENT '状态：pending/running/completed/failed',
    retry_count       TINYINT      NOT NULL DEFAULT 0 COMMENT '已重试次数',
    max_retries       TINYINT      NOT NULL DEFAULT 3 COMMENT '最大重试次数',
    progress          TINYINT      NOT NULL DEFAULT 0 COMMENT '进度 0-100',
    current_step      VARCHAR(200) DEFAULT '' COMMENT '当前步骤描述',
    error_message     TEXT         DEFAULT NULL COMMENT '错误信息',
    created_by        BIGINT       DEFAULT NULL COMMENT '创建者用户ID',
    updated_by        BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='模型下载任务表';
CREATE INDEX idx_model_download_job_status ON model_download_job(status);

DROP TABLE IF EXISTS kb_recall_history;
CREATE TABLE kb_recall_history (
    id              BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    query           TEXT     NOT NULL COMMENT '查询文本',
    space_id        BIGINT   NOT NULL COMMENT '知识空间 ID',
    space_name      VARCHAR(200) DEFAULT NULL COMMENT '知识空间名称',
    top_k           INT      NOT NULL DEFAULT 5 COMMENT '返回数量',
    retrieve_type   VARCHAR(30) DEFAULT 'semantic' COMMENT '检索类型',
    results_json    TEXT     DEFAULT NULL COMMENT '检索结果 JSON',
    rating          VARCHAR(50) DEFAULT NULL COMMENT '评分',
    issues          TEXT     DEFAULT NULL COMMENT '问题描述',
    notes           TEXT     DEFAULT NULL COMMENT '备注',
    duration        INT      DEFAULT 0 COMMENT '耗时(ms)',
    created_by      BIGINT   DEFAULT NULL COMMENT '创建人 ID',
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='检索历史记录表';

DROP TABLE IF EXISTS kb_evaluation_task;
CREATE TABLE kb_evaluation_task (
    id              BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    name            VARCHAR(200) NOT NULL COMMENT '任务名称',
    model           VARCHAR(200) DEFAULT NULL COMMENT '模型名称',
    dataset         VARCHAR(200) DEFAULT NULL COMMENT '数据集',
    metrics         TEXT         DEFAULT NULL COMMENT '评估指标',
    status          VARCHAR(20)  NOT NULL DEFAULT 'pending' COMMENT '状态',
    progress        TINYINT      NOT NULL DEFAULT 0 COMMENT '进度 0-100',
    score           DOUBLE       DEFAULT NULL COMMENT '综合得分',
    description     TEXT         DEFAULT NULL COMMENT '描述',
    created_by      BIGINT       DEFAULT NULL COMMENT '创建人 ID',
    updated_by      BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    completed_at    DATETIME     DEFAULT NULL COMMENT '完成时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='知识库评测任务表';

DROP TABLE IF EXISTS kb_confluence_config;
CREATE TABLE kb_confluence_config (
    id                    BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    knowledge_base_id     BIGINT       NOT NULL COMMENT '知识库 ID',
    confluence_url        VARCHAR(500) NOT NULL COMMENT 'Confluence 地址',
    username              VARCHAR(200) NOT NULL COMMENT '用户名/邮箱',
    api_token             VARCHAR(500) NOT NULL COMMENT 'API Token',
    space_key             VARCHAR(100) DEFAULT NULL COMMENT '空间标识',
    space_name            VARCHAR(200) DEFAULT NULL COMMENT '空间名称',
    sync_type             VARCHAR(30)  DEFAULT 'incremental' COMMENT '同步类型：full-全量，incremental-增量',
    auto_sync             TINYINT      DEFAULT 0 COMMENT '自动同步：0-否，1-是',
    sync_interval_hours   INT          DEFAULT 24 COMMENT '同步间隔(小时)',
    is_connected          TINYINT      DEFAULT 0 COMMENT '是否已连接：0-否，1-是',
    last_sync_at          BIGINT       DEFAULT NULL COMMENT '最后同步时间戳',
    created_by            BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    updated_by            BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at            DATETIME     DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at            DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Confluence 同步配置表';

DROP TABLE IF EXISTS kb_confluence_sync_record;
CREATE TABLE kb_confluence_sync_record (
    id              BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    config_id       BIGINT       NOT NULL COMMENT '配置 ID',
    knowledge_base_id BIGINT     NOT NULL COMMENT '知识库 ID',
    space_key       VARCHAR(100) DEFAULT NULL COMMENT '空间标识',
    space_name      VARCHAR(200) DEFAULT NULL COMMENT '空间名称',
    sync_type       VARCHAR(30)  NOT NULL COMMENT '同步类型',
    status          VARCHAR(30)  NOT NULL DEFAULT 'syncing' COMMENT '状态：syncing-同步中，success-成功，failed-失败',
    page_count      INT          DEFAULT 0 COMMENT '页面总数',
    success_count   INT          DEFAULT 0 COMMENT '成功数',
    fail_count      INT          DEFAULT 0 COMMENT '失败数',
    error_message   TEXT         DEFAULT NULL COMMENT '错误信息',
    started_at      DATETIME     DEFAULT NULL COMMENT '开始时间',
    completed_at    DATETIME     DEFAULT NULL COMMENT '完成时间',
    created_by      BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    created_at      DATETIME     DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Confluence 同步记录表';

DROP TABLE IF EXISTS ai_model_config;
CREATE TABLE ai_model_config (
    id            BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    name          VARCHAR(200) NOT NULL COMMENT '模型名称',
    type          VARCHAR(20)  NOT NULL COMMENT '模型类型: api/local',
    provider      VARCHAR(100) NOT NULL COMMENT '提供商: openai/anthropic/deepseek/qwen/llama/custom',
    api_key       TEXT         DEFAULT NULL COMMENT 'API 密钥',
    api_endpoint  VARCHAR(500) DEFAULT NULL COMMENT 'API 端点',
    model_name    VARCHAR(200) DEFAULT NULL COMMENT '模型标识',
    model_path    VARCHAR(1000) DEFAULT NULL COMMENT '模型路径(本地模型)',
    adapter_path  VARCHAR(1000) DEFAULT NULL COMMENT 'LoRA adapter路径',
    gpu_enabled   TINYINT      DEFAULT 0 COMMENT '是否启用GPU',
    max_tokens    INT          DEFAULT 4096 COMMENT '最大Token数',
    temperature   DOUBLE       DEFAULT 0.7 COMMENT '温度参数',
    enabled       TINYINT      DEFAULT 0 COMMENT '是否启用',
    is_default    TINYINT      DEFAULT 0 COMMENT '是否默认模型',
    sort_order    INT          DEFAULT 0 COMMENT '排序',
    remarks       TEXT         DEFAULT NULL COMMENT '备注',
    creator_id    BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    created_by    BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    updated_by    BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at    DATETIME     DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at    DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI 模型配置表';
CREATE INDEX idx_ai_model_config_type ON ai_model_config(type);
CREATE INDEX idx_ai_model_config_provider ON ai_model_config(provider);
CREATE INDEX idx_ai_model_config_enabled ON ai_model_config(enabled);

DROP TABLE IF EXISTS model_download_registry;
CREATE TABLE model_download_registry (
    id                BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    model_id          VARCHAR(200) NOT NULL COMMENT '模型唯一标识 (如 qwen2.5-7b-ollama)',
    name              VARCHAR(200) NOT NULL COMMENT '模型显示名称',
    engine            VARCHAR(50)  NOT NULL DEFAULT 'ollama' COMMENT '引擎类型: ollama / vllm / direct',
    pull_name         VARCHAR(500) NOT NULL COMMENT 'Ollama pull 名称或 HuggingFace repo_id',
    disk_size_gb      DOUBLE       NOT NULL DEFAULT 0 COMMENT '下载大小 (GB)',
    ram_required_gb   DOUBLE       NOT NULL DEFAULT 8 COMMENT '最低 RAM (GB)',
    vram_required_gb  DOUBLE       NOT NULL DEFAULT 0 COMMENT '最低 VRAM (GB, 0=CPU only)',
    supports_cpu      TINYINT      NOT NULL DEFAULT 1 COMMENT '是否支持纯 CPU 运行',
    requires_os       VARCHAR(20)  DEFAULT NULL COMMENT '限制 OS: linux/windows/darwin',
    requires_arch     VARCHAR(20)  DEFAULT NULL COMMENT '限制 arch: x86_64/arm64',
    requires_gpu      TINYINT      DEFAULT NULL COMMENT 'True=必须 GPU, NULL=不限',
    description       TEXT         DEFAULT '' COMMENT '模型描述',
    recommended_for   TEXT         DEFAULT '' COMMENT '推荐场景 (逗号分隔)',
    sort_order        INT          NOT NULL DEFAULT 0 COMMENT '排序号',
    model_type        VARCHAR(50)  DEFAULT '' COMMENT '模型架构类型: qwen2 / llama / glm / baichuan',
    size_label        VARCHAR(20)  DEFAULT '' COMMENT '参数量标签: 7B / 8B / 9B / 14B',
    context_length    INT          DEFAULT 0 COMMENT '上下文长度 (token 数)',
    enabled           TINYINT      NOT NULL DEFAULT 1 COMMENT '是否启用',
    created_by        BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    updated_by        BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at        DATETIME     DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at        DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    UNIQUE KEY uk_model_id (model_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='模型下载注册表';
CREATE INDEX idx_model_download_registry_engine ON model_download_registry(engine);
CREATE INDEX idx_model_download_registry_enabled ON model_download_registry(enabled);

DROP TABLE IF EXISTS model_provider;
CREATE TABLE model_provider (
    id              VARCHAR(100) NOT NULL PRIMARY KEY COMMENT '提供商标识 (如 openai/deepseek)',
    name            VARCHAR(200) NOT NULL COMMENT '显示名称',
    type            VARCHAR(20)  NOT NULL DEFAULT 'api' COMMENT '类型: api/local',
    default_endpoint VARCHAR(500) DEFAULT NULL COMMENT '默认 API 端点',
    default_models  TEXT         DEFAULT NULL COMMENT '默认模型列表 (JSON 数组)',
    sort_order      INT          NOT NULL DEFAULT 0 COMMENT '排序号',
    enabled         TINYINT      NOT NULL DEFAULT 1 COMMENT '是否启用',
    created_at      DATETIME     DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at      DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='模型提供商表';

-- ============================================================
-- 开放平台表
-- ============================================================

DROP TABLE IF EXISTS open_platform_config;
CREATE TABLE open_platform_config (
    id              BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    config_key      VARCHAR(200) NOT NULL COMMENT '配置键',
    config_value    TEXT         DEFAULT NULL COMMENT '配置值',
    description     TEXT         DEFAULT NULL COMMENT '配置描述',
    status          TINYINT      DEFAULT 1 COMMENT '状态：1-启用，0-禁用',
    created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    UNIQUE KEY uk_open_config_key (config_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='开放平台配置表';

DROP TABLE IF EXISTS open_platform_api_key;
CREATE TABLE open_platform_api_key (
    id BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    name VARCHAR(200) NOT NULL COMMENT '名称',
    api_key VARCHAR(500) NOT NULL COMMENT 'API 密钥',
    enabled TINYINT      DEFAULT 1 COMMENT '是否启用',
    expire_time DATETIME     DEFAULT NULL COMMENT '过期时间',
    total_calls BIGINT      DEFAULT 0 COMMENT '总调用次数',
    monthly_calls BIGINT    DEFAULT 0 COMMENT '月调用次数',
    last_call_time DATETIME DEFAULT NULL COMMENT '最后调用时间',
    deleted TINYINT        DEFAULT 0 COMMENT '删除标记：0-未删除，1-已删除',
    created_at DATETIME     DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    created_by BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    updated_by BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    UNIQUE KEY uk_api_key (api_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='开放平台 API 密钥表';

DROP TABLE IF EXISTS open_im_channel_config;
CREATE TABLE open_im_channel_config (
    id BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    platform_type VARCHAR(50) NOT NULL COMMENT '平台类型：feishu/dingtalk/wecom/wechat',
    app_id VARCHAR(200) DEFAULT NULL COMMENT '应用 ID',
    app_secret TEXT        DEFAULT NULL COMMENT '应用密钥',
    corp_id VARCHAR(200) DEFAULT NULL COMMENT '企业 ID（企业微信）',
    agent_id VARCHAR(200) DEFAULT NULL COMMENT '应用 Agent ID',
    webhook_url VARCHAR(500) DEFAULT NULL COMMENT 'Webhook URL',
    token TEXT             DEFAULT NULL COMMENT '验证 Token',
    encoding_aes_key TEXT  DEFAULT NULL COMMENT '消息加解密密钥',
    mini_program_app_id VARCHAR(200) DEFAULT NULL COMMENT '小程序 AppID',
    mini_program_secret TEXT DEFAULT NULL COMMENT '小程序 Secret',
    status VARCHAR(30)     DEFAULT 'disconnected' COMMENT '状态',
    enabled TINYINT        DEFAULT 0 COMMENT '是否启用',
    security_level VARCHAR(20) DEFAULT 'medium' COMMENT '安全级别：low/medium/high',
    require_audit TINYINT  DEFAULT 0 COMMENT '是否需审核：0-否，1-是',
    max_response_length INT DEFAULT 2000 COMMENT '最大响应长度',
    allowed_content_types VARCHAR(500) DEFAULT 'text,image,file' COMMENT '允许的内容类型',
    extra_config TEXT      DEFAULT NULL COMMENT '额外配置（JSON）',
    deleted TINYINT        DEFAULT 0 COMMENT '删除标记：0-未删除，1-已删除',
    created_at DATETIME    DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at DATETIME    DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    created_by BIGINT      DEFAULT NULL COMMENT '创建者 ID',
    updated_by BIGINT      DEFAULT NULL COMMENT '更新者 ID',
    UNIQUE KEY uk_im_platform (platform_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='IM 渠道配置表';

DROP TABLE IF EXISTS open_external_capability;
CREATE TABLE open_external_capability (
    id BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    type VARCHAR(100) NOT NULL COMMENT '能力类型',
    name VARCHAR(200) NOT NULL COMMENT '名称',
    description TEXT DEFAULT NULL COMMENT '描述',
    source_id BIGINT NOT NULL COMMENT '来源 ID',
    endpoint VARCHAR(500) NOT NULL COMMENT '接入端点',
    access_key VARCHAR(500) NOT NULL COMMENT '访问密钥',
    channels TEXT DEFAULT '[]' COMMENT '渠道列表（JSON）',
    status VARCHAR(30) DEFAULT 'active' COMMENT '状态',
    allow_anonymous TINYINT DEFAULT 0 COMMENT '允许匿名：0-否，1-是',
    rate_limit INT DEFAULT 100 COMMENT '速率限制（每分钟）',
    response_mode VARCHAR(20) DEFAULT 'sync' COMMENT '响应模式：sync/async',
    timeout INT DEFAULT 30 COMMENT '超时时间（秒）',
    extra_config TEXT DEFAULT NULL COMMENT '额外配置（JSON）',
    deleted TINYINT DEFAULT 0 COMMENT '删除标记：0-未删除，1-已删除',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    created_by BIGINT DEFAULT NULL COMMENT '创建者 ID',
    updated_by BIGINT DEFAULT NULL COMMENT '更新者 ID'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='开放平台外部能力表';

DROP TABLE IF EXISTS agent_im_binding;
CREATE TABLE agent_im_binding (
    id BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    agent_id BIGINT NOT NULL COMMENT 'FK → ai_employee.id',
    platform_type VARCHAR(50) NOT NULL COMMENT '平台类型：feishu/dingtalk/wecom',
    binding_name VARCHAR(200) DEFAULT NULL COMMENT '渠道别名',
    app_id VARCHAR(200) DEFAULT NULL COMMENT 'App ID',
    app_secret TEXT DEFAULT NULL COMMENT 'App Secret',
    corp_id VARCHAR(200) DEFAULT NULL COMMENT '企业ID（企业微信专用）',
    platform_agent_id VARCHAR(200) DEFAULT NULL COMMENT 'AgentId（企业微信专用）',
    token TEXT DEFAULT NULL COMMENT 'Token（Webhook 验证）',
    encoding_aes_key TEXT DEFAULT NULL COMMENT 'EncodingAESKey',
    extra_config TEXT DEFAULT NULL COMMENT '扩展配置（JSON）',
    status VARCHAR(30) DEFAULT 'disconnected' COMMENT '连接状态',
    enabled TINYINT DEFAULT 1 COMMENT '是否启用：0-禁用，1-启用',
    deleted TINYINT DEFAULT 0 COMMENT '删除标记',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    created_by BIGINT DEFAULT NULL COMMENT '创建者 ID',
    updated_by BIGINT DEFAULT NULL COMMENT '更新者 ID'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Agent IM 绑定表';

DROP TABLE IF EXISTS open_platform_access_log;
CREATE TABLE open_platform_access_log (
    id BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    access_time DATETIME NOT NULL COMMENT '访问时间',
    platform VARCHAR(50) NOT NULL COMMENT '平台',
    user_type VARCHAR(50) NOT NULL COMMENT '用户类型',
    user_id VARCHAR(200) DEFAULT NULL COMMENT '用户 ID',
    user_name VARCHAR(200) DEFAULT NULL COMMENT '用户名称',
    source_ip VARCHAR(50) DEFAULT NULL COMMENT '来源 IP',
    action VARCHAR(200) NOT NULL COMMENT '操作动作',
    resource_id VARCHAR(200) DEFAULT NULL COMMENT '资源 ID',
    resource_name VARCHAR(200) DEFAULT NULL COMMENT '资源名称',
    request_content TEXT DEFAULT NULL COMMENT '请求内容',
    response_content TEXT DEFAULT NULL COMMENT '响应内容',
    status VARCHAR(30) NOT NULL COMMENT '状态',
    duration INT DEFAULT 0 COMMENT '耗时（毫秒）',
    tools_called TEXT DEFAULT NULL COMMENT '调用的工具列表',
    is_sensitive TINYINT DEFAULT 0 COMMENT '是否敏感操作：0-否，1-是',
    sensitive_words TEXT DEFAULT NULL COMMENT '命中的敏感词',
    api_key_id BIGINT DEFAULT NULL COMMENT 'API 密钥 ID',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='开放平台访问日志表';

DROP TABLE IF EXISTS skill_git_repo;
CREATE TABLE skill_git_repo (
    id                BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID',
    name              VARCHAR(200) NOT NULL COMMENT '仓库显示名称',
    url               VARCHAR(500) NOT NULL COMMENT 'Git 仓库地址',
    branch            VARCHAR(100) DEFAULT NULL COMMENT '分支（为空则默认 main）',
    conflict_strategy VARCHAR(20)  DEFAULT NULL COMMENT '冲突策略: skip/override/rename',
    enabled           TINYINT      NOT NULL DEFAULT 1 COMMENT '是否启用：1-启用，0-停用',
    description       TEXT         DEFAULT NULL COMMENT '描述',
    last_sync_status  VARCHAR(20)  DEFAULT NULL COMMENT '最近同步状态: success/error',
    last_sync_message VARCHAR(500) DEFAULT NULL COMMENT '最近同步消息',
    last_sync_at      DATETIME     DEFAULT NULL COMMENT '最近同步时间',
    created_by        BIGINT       DEFAULT NULL COMMENT '创建者 ID',
    updated_by        BIGINT       DEFAULT NULL COMMENT '更新者 ID',
    created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    UNIQUE KEY uk_skill_git_repo_url (url)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Git 技能仓库配置';

-- ============================================================
-- 索引
-- ============================================================

CREATE INDEX idx_ai_agent_creator_id ON ai_employee(creator_id);
CREATE INDEX idx_ai_agent_status ON ai_employee(status);
CREATE INDEX idx_mcp_plugin_category ON mcp_plugin(category);
CREATE INDEX idx_mcp_plugin_status ON mcp_plugin(status);
CREATE INDEX idx_mcp_server_status ON mcp_server(status);
CREATE INDEX idx_mcp_server_visibility ON mcp_server(visibility);
CREATE INDEX idx_mcp_call_log_session ON mcp_call_log(session_id);
CREATE INDEX idx_mcp_call_log_agent ON mcp_call_log(agent_id);
CREATE INDEX idx_mcp_call_log_created ON mcp_call_log(created_at);
CREATE INDEX idx_mcp_plugin_instance_plugin ON mcp_plugin_instance(plugin_id);
CREATE INDEX idx_mcp_plugin_instance_server ON mcp_plugin_instance(server_id);
CREATE INDEX idx_mcp_my_tool_instance ON mcp_my_tool(instance_id);
CREATE INDEX idx_mcp_my_tool_server ON mcp_my_tool(server_id);
CREATE INDEX idx_mcp_agent_binding_agent ON mcp_agent_binding(agent_id);
CREATE INDEX idx_mcp_agent_binding_instance ON mcp_agent_binding(instance_id);
CREATE INDEX idx_wf_workflow_creator_id ON wf_workflow(creator_id);
CREATE INDEX idx_wf_workflow_status ON wf_workflow(status);
CREATE INDEX idx_wf_execution_workflow_id ON wf_execution(workflow_id);
CREATE INDEX idx_wf_execution_status ON wf_execution(status);
CREATE INDEX idx_ec_connector_type ON ec_connector(type);
CREATE INDEX idx_ec_connector_status ON ec_connector(status);
CREATE INDEX idx_ec_connector_creator_id ON ec_connector(creator_id);
CREATE INDEX idx_kb_permission_space_id ON kb_permission(space_id);
CREATE INDEX idx_kb_permission_role_id ON kb_permission(role_id);
CREATE INDEX idx_kb_permission_user_id ON kb_permission(user_id);
CREATE INDEX idx_kb_document_version_document_id ON kb_document_version(document_id);
CREATE INDEX idx_sys_user_role_role_id ON sys_user_role(role_id);
CREATE INDEX idx_sys_audit_log_operation_type ON sys_audit_log(operation_type);
CREATE INDEX idx_sys_audit_log_target_type ON sys_audit_log(target_type);
CREATE INDEX idx_sys_audit_log_operator_id ON sys_audit_log(operator_id);
CREATE INDEX idx_sys_audit_log_status ON sys_audit_log(status);
CREATE INDEX idx_sys_audit_log_created_at ON sys_audit_log(created_at);
CREATE INDEX idx_kb_document_job_status ON kb_document_job(status);
CREATE INDEX idx_kb_document_job_document_id ON kb_document_job(document_id);
CREATE INDEX idx_kb_recall_history_space_id ON kb_recall_history(space_id);
CREATE INDEX idx_kb_recall_history_created_at ON kb_recall_history(created_at);
CREATE INDEX idx_kb_evaluation_task_status ON kb_evaluation_task(status);
CREATE INDEX idx_kb_evaluation_task_created_at ON kb_evaluation_task(created_at);
CREATE INDEX idx_kb_confluence_config_kb_id ON kb_confluence_config(knowledge_base_id);
CREATE INDEX idx_kb_confluence_sync_record_kb_id ON kb_confluence_sync_record(knowledge_base_id);
CREATE INDEX idx_kb_confluence_sync_record_status ON kb_confluence_sync_record(status);
CREATE INDEX idx_kb_confluence_sync_record_created_at ON kb_confluence_sync_record(created_at);
CREATE INDEX idx_api_key_enabled ON open_platform_api_key(enabled);
CREATE INDEX idx_api_key_deleted ON open_platform_api_key(deleted);
CREATE INDEX idx_im_config_enabled ON open_im_channel_config(enabled);
CREATE INDEX idx_im_config_deleted ON open_im_channel_config(deleted);
CREATE INDEX idx_ext_capability_type ON open_external_capability(type);
CREATE INDEX idx_ext_capability_status ON open_external_capability(status);
CREATE INDEX idx_ext_capability_source_id ON open_external_capability(source_id);
CREATE INDEX idx_ext_capability_deleted ON open_external_capability(deleted);
CREATE INDEX idx_binding_agent_id ON agent_im_binding(agent_id);
CREATE INDEX idx_binding_platform_type ON agent_im_binding(platform_type);
CREATE INDEX idx_binding_enabled ON agent_im_binding(enabled);
CREATE INDEX idx_binding_deleted ON agent_im_binding(deleted);
CREATE UNIQUE INDEX idx_binding_agent_platform ON agent_im_binding(agent_id, platform_type);
CREATE INDEX idx_log_access_time ON open_platform_access_log(access_time);
CREATE INDEX idx_log_platform ON open_platform_access_log(platform);
CREATE INDEX idx_log_user_type ON open_platform_access_log(user_type);
CREATE INDEX idx_log_action ON open_platform_access_log(action);
CREATE INDEX idx_log_status ON open_platform_access_log(status);
CREATE INDEX idx_log_api_key_id ON open_platform_access_log(api_key_id);

CREATE UNIQUE INDEX idx_system_template_name ON ai_position(name, is_system);

-- ============================================================
-- Agent 记忆系统
-- ============================================================

CREATE TABLE IF NOT EXISTS agent_conversation_memory (
    id                BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    session_id        VARCHAR(100) NOT NULL,
    agent_id          BIGINT   NOT NULL,
    tenant_id         BIGINT   NOT NULL,
    user_id           BIGINT   NOT NULL,
    bookend_start     TEXT,
    bookend_end       TEXT,
    compressed_body   TEXT,
    turn_count        INT      DEFAULT 0,
    token_count       INT      DEFAULT 0,
    tool_call_count   INT      DEFAULT 0,
    summary           TEXT,
    keywords          TEXT,
    started_at        DATETIME NOT NULL,
    last_active_at    DATETIME,
    ended_at          DATETIME,
    status            VARCHAR(20) DEFAULT 'active',
    created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_session_id (session_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Agent 会话记忆表';

CREATE INDEX idx_conv_user_agent ON agent_conversation_memory(user_id, agent_id);
CREATE INDEX idx_conv_tenant_time ON agent_conversation_memory(tenant_id, last_active_at);
CREATE INDEX idx_conv_status_time ON agent_conversation_memory(status, last_active_at);

CREATE TABLE IF NOT EXISTS agent_long_term_memory (
    id                BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    tenant_id         BIGINT   NOT NULL,
    user_id           BIGINT   NOT NULL,
    agent_id          BIGINT,
    memory_type       VARCHAR(50) NOT NULL,
    content           LONGTEXT NOT NULL,
    summary           TEXT,
    embedding_id      VARCHAR(100),
    importance        INT      DEFAULT 5,
    confidence        DOUBLE   DEFAULT 0.80,
    ttl_seconds       INT,
    expires_at        DATETIME,
    last_accessed_at  DATETIME,
    access_count      INT      DEFAULT 0,
    source_session    VARCHAR(100),
    extracted_by      VARCHAR(50) DEFAULT 'auto',
    created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Agent 长期记忆表';

CREATE INDEX idx_ltm_user_type ON agent_long_term_memory(user_id, memory_type);
CREATE INDEX idx_ltm_importance ON agent_long_term_memory(importance);
CREATE INDEX idx_ltm_expires ON agent_long_term_memory(expires_at);
CREATE INDEX idx_ltm_agent ON agent_long_term_memory(agent_id);

-- ============================================================
-- skill_auto_discovery: Skill 自动发现日志表
-- ============================================================
CREATE TABLE IF NOT EXISTS skill_auto_discovery (
    id                BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    session_id        VARCHAR(100) NOT NULL,
    agent_id          BIGINT   NOT NULL,
    trigger_type      VARCHAR(50) NOT NULL,
    discovered_name   VARCHAR(200),
    discovered_desc   TEXT,
    tool_sequence     TEXT     NOT NULL,
    execution_path    TEXT,
    success_metric    DOUBLE,
    draft_generated   TINYINT  DEFAULT 0,
    draft_skill_id    BIGINT,
    approved          TINYINT  DEFAULT 0,
    created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Skill 自动发现日志表';
CREATE INDEX idx_discovery_agent ON skill_auto_discovery(agent_id);
CREATE INDEX idx_discovery_trigger ON skill_auto_discovery(trigger_type);

-- ============================================================
-- skill_eval: Skill 质量评测表
-- ============================================================
CREATE TABLE IF NOT EXISTS skill_eval (
    id                 BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    skill_id           BIGINT   NOT NULL,
    eval_type          VARCHAR(50) NOT NULL,
    accuracy_score     DOUBLE,
    completeness_score DOUBLE,
    relevance_score    DOUBLE,
    efficiency_score   DOUBLE,
    overall_score      DOUBLE,
    issues             TEXT,
    suggestions        TEXT,
    eval_context       TEXT,
    evaluated_by       BIGINT,
    created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Skill 质量评测表';
CREATE INDEX idx_eval_skill ON skill_eval(skill_id);
CREATE INDEX idx_eval_score ON skill_eval(overall_score);

-- ============================================================
-- sys_intent_scenario: 意图场景定义表
-- ============================================================
CREATE TABLE IF NOT EXISTS sys_intent_scenario (
    id              BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
    domain          VARCHAR(100) NOT NULL,
    scenario        VARCHAR(100) NOT NULL,
    display_name    VARCHAR(200) NOT NULL,
    description     TEXT,
    keywords_must   TEXT,
    keywords_should TEXT,
    keywords_exclude TEXT,
    keyword_threshold INT      DEFAULT 1,
    example_queries TEXT,
    match_strategy  VARCHAR(30) DEFAULT 'hybrid',
    min_confidence  DOUBLE     DEFAULT 0.5,
    provenance      VARCHAR(30) DEFAULT 'system',
    state           VARCHAR(30) DEFAULT 'published',
    created_at      DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_scenario (scenario)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='意图场景定义表';
CREATE INDEX idx_scenario_domain ON sys_intent_scenario(domain);
CREATE INDEX idx_scenario_state ON sys_intent_scenario(state);

-- ============================================================
-- sys_retrieval_routing: 检索路由规则表
-- ============================================================
CREATE TABLE IF NOT EXISTS sys_retrieval_routing (
    id                BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    domain            VARCHAR(100) NOT NULL,
    scenario          VARCHAR(100) NOT NULL,
    retrieval_level   VARCHAR(30) NOT NULL,
    priority          INT      DEFAULT 0,
    top_k             INT      DEFAULT 5,
    inject_position   VARCHAR(50) DEFAULT 'system_prompt',
    l1_hint           TEXT,
    negation_check    TINYINT  DEFAULT 0,
    negation_action   VARCHAR(30) DEFAULT 'downgrade',
    provenance        VARCHAR(30) DEFAULT 'system',
    state             VARCHAR(30) DEFAULT 'published',
    created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='检索路由规则表';
CREATE INDEX idx_routing_domain_scenario ON sys_retrieval_routing(domain, scenario);
CREATE INDEX idx_routing_state ON sys_retrieval_routing(state);

-- ============================================================
-- Skill 相关表
-- ============================================================

CREATE TABLE IF NOT EXISTS skill (
    id                  BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name                VARCHAR(200) NOT NULL,
    display_name        VARCHAR(200),
    description         TEXT,
    category            VARCHAR(100),
    icon                VARCHAR(100),
    prompt_hint         TEXT,
    execution_rules     TEXT,
    category_path       VARCHAR(500),
    tags                VARCHAR(500),
    provenance          VARCHAR(30)  DEFAULT 'manual',
    created_by_agent_id BIGINT,
    state               VARCHAR(30)  DEFAULT 'draft',
    approved_by         BIGINT,
    approved_at         DATETIME,
    pinned              TINYINT      DEFAULT 0,
    stale_at            DATETIME,
    archived_at         DATETIME,
    archive_reason      TEXT,
    version             INT          DEFAULT 1,
    changelog           TEXT,
    owner_id            BIGINT,
    snapshot_backup     TEXT,
    global_default      TINYINT      DEFAULT 0,
    install_count       INT          DEFAULT 0,
    storage_path        VARCHAR(500) DEFAULT NULL COMMENT '文件系统工作区路径，相对路径如 skills/{id}/',
    package_key         VARCHAR(500) DEFAULT NULL COMMENT '原始 .skill.zip 在对象存储中的 key',
    created_at          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Skill 表';

CREATE INDEX idx_skill_category ON skill(category);
CREATE INDEX idx_skill_state ON skill(state);
CREATE INDEX idx_skill_name ON skill(name);

CREATE TABLE IF NOT EXISTS skill_stats (
    id                BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    skill_id          BIGINT   NOT NULL,
    use_count         INT      DEFAULT 0,
    success_count     INT      DEFAULT 0,
    avg_duration_ms   INT,
    last_used_at      DATETIME,
    last_eval_score   DOUBLE,
    last_eval_id      BIGINT,
    last_eval_at      DATETIME,
    created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_skill_stats_id (skill_id),
    CONSTRAINT fk_skill_stats_skill FOREIGN KEY (skill_id) REFERENCES skill(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Skill 统计表';

CREATE TABLE IF NOT EXISTS skill_tool (
    id          BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    skill_id    BIGINT   NOT NULL,
    tool_id     BIGINT   NOT NULL,
    sort_order  INT      DEFAULT 0,
    is_required TINYINT  DEFAULT 0,
    usage_hint  TEXT,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_skill_tool (skill_id, tool_id),
    CONSTRAINT fk_skill_tool_skill FOREIGN KEY (skill_id) REFERENCES skill(id) ON DELETE CASCADE,
    CONSTRAINT fk_skill_tool_tool FOREIGN KEY (tool_id) REFERENCES mcp_my_tool(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Skill 工具关联表';

CREATE TABLE IF NOT EXISTS skill_binding (
    id            BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    skill_id      BIGINT   NOT NULL,
    provenance    VARCHAR(50) NOT NULL,
    user_id       BIGINT,
    config_json   TEXT,
    is_enabled    TINYINT  DEFAULT 1,
    created_by    BIGINT,
    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_skill_binding (skill_id, provenance, user_id),
    CONSTRAINT fk_skill_binding_skill FOREIGN KEY (skill_id) REFERENCES skill(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Skill 绑定表';

CREATE INDEX idx_skill_binding_provenance ON skill_binding(provenance);
CREATE INDEX idx_skill_binding_user ON skill_binding(user_id);
CREATE INDEX idx_skill_binding_skill ON skill_binding(skill_id);

CREATE TABLE IF NOT EXISTS skill_version (
    id            BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    skill_id      BIGINT   NOT NULL,
    version       INT      NOT NULL,
    snapshot_json TEXT     NOT NULL,
    changelog     TEXT,
    created_by    BIGINT,
    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_skill_version (skill_id, version),
    CONSTRAINT fk_skill_version_skill FOREIGN KEY (skill_id) REFERENCES skill(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Skill 版本表';

-- ============================================================
-- 审批流表
-- ============================================================

CREATE TABLE IF NOT EXISTS mcp_approval (
    id                  BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    agent_id            BIGINT,
    conversation_id     BIGINT,
    session_id          VARCHAR(100),
    tool_instance_id    BIGINT,
    tool_name           VARCHAR(200) NOT NULL,
    skill_id            BIGINT,
    input_json          TEXT     NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'pending',
    requested_by        BIGINT,
    approver_id         BIGINT,
    reason              TEXT,
    comment             TEXT,
    expires_at          DATETIME,
    approved_at         DATETIME,
    rejected_at         DATETIME,
    created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_approval_tool FOREIGN KEY (tool_instance_id) REFERENCES mcp_my_tool(id) ON DELETE SET NULL,
    CONSTRAINT fk_approval_skill FOREIGN KEY (skill_id) REFERENCES skill(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='MCP 审批表';

CREATE INDEX idx_approval_agent_id ON mcp_approval(agent_id);
CREATE INDEX idx_approval_conversation_id ON mcp_approval(conversation_id);
CREATE INDEX idx_approval_session_id ON mcp_approval(session_id);
CREATE INDEX idx_approval_status ON mcp_approval(status);
CREATE INDEX idx_approval_approver_id ON mcp_approval(approver_id);
CREATE INDEX idx_approval_requested_by ON mcp_approval(requested_by);
CREATE INDEX idx_approval_created_at ON mcp_approval(created_at);

-- ============================================================
-- 工具统计表
-- ============================================================

CREATE TABLE IF NOT EXISTS mcp_tool_stats (
    id                BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    tool_instance_id  BIGINT   NOT NULL,
    use_count         INT      DEFAULT 0,
    success_count     INT      DEFAULT 0,
    fail_count        INT      DEFAULT 0,
    avg_duration_ms   INT,
    last_used_at      DATETIME,
    last_agent_id     BIGINT,
    created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_tool_stats_instance (tool_instance_id),
    CONSTRAINT fk_tool_stats_tool FOREIGN KEY (tool_instance_id) REFERENCES mcp_my_tool(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='MCP 工具统计表';

CREATE INDEX idx_tool_stats_tool_instance ON mcp_tool_stats(tool_instance_id);

-- ============================================================
-- 专家团队表
-- ============================================================

CREATE TABLE IF NOT EXISTS ai_team (
    id                BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name              VARCHAR(200) NOT NULL,
    description       TEXT,
    type              VARCHAR(30)  DEFAULT 'template' COMMENT '分类: template=AI团队模板, team=AI团队',
    source_template_id BIGINT      DEFAULT NULL COMMENT '来源模板 ID（type=team 时指向 ai_team.id）',
    category          VARCHAR(100),
    icon              VARCHAR(100),
    team_config       TEXT         NOT NULL,
    execution_mode    VARCHAR(30)  NOT NULL DEFAULT 'serial',
    dispatch_enabled  TINYINT      NOT NULL DEFAULT 0,
    dispatch_category VARCHAR(200) DEFAULT NULL,
    is_enabled        TINYINT      DEFAULT 1,
    use_count         INT          DEFAULT 0,
    avg_score         DOUBLE,
    created_by        BIGINT,
    created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='专家团队表';

CREATE INDEX idx_expert_team_category ON ai_team(category);
CREATE INDEX idx_expert_team_enabled ON ai_team(is_enabled);

CREATE TABLE IF NOT EXISTS ai_team_exec_log (
    id              BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    team_id         BIGINT   NOT NULL,
    agent_id        BIGINT,
    session_id      VARCHAR(100),
    input_text      TEXT     NOT NULL,
    output_text     TEXT,
    status          VARCHAR(30) NOT NULL DEFAULT 'running',
    execution_mode  VARCHAR(30),
    step_count      INT      DEFAULT 0,
    duration_ms     INT      DEFAULT 0,
    error_message   TEXT,
    score           DOUBLE,
    started_at      DATETIME,
    completed_at    DATETIME,
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_exec_log_team FOREIGN KEY (team_id) REFERENCES ai_team(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='专家团队执行日志表';

CREATE INDEX idx_exec_log_team_id ON ai_team_exec_log(team_id);
CREATE INDEX idx_exec_log_agent_id ON ai_team_exec_log(agent_id);
CREATE INDEX idx_exec_log_session_id ON ai_team_exec_log(session_id);
CREATE INDEX idx_exec_log_status ON ai_team_exec_log(status);

-- ============================================================
-- Prompt 模板表
-- ============================================================

CREATE TABLE IF NOT EXISTS sys_prompt_template (
    id              BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
    code            VARCHAR(100) DEFAULT NULL,
    name            VARCHAR(200) NOT NULL,
    display_name    VARCHAR(200) NOT NULL DEFAULT '',
    description     TEXT,
    category        VARCHAR(100) NOT NULL DEFAULT 'general',
    variables       TEXT,
    tags            VARCHAR(500) DEFAULT '',
    version         INT          NOT NULL DEFAULT 1,
    status          VARCHAR(20)  NOT NULL DEFAULT 'draft',
    created_by      BIGINT       DEFAULT 0,
    created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_prompt_name (name)
);
CREATE UNIQUE INDEX idx_prompt_template_code ON sys_prompt_template(code);
CREATE INDEX idx_prompt_template_category ON sys_prompt_template(category);
CREATE INDEX idx_prompt_template_status ON sys_prompt_template(status);

CREATE TABLE IF NOT EXISTS sys_prompt_i18n (
    id              BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    template_id     BIGINT   NOT NULL,
    locale          VARCHAR(20) NOT NULL,
    content         TEXT     NOT NULL,
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_template_locale (template_id, locale),
    CONSTRAINT fk_i18n_template FOREIGN KEY (template_id) REFERENCES sys_prompt_template(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Prompt 国际化表';

CREATE TABLE IF NOT EXISTS sys_prompt_version (
    id              BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    template_id     BIGINT   NOT NULL,
    version         INT      NOT NULL,
    content         TEXT     NOT NULL,
    variables       TEXT,
    created_by      BIGINT   DEFAULT 0,
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_template_version (template_id, version),
    CONSTRAINT fk_version_template FOREIGN KEY (template_id) REFERENCES sys_prompt_template(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Prompt 版本表';

CREATE TABLE IF NOT EXISTS sys_prompt_override (
    id              BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    template_id     BIGINT   NOT NULL,
    agent_id        BIGINT   NOT NULL,
    content         TEXT,
    variables       TEXT,
    is_enabled      TINYINT  NOT NULL DEFAULT 1,
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_template_override (template_id, agent_id),
    CONSTRAINT fk_override_template FOREIGN KEY (template_id) REFERENCES sys_prompt_template(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Prompt 覆盖表';

CREATE TABLE IF NOT EXISTS sys_prompt_eval (
    id              BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    template_id     BIGINT   NOT NULL,
    version         INT      NOT NULL,
    input_text      TEXT,
    output_text     TEXT,
    score           DOUBLE,
    feedback        TEXT,
    created_by      BIGINT   DEFAULT 0,
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_eval_template FOREIGN KEY (template_id) REFERENCES sys_prompt_template(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Prompt 评估表';

CREATE INDEX idx_prompt_eval_template ON sys_prompt_eval(template_id, version);

CREATE TABLE IF NOT EXISTS sys_prompt_fragment (
    id              BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name            VARCHAR(200) NOT NULL,
    content         TEXT         NOT NULL,
    category        VARCHAR(100) NOT NULL DEFAULT 'general',
    tags            VARCHAR(500) DEFAULT '',
    created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_fragment_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Prompt 片段表';

CREATE INDEX idx_prompt_fragment_category ON sys_prompt_fragment(category);

-- ============================================================
-- sys_dispatch_rule: 智能路由规则表
-- ============================================================
CREATE TABLE IF NOT EXISTS sys_dispatch_rule (
    id          BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
    priority    INT          NOT NULL DEFAULT 0,
    domain      VARCHAR(100) DEFAULT NULL,
    scenario    VARCHAR(100) DEFAULT NULL,
    keywords    TEXT         DEFAULT NULL,
    target_type VARCHAR(50)  NOT NULL,
    target_id   BIGINT       NOT NULL,
    fallback    TINYINT      NOT NULL DEFAULT 0,
    status      VARCHAR(20)  NOT NULL DEFAULT 'active',
    description TEXT         DEFAULT NULL,
    created_by  BIGINT       DEFAULT NULL,
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='智能路由规则表';
CREATE INDEX idx_dispatch_rule_status ON sys_dispatch_rule(status);
CREATE INDEX idx_dispatch_rule_domain_scenario ON sys_dispatch_rule(domain, scenario);

-- ============================================================
-- agent_session_message: 会话消息持久化
-- ============================================================
CREATE TABLE IF NOT EXISTS agent_session_message (
    id              BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    session_id      VARCHAR(100) NOT NULL,
    role            VARCHAR(20)  NOT NULL,
    content         LONGTEXT DEFAULT NULL,
    sequence_number INT      NOT NULL DEFAULT 0,
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='会话消息持久化表';
CREATE INDEX idx_msg_session_id ON agent_session_message(session_id);
CREATE INDEX idx_msg_session_seq ON agent_session_message(session_id, sequence_number);

-- ============================================================
-- sys_workflow_template: 工作流模板
-- ============================================================
CREATE TABLE IF NOT EXISTS sys_workflow_template (
    id         BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name       VARCHAR(200) NOT NULL,
    description TEXT,
    category   VARCHAR(100) DEFAULT '效率提升',
    tags       VARCHAR(500),
    config     TEXT,
    prompt     TEXT         NOT NULL,
    icon       VARCHAR(100) DEFAULT 'robot',
    icon_bg    VARCHAR(50)  DEFAULT '#e6f7ff',
    icon_color VARCHAR(50)  DEFAULT '#1890ff',
    usage_count INT         DEFAULT 0,
    status     VARCHAR(30)  DEFAULT 'active',
    created_at DATETIME     DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='工作流模板表';

-- ============================================================
-- skill_install_log: Skill 安装操作日志
-- ============================================================
CREATE TABLE IF NOT EXISTS skill_install_log (
    id             BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY,
    skill_id       BIGINT   NOT NULL,
    provenance     VARCHAR(50) NOT NULL,
    user_id        BIGINT,
    action         VARCHAR(50) NOT NULL,
    status         VARCHAR(30) NOT NULL DEFAULT 'pending',
    detail         TEXT,
    review_comment TEXT,
    reviewer_id    BIGINT,
    reviewed_at    DATETIME,
    operated_by    BIGINT,
    created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_install_log_skill FOREIGN KEY (skill_id) REFERENCES skill(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Skill 安装日志表';
CREATE INDEX idx_skill_install_log_skill  ON skill_install_log(skill_id);
CREATE INDEX idx_skill_install_log_user   ON skill_install_log(user_id);
CREATE INDEX idx_skill_install_log_status ON skill_install_log(status);
CREATE INDEX idx_skill_install_log_action ON skill_install_log(action);

-- ============================================================
-- Agent 会话、计划、定时任务、交互记录
-- ============================================================
CREATE TABLE IF NOT EXISTS agent_session (
    id              BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID（雪花算法）',
    user_id         BIGINT   DEFAULT NULL COMMENT '用户 ID',
    agent_id        BIGINT   DEFAULT NULL COMMENT 'Agent ID',
    session_id      VARCHAR(100) DEFAULT NULL COMMENT '会话 ID',
    title           VARCHAR(500) DEFAULT NULL COMMENT '会话标题',
    message_count   INT      DEFAULT NULL COMMENT '消息数',
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Agent 会话表';

CREATE TABLE IF NOT EXISTS agent_session_state (
    id              BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID（雪花算法）',
    user_id         BIGINT   DEFAULT NULL COMMENT '用户 ID',
    session_id      VARCHAR(100) DEFAULT NULL COMMENT '会话 ID',
    state_key       VARCHAR(200) DEFAULT NULL COMMENT '状态键',
    state_value     TEXT     DEFAULT NULL COMMENT '状态值 JSON',
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Agent 会话状态表';

CREATE TABLE IF NOT EXISTS agent_plan (
    id              BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID（雪花算法）',
    agent_id        BIGINT   DEFAULT NULL COMMENT '所属 Agent ID',
    user_id         BIGINT   DEFAULT NULL COMMENT '创建用户 ID',
    tenant_id       BIGINT   DEFAULT NULL COMMENT '租户 ID',
    session_id      VARCHAR(100) DEFAULT NULL COMMENT '关联会话 ID',
    goal            TEXT     DEFAULT NULL COMMENT '计划目标',
    steps           TEXT     DEFAULT NULL COMMENT '步骤列表（JSON）',
    status          VARCHAR(30) DEFAULT NULL COMMENT '状态：pending/in_progress/completed/failed',
    completed_step  INT      DEFAULT NULL COMMENT '当前完成的步骤序号',
    result          TEXT     DEFAULT NULL COMMENT '执行结果输出',
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Agent 计划表';

CREATE TABLE IF NOT EXISTS agent_schedule (
    id              BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID（雪花算法）',
    agent_id        BIGINT       DEFAULT NULL COMMENT '所属 Agent ID',
    user_id         BIGINT       DEFAULT NULL COMMENT '创建用户 ID',
    tenant_id       BIGINT       DEFAULT NULL COMMENT '租户 ID',
    name            VARCHAR(200) DEFAULT NULL COMMENT '任务名称',
    description     TEXT         DEFAULT NULL COMMENT '任务描述',
    cron_expr       VARCHAR(100) DEFAULT NULL COMMENT 'Cron 表达式',
    task_type       VARCHAR(50)  DEFAULT NULL COMMENT '任务类型',
    task_params     TEXT         DEFAULT NULL COMMENT '任务参数（JSON）',
    status          VARCHAR(30)  DEFAULT NULL COMMENT '状态：active/paused/completed/failed',
    xxl_job_id      BIGINT       DEFAULT NULL COMMENT 'XXL-Job 任务 ID',
    total_run_count INT          DEFAULT 0 COMMENT '总运行次数',
    last_run_at     DATETIME     DEFAULT NULL COMMENT '上次运行时间',
    last_run_result TEXT         DEFAULT NULL COMMENT '上次运行结果',
    start_at        DATETIME     DEFAULT NULL COMMENT '生效开始时间',
    end_at          DATETIME     DEFAULT NULL COMMENT '生效结束时间',
    created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Agent 定时任务表';

CREATE TABLE IF NOT EXISTS ai_agent_interaction (
    id                BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID（雪花算法）',
    agent_id          BIGINT   DEFAULT NULL COMMENT '智能体 ID',
    user_id           BIGINT   DEFAULT NULL COMMENT '用户 ID',
    last_interact_time DATETIME DEFAULT NULL COMMENT '最后交互时间',
    created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI Agent 交互记录表';

CREATE TABLE IF NOT EXISTS agent_expert_team_exec_log (
    id              BIGINT   NOT NULL AUTO_INCREMENT PRIMARY KEY COMMENT '主键 ID（雪花算法）',
    team_id         BIGINT   DEFAULT NULL COMMENT '团队 ID',
    agent_id        BIGINT   DEFAULT NULL COMMENT 'Agent ID',
    session_id      VARCHAR(100) DEFAULT NULL COMMENT '会话 ID',
    input_text      TEXT     DEFAULT NULL COMMENT '输入文本',
    output_text     TEXT     DEFAULT NULL COMMENT '输出文本',
    status          VARCHAR(30) DEFAULT NULL COMMENT '状态：running/success/failed',
    execution_mode  VARCHAR(30) DEFAULT NULL COMMENT '执行模式',
    step_count      INT      DEFAULT 0 COMMENT '步骤数',
    duration_ms     INT      DEFAULT 0 COMMENT '耗时（毫秒）',
    error_message   TEXT     DEFAULT NULL COMMENT '错误信息',
    expert_bindings TEXT     DEFAULT NULL COMMENT '专家绑定快照（JSON）',
    score           DOUBLE   DEFAULT NULL COMMENT '评分',
    started_at      DATETIME DEFAULT NULL COMMENT '开始时间',
    completed_at    DATETIME DEFAULT NULL COMMENT '完成时间',
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='专家团队执行日志表';

CREATE INDEX idx_agent_session_user ON agent_session(user_id);
CREATE INDEX idx_agent_session_agent ON agent_session(agent_id);
CREATE INDEX idx_agent_session_session ON agent_session(session_id);
CREATE INDEX idx_agent_session_state_session ON agent_session_state(session_id);
CREATE INDEX idx_agent_plan_session ON agent_plan(session_id);
CREATE INDEX idx_agent_plan_agent ON agent_plan(agent_id);
CREATE INDEX idx_agent_schedule_agent ON agent_schedule(agent_id);
CREATE INDEX idx_agent_schedule_status ON agent_schedule(status);
CREATE INDEX idx_ai_agent_interaction_agent ON ai_agent_interaction(agent_id);
CREATE INDEX idx_ai_agent_interaction_user ON ai_agent_interaction(user_id);
CREATE INDEX idx_expert_team_exec_log_team ON agent_expert_team_exec_log(team_id);
CREATE INDEX idx_expert_team_exec_log_session ON agent_expert_team_exec_log(session_id);

CREATE INDEX idx_skill_git_repo_enabled ON skill_git_repo(enabled);
