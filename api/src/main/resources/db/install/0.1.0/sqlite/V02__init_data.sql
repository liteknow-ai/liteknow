-- ============================================================
-- LiteKnow 初始化数据 (SQLite 版) — 数据部分
-- 版本: 0.1.0 (初装脚本)
-- Flyway Migration: V1__init_data.sql
-- ============================================================

INSERT OR IGNORE INTO sys_role (role_name, role_code, description, status, created_at, updated_at)
VALUES ('超级管理员', 'admin', '系统最高权限，拥有所有功能访问权限', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('运营人员', 'operator', '日常运营操作权限', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('普通用户', 'user', '仅查看权限', 1, datetime('now','localtime'), datetime('now','localtime'));

INSERT OR IGNORE INTO sys_permission (id, permission_name, permission_code, parent_id, type, path, icon, sort_order, created_at)
VALUES (1, '系统管理', 'system:manage', 0, 'menu', '/system', 'Settings', 1, datetime('now','localtime')),
       (2, '用户管理', 'user:manage', 1, 'menu', '/system/users', 'Users', 10, datetime('now','localtime')),
       (3, '角色管理', 'role:manage', 1, 'menu', '/system/roles', 'UserCheck', 20, datetime('now','localtime')),
       (4, '权限管理', 'permission:manage', 1, 'menu', '/system/permissions', 'Lock', 30, datetime('now','localtime')),
       (5, '智能体管理', 'agent:manage', 0, 'menu', '/agents', 'Bot', 2, datetime('now','localtime')),
       (6, '插件管理', 'plugin:manage', 0, 'menu', '/plugins', 'Puzzle', 3, datetime('now','localtime')),
       (7, '知识库', 'knowledge', 0, 'menu', '/knowledge', 'BookOpen', 4, datetime('now','localtime')),
       (9, '联接器', 'connector:manage', 0, 'menu', '/connector', 'Link', 6, datetime('now','localtime')),
       (10, '审计日志', 'audit:log', 0, 'menu', '/audit', 'FileText', 7, datetime('now','localtime')),
       (11, '用户列表', 'user:list', 2, 'button', '', '', 100, datetime('now','localtime')),
       (12, '用户创建', 'user:create', 2, 'button', '', '', 101, datetime('now','localtime')),
       (13, '用户更新', 'user:update', 2, 'button', '', '', 102, datetime('now','localtime')),
       (14, '用户删除', 'user:delete', 2, 'button', '', '', 103, datetime('now','localtime')),
       (15, '角色列表', 'role:list', 3, 'button', '', '', 200, datetime('now','localtime')),
       (16, '角色创建', 'role:create', 3, 'button', '', '', 201, datetime('now','localtime')),
       (17, '角色编辑', 'role:edit', 3, 'button', '', '', 202, datetime('now','localtime')),
       (18, '角色删除', 'role:delete', 3, 'button', '', '', 203, datetime('now','localtime')),
       (19, '权限列表', 'permission:list', 4, 'button', '', '', 300, datetime('now','localtime')),
       (20, '权限创建', 'permission:create', 4, 'button', '', '', 301, datetime('now','localtime')),
       (21, '权限编辑', 'permission:edit', 4, 'button', '', '', 302, datetime('now','localtime')),
       (22, '权限删除', 'permission:delete', 4, 'button', '', '', 303, datetime('now','localtime')),
       (23, '仪表盘', 'dashboard', 0, 'menu', '/dashboard', 'Home', 0, datetime('now','localtime')),
       (24, '技能管理', 'skill', 0, 'api', '', 'Tool', 0, datetime('now','localtime')),
       (25, '问答对话', 'qa', 0, 'api', '', 'MessageSquare', 0, datetime('now','localtime')),
       (26, '系统配置', 'sys:config', 0, 'api', '', 'Settings', 0, datetime('now','localtime')),
       (31, '重置密码', 'user:resetPwd', 0, 'api', '', 'Key', 0, datetime('now','localtime')),
       (32, '微调训练', 'finetune', 0, 'api', '', 'Cpu', 0, datetime('now','localtime')),
       (33, '文档管理', 'document', 0, 'api', '', 'File', 0, datetime('now','localtime')),
       (34, '日志查看', 'log:view', 0, 'api', '', 'FileText', 0, datetime('now','localtime')),
       (35, '审批管理', 'approval:manage', 0, 'api', '', 'CheckSquare', 0, datetime('now','localtime')),
       (36, '管理后台', 'admin', 0, 'api', '', 'Shield', 0, datetime('now','localtime'));

INSERT OR IGNORE INTO sys_role_permission (role_id, permission_id)
VALUES (1, 1), (1, 2), (1, 3), (1, 4), (1, 5), (1, 6), (1, 7), (1, 9), (1, 10),
       (1, 11), (1, 12), (1, 13), (1, 14), (1, 15), (1, 16), (1, 17), (1, 18), (1, 19), (1, 20),
       (1, 21), (1, 22), (1, 23), (1, 24), (1, 25), (1, 26),
       (1, 31), (1, 32), (1, 33), (1, 34), (1, 35), (1, 36),
       (3, 5), (3, 6), (3, 7),
       (4, 11), (4, 15), (4, 19), (4, 5), (4, 6), (4, 7), (4, 9), (4, 10);

INSERT OR IGNORE INTO sys_user (username, password, nickname, email, phone, avatar, role_id, status, created_at, updated_at)
VALUES ('admin', '$2a$10$Mk60SNsYDqUtOffUITWhsebyeClfAN5Q5QzXt98YbikE7QY1J3tKe', '系统管理员', 'admin@example.com', '13800138000', '', 1, 1, datetime('now','localtime'), datetime('now','localtime')),
       ('user1', '$2a$10$Mk60SNsYDqUtOffUITWhsebyeClfAN5Q5QzXt98YbikE7QY1J3tKe', '张三', 'zhangsan@example.com', '13800138001', '', 1, 1, datetime('now','localtime'), datetime('now','localtime')),
       ('user2', '$2a$10$Mk60SNsYDqUtOffUITWhsebyeClfAN5Q5QzXt98YbikE7QY1J3tKe', '李四', 'lisi@example.com', '13800138002', '', 3, 1, datetime('now','localtime'), datetime('now','localtime')),
       ('user3', '$2a$10$Mk60SNsYDqUtOffUITWhsebyeClfAN5Q5QzXt98YbikE7QY1J3tKe', '王五', 'wangwu@example.com', '13800138003', '', 4, 0, datetime('now','localtime'), datetime('now','localtime'));

INSERT OR IGNORE INTO sys_user_role (user_id, role_id)
VALUES (1, 1), (2, 1), (3, 3), (4, 4);

INSERT OR IGNORE INTO open_platform_config (config_key, config_value, description, status, created_at, updated_at)
VALUES ('api_enabled', 'true', '是否启用开放平台 API', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('rate_limit_per_minute', '60', '每分钟请求限制', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('max_token_per_day', '100000', '每日 Token 限额', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('webhook_enabled', 'true', '是否启用 Webhook 回调', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('api_base_url', 'https://api.liteknow.com', 'API 基础地址', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('doc_url', 'https://docs.liteknow.com', 'API 文档地址', 1, datetime('now','localtime'), datetime('now','localtime'));

INSERT OR IGNORE INTO ai_employee (code, name, employee_no, role, description, status, creator_id,
                                   opening_greeting_enabled, opening_welcome, opening_questions,
                                   push_opening_guidance, attachment_enabled, attachment_allowed_types,
                                   attachment_max_size, created_at, updated_at)
VALUES ('DEFAULT', '小莱', 0, '智能工作助理',
        'LiteKnow 默认智能助理，负责处理用户日常问询和通用问题',
        'active', 0,
        1, '你好！我是小莱，你的智能工作伙伴。有什么可以帮助你的吗？',
        '你能帮我分析数据吗？||帮我查一下最近的文档资料||帮我写一份项目总结',
        1, 1, '.doc,.docx,.pdf,.txt,.xlsx,.xls,.csv,.png,.jpg,.jpeg', 20,
        datetime('now','localtime'), datetime('now','localtime'));

INSERT OR IGNORE INTO mcp_server (id, name, description, transport_type, server_url, source_type, source_id, is_system, status, category, visibility, created_at, updated_at)
VALUES (1, 'jhost', 'Java MCP 插件宿主，端口 8089，负责运行 Java 插件', 'streamable_http', 'http://localhost:8089', 'system', 'java-host', 1, 'running', 'system', 'internal', datetime('now','localtime'), datetime('now','localtime')),
       (2, 'pyhost', 'Python MCP 插件宿主，端口 8002，负责运行 Python 插件', 'streamable_http', 'http://localhost:8002', 'system', 'python-host', 1, 'running', 'system', 'internal', datetime('now','localtime'), datetime('now','localtime'));

INSERT OR IGNORE INTO sys_workflow_template (id, name, description, category, tags, prompt, icon, icon_bg, icon_color, usage_count, status)
VALUES (1, '每日新闻简报', '自动抓取并整理每日热门资讯', '信息获取', '新闻,资讯,日报', '请整理今日热门科技资讯', 'news', '#e6f7ff', '#1890ff', 0, 'active'),
       (2, '周报自动生成', '基于工作记录自动生成周报', '效率提升', '周报,汇报,总结', '请基于本周工作记录生成周报', 'check', '#f6ffed', '#52c41a', 0, 'active'),
       (3, '会议纪要整理', '自动整理会议录音并生成纪要', '效率提升', '会议,纪要,记录', '请整理会议录音内容', 'calendar', '#f9f0ff', '#722ed1', 0, 'active'),
       (4, '数据备份提醒', '定期检查备份状态并告警', '运维监控', '备份,监控,告警', '检查数据库备份状态', 'database', '#f9f0ff', '#722ed1', 0, 'active'),
       (5, '客户生日祝福', '客户生日自动发送祝福消息', '客户关系', '客户,生日,祝福', '今天是以下客户的生日', 'bell', '#fff1f0', '#f5222d', 0, 'active'),
       (6, '代码审查助手', '自动审查PR代码质量并给出建议', '开发工具', '代码,审查,PR,质量', '请审查以下代码变更', 'code', '#e6fffb', '#13c2c2', 0, 'active');

-- 模型服务商（模型管理的"快速添加"模式下使用）
INSERT OR IGNORE INTO model_provider (id, name, type, default_endpoint, default_models, sort_order, enabled, created_at, updated_at) VALUES
('openai', 'OpenAI', 'api', 'https://api.openai.com/v1', '["gpt-5","gpt-5-mini","gpt-5-nano","gpt-4.1","gpt-4.1-mini","gpt-4o","gpt-4o-mini"]', 1, 1, datetime('now','localtime'), datetime('now','localtime')),
('deepseek', 'DeepSeek', 'api', 'https://api.deepseek.com', '["deepseek-v4-flash","deepseek-v4-pro","deepseek-chat","deepseek-reasoner"]', 2, 1, datetime('now','localtime'), datetime('now','localtime')),
('qwen', '阿里通义千问', 'api', 'https://dashscope.aliyuncs.com/compatible-mode/v1', '["qwen3.7-max","qwen3-max-thinking","qwen3.7-plus","qwen3.6-flash","qwen2.5-72b-instruct","qwen2.5-32b-instruct","qwen2.5-14b-instruct","qwen2.5-7b-instruct"]', 3, 1, datetime('now','localtime'), datetime('now','localtime')),
('zhipu', '智谱GLM', 'api', 'https://open.bigmodel.cn/api/paas/v4', '["glm-5.2","glm-5.1","glm-5","glm-4-plus","glm-4-flash"]', 4, 1, datetime('now','localtime'), datetime('now','localtime')),
('moonshot', '月之暗面Kimi', 'api', 'https://api.moonshot.cn/v1', '["kimi-k2.6-thinking","kimi-k2.6-instant","moonshot-v1-128k","moonshot-v1-32k"]', 5, 1, datetime('now','localtime'), datetime('now','localtime')),
('baidu', '百度文心一言', 'api', 'https://aip.baidubce.com', '["ernie-5.1","ernie-5.0","ernie-x1.1","ernie-4.5-turbo-128k","ernie-speed-pro-128k","ernie-lite-pro-128k"]', 6, 1, datetime('now','localtime'), datetime('now','localtime')),
('siliconflow', '硅基流动', 'api', 'https://api.siliconflow.cn/v1', '["deepseek-ai/DeepSeek-V4","deepseek-ai/DeepSeek-V4-Flash","deepseek-ai/DeepSeek-R1","Qwen/Qwen3.7-Max","Qwen/Qwen3.6-Flash","Qwen/Qwen2.5-72B-Instruct","Qwen/Qwen2.5-32B-Instruct"]', 7, 1, datetime('now','localtime'), datetime('now','localtime')),
('ollama', 'Ollama', 'local', 'http://localhost:11434', '[]', 8, 1, datetime('now','localtime'), datetime('now','localtime'));

INSERT OR IGNORE INTO model_download_registry (model_id, name, engine, pull_name, disk_size_gb, ram_required_gb, vram_required_gb, supports_cpu, description, recommended_for, sort_order) VALUES
('qwen2.5-1.5b-ollama', 'Qwen2.5 1.5B', 'ollama', 'qwen2.5:1.5b', 1.1, 2, 2, 1, '阿里通义千问2.5 1.5B — 超轻量中文模型，极低配设备首选', '极低配设备,简单问答', 1),
('llama3.2-3b-ollama', 'Llama 3.2 3B', 'ollama', 'llama3.2:3b', 2.0, 4, 3, 1, 'Meta Llama 3.2 3B — 轻量高效，低配设备首选', '轻量对话,低配设备', 2),
('qwen2.5-7b-ollama', 'Qwen2.5 7B', 'ollama', 'qwen2.5:7b', 4.7, 8, 6, 1, '阿里通义千问2.5 7B — 中文能力强，通用场景首选', '通用对话,知识问答,内容生成', 3),
('deepseek-r1-7b-ollama', 'DeepSeek-R1 7B', 'ollama', 'deepseek-r1:7b', 4.5, 8, 6, 1, 'DeepSeek-R1 7B — 推理能力强，编程数学场景突出', '推理,数学,编程', 4),
('glm4-9b-ollama', 'GLM-4 9B', 'ollama', 'glm4:9b', 5.5, 8, 6, 1, '智谱 GLM-4 9B — 中文对话优化', '中文对话,内容生成', 5),
('qwen2.5-14b-ollama', 'Qwen2.5 14B', 'ollama', 'qwen2.5:14b', 9.0, 16, 10, 0, '通义千问2.5 14B — 推理更强，适合复杂任务', '复杂推理,代码生成', 6),
('deepseek-r1-14b-ollama', 'DeepSeek-R1 14B', 'ollama', 'deepseek-r1:14b', 9.0, 16, 10, 0, 'DeepSeek-R1 14B — 更强推理能力', '复杂推理,数学竞赛', 7),
('qwen2.5-32b-ollama', 'Qwen2.5 32B', 'ollama', 'qwen2.5:32b', 19.0, 32, 20, 0, '通义千问2.5 32B — 接近 GPT-4 级别的中文能力', '高精度推理,专业内容生成', 8),
('llama3.1-70b-ollama', 'Llama 3.1 70B', 'ollama', 'llama3.1:70b', 40.0, 64, 40, 0, 'Meta Llama 3.1 70B — 顶级开源模型', '最高质量生成,英文场景', 9);
INSERT OR IGNORE INTO model_download_registry (model_id, name, engine, pull_name, disk_size_gb, ram_required_gb, vram_required_gb, supports_cpu, requires_os, requires_arch, requires_gpu, description, recommended_for, sort_order) VALUES
('qwen2.5-7b-vllm', 'Qwen2.5 7B (vLLM)', 'vllm', 'Qwen/Qwen2.5-7B-Instruct', 15.0, 16, 14, 0, 'linux', 'x86_64', 1, 'Qwen2.5 7B 全精度 — vLLM 高性能推理', '高并发,低延迟场景', 10),
('qwen2.5-7b-vllm-awq', 'Qwen2.5 7B AWQ (vLLM)', 'vllm', 'Qwen/Qwen2.5-7B-Instruct-AWQ', 6.0, 8, 6, 0, 'linux', 'x86_64', 1, 'Qwen2.5 7B AWQ 量化 — vLLM 高效推理', '高吞吐场景', 11),
('qwen2.5-14b-vllm-awq', 'Qwen2.5 14B AWQ (vLLM)', 'vllm', 'Qwen/Qwen2.5-14B-Instruct-AWQ', 9.0, 16, 10, 0, 'linux', 'x86_64', 1, 'Qwen2.5 14B AWQ 量化 — 高性能推理', '企业级推理', 12);

INSERT OR IGNORE INTO ai_position (id, name, role, description, category, icon, tags, is_system, creator_id, usage_count, prompt_template_code) VALUES
(1, '通用企业助手', '企业智能助手', '通用企业全场景 - 基础标准版，适配综合业务咨询', 'enterprise', 'Building2', '通用,企业,基础', 1, NULL, 0, 'pos.1'),
(2, '企业知识顾问', '企业知识管理顾问', '精通企业内部知识库、文档体系和业务流程', 'knowledge', 'BookOpen', '知识管理,文档检索', 1, NULL, 0, 'pos.2'),
(3, '客户支持专家', '高级客户支持专员', '高效解决客户问题，提升客户满意度', 'support', 'HeadphonesIcon', '客服,问题解决', 1, NULL, 0, 'pos.3'),
(4, '商业分析师', '高级商业分析师', '从数据中发掘业务洞察，驱动决策优化', 'analyst', 'BarChart3', '数据分析,报告生成', 1, NULL, 0, 'pos.4'),
(5, 'IT运维专家', 'IT运维架构师', '技术保障和系统稳定运行', 'it', 'Server', '运维,故障排查', 1, NULL, 0, 'pos.5'),
(6, 'HR人力助手', '人力资源顾问', '为员工和管理层提供专业人事服务', 'hr', 'Users', '人事,政策解答,HR', 1, NULL, 0, 'pos.6'),
(7, '销售顾问', '资深销售顾问', '精通产品方案和销售方法论', 'sales', 'TrendingUp', '销售,方案推荐', 1, NULL, 0, 'pos.7'),
(8, '文档助手', '文档写作专家', '帮助用户快速生成各类文档', 'document', 'FileText', '写作,文档生成', 1, NULL, 0, 'pos.8'),
(9, '代码助手', '编程技术专家', '协助代码编写、调试和优化', 'code', 'Code', '编程,代码生成', 1, NULL, 0, 'pos.9'),
(10, '财务合规助手', '企业财务合规助手', '财务合规类 - 高严谨级，零误差、强合规', 'finance', 'Receipt', '财务,合规,审计,报销', 1, NULL, 0, 'pos.10'),
(11, '项目管理助手', '企业项目管理助手', '项目/工程管理类 - 流程闭环、节点清晰', 'project', 'Kanban', '项目,工程,管理,节点', 1, NULL, 0, 'pos.11'),
(12, '合规审计助手', '企业合规审计助手', '企业合规审计类 - 最高安全级，审慎判定', 'audit', 'Shield', '审计,合规,风控,检查', 1, NULL, 0, 'pos.12'),
(13, '市场营销专家', '市场营销专家', '营销策划、品牌推广、市场分析、内容创作与活动运营', 'marketing', 'TrendingUp', '营销,品牌,推广,市场分析', 1, NULL, 0, 'pos.13'),
(14, '法务顾问', '企业法务顾问', '合同审查、法律咨询、合规风控、知识产权管理', 'legal', 'Shield', '法务,合同,合规,知识产权', 1, NULL, 0, 'pos.14'),
(15, '行政办公助手', '企业行政专员', '办公事务、会议管理、资产管理、行政流程优化', 'admin', 'Users', '行政,办公,会议管理,资产管理', 1, NULL, 0, 'pos.15'),
(16, '采购管理助手', '采购管理专员', '供应商管理、采购流程、招标管理、成本控制', 'procurement', 'FileText', '采购,供应商,招标,成本控制', 1, NULL, 0, 'pos.16'),
(17, '供应链管理助手', '供应链管理专家', '供应链协同、物流管理、库存优化、需求预测', 'logistics', 'Server', '供应链,物流,库存,仓储', 1, NULL, 0, 'pos.17'),
(18, '产品管理助手', '产品经理', '产品规划、需求分析、用户研究、产品迭代管理', 'product', 'BarChart3', '产品管理,需求分析,用户研究', 1, NULL, 0, 'pos.18'),
(19, '培训学习助手', '企业培训专员', '员工培训、课程管理、学习发展、培训效果评估', 'learning', 'BookOpen', '培训,学习,课程,人才发展', 1, NULL, 0, 'pos.19'),
(20, '数据安全顾问', '数据安全与隐私合规专家', '数据安全、隐私保护、安全合规、数据分类分级', 'security', 'Shield', '数据安全,隐私保护,安全合规', 1, NULL, 0, 'pos.20');

-- 专家团队模板（type=template 表示团队模板）
INSERT OR IGNORE INTO ai_team (id, name, description, type, category, icon, team_config, execution_mode, dispatch_enabled, use_count, created_by, created_at, updated_at)
VALUES (1, '内容创作团队', '协同完成高质量内容创作，从选题策划到成稿润色全流程覆盖', 'template', 'content', 'PenTool',
        '[{"role":"文档写作专家","order":1,"templateId":8,"agentId":null,"dependsOn":[]},{"role":"市场营销专家","order":2,"templateId":13,"agentId":null,"dependsOn":[]},{"role":"商业分析师","order":3,"templateId":4,"agentId":null,"dependsOn":[1]}]',
        'serial', 1, 0, NULL, datetime('now','localtime'), datetime('now','localtime')),
       (2, '客户支持团队', '7x24小时客户服务，快速响应并解决客户问题', 'template', 'support', 'HeadphonesIcon',
        '[{"role":"客户支持专家","order":1,"templateId":3,"agentId":null,"dependsOn":[]},{"role":"企业知识顾问","order":2,"templateId":2,"agentId":null,"dependsOn":[]},{"role":"通用企业助手","order":3,"templateId":1,"agentId":null,"dependsOn":[]}]',
        'serial', 1, 0, NULL, datetime('now','localtime'), datetime('now','localtime')),
       (3, '数据分析团队', '从数据采集到洞察报告，一站式数据分析服务', 'template', 'analysis', 'BarChart3',
        '[{"role":"商业分析师","order":1,"templateId":4,"agentId":null,"dependsOn":[]},{"role":"通用企业助手","order":2,"templateId":1,"agentId":null,"dependsOn":[1]},{"role":"数据安全顾问","order":3,"templateId":20,"agentId":null,"dependsOn":[]}]',
        'serial', 1, 0, NULL, datetime('now','localtime'), datetime('now','localtime')),
       (4, '代码开发团队', '高效协作完成软件开发和代码审查', 'template', 'development', 'Code',
        '[{"role":"编程技术专家","order":1,"templateId":9,"agentId":null,"dependsOn":[]},{"role":"项目管理助手","order":2,"templateId":11,"agentId":null,"dependsOn":[]},{"role":"文档助手","order":3,"templateId":8,"agentId":null,"dependsOn":[]}]',
        'parallel', 1, 0, NULL, datetime('now','localtime'), datetime('now','localtime')),
       (5, '市场营销团队', '全链路营销策划与执行，提升品牌影响力', 'template', 'marketing', 'TrendingUp',
        '[{"role":"市场营销专家","order":1,"templateId":13,"agentId":null,"dependsOn":[]},{"role":"商业分析师","order":2,"templateId":4,"agentId":null,"dependsOn":[1]},{"role":"文档助手","order":3,"templateId":8,"agentId":null,"dependsOn":[]}]',
        'serial', 1, 0, NULL, datetime('now','localtime'), datetime('now','localtime')),
       (6, '项目管理团队', '端到端项目管控，确保按时高质量交付', 'template', 'project', 'Kanban',
        '[{"role":"项目管理助手","order":1,"templateId":11,"agentId":null,"dependsOn":[]},{"role":"通用企业助手","order":2,"templateId":1,"agentId":null,"dependsOn":[]},{"role":"商业分析师","order":3,"templateId":4,"agentId":null,"dependsOn":[1]}]',
        'serial', 1, 0, NULL, datetime('now','localtime'), datetime('now','localtime')),
       (7, '人力资源服务团队', '员工全生命周期人事服务与支持', 'template', 'hr', 'Users',
        '[{"role":"人力资源顾问","order":1,"templateId":6,"agentId":null,"dependsOn":[]},{"role":"法务顾问","order":2,"templateId":14,"agentId":null,"dependsOn":[]},{"role":"行政办公助手","order":3,"templateId":15,"agentId":null,"dependsOn":[]}]',
        'serial', 1, 0, NULL, datetime('now','localtime'), datetime('now','localtime')),
       (8, '财务审计团队', '严谨高效的财务合规审查与风险管控', 'template', 'finance', 'Receipt',
        '[{"role":"财务合规助手","order":1,"templateId":10,"agentId":null,"dependsOn":[]},{"role":"合规审计助手","order":2,"templateId":12,"agentId":null,"dependsOn":[]},{"role":"数据安全顾问","order":3,"templateId":20,"agentId":null,"dependsOn":[]}]',
        'serial', 1, 0, NULL, datetime('now','localtime'), datetime('now','localtime'));

INSERT OR IGNORE INTO open_im_channel_config (platform_type, status, enabled, security_level, require_audit, max_response_length, allowed_content_types) VALUES
('feishu', 'disconnected', 0, 'medium', 0, 2000, 'text,image,file'),
('dingtalk', 'disconnected', 0, 'medium', 0, 2000, 'text,image,file'),
('wecom', 'disconnected', 0, 'medium', 1, 1500, 'text,image'),
('wechat', 'disconnected', 0, 'high', 1, 800, 'text');
