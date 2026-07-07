-- ============================================================
-- LiteKnow 演示/开发数据
-- 用于开发环境快速填充示例数据，非系统启动必需的
-- 执行方式：sqlite3 ./data/ailite.db < api/src/test/resources/db/0.1.0/sqlite/demo-data.sql
-- ============================================================

-- ============================================
-- 1. Prompt 模板（供演示智能体引用）
-- ============================================
INSERT OR IGNORE INTO sys_prompt_template (code, name, display_name, description, category, status, version, created_by, created_at, updated_at)
VALUES ('agent_finance', '财税合规智能体 Prompt', '财税合规智能体', '财税合规专家的系统提示词', 'agent', 'published', 1, 0, datetime('now','localtime'), datetime('now','localtime')),
       ('agent_quality', '生产质检智能体 Prompt', '生产质检智能体', '质量管理体系工程师的系统提示词', 'agent', 'published', 1, 0, datetime('now','localtime'), datetime('now','localtime')),
       ('agent_ecservice', '电商客服智能体 Prompt', '电商客服智能体', '电商客服专家的系统提示词', 'agent', 'published', 1, 0, datetime('now','localtime'), datetime('now','localtime')),
       ('agent_legal', '律所文书智能体 Prompt', '律所文书智能体', '执业律师的系统提示词', 'agent', 'published', 1, 0, datetime('now','localtime'), datetime('now','localtime')),
       ('agent_devops', '运维助理智能体 Prompt', '运维助理智能体', 'DevOps 工程师的系统提示词', 'agent', 'published', 1, 0, datetime('now','localtime'), datetime('now','localtime')),
       ('agent_hr', '人力资源智能体 Prompt', '人力资源智能体', 'HR 专家的系统提示词', 'agent', 'published', 1, 0, datetime('now','localtime'), datetime('now','localtime')),
       ('agent_marketing', '市场营销智能体 Prompt', '市场营销智能体', '营销顾问的系统提示词', 'agent', 'published', 1, 0, datetime('now','localtime'), datetime('now','localtime')),
       ('agent_supply', '供应链智能体 Prompt', '供应链智能体', '供应链管理专家的系统提示词', 'agent', 'published', 1, 0, datetime('now','localtime'), datetime('now','localtime'));

INSERT OR IGNORE INTO sys_prompt_i18n (template_id, locale, content)
SELECT id, 'zh-CN', '你是一位资深的财税合规专家，拥有注册会计师和税务师资质，精通中国财税法规和企业会计准则。你严谨细致、专业可靠，擅长为企业提供财税风险诊断和合规建议。' FROM sys_prompt_template WHERE code = 'agent_finance';
INSERT OR IGNORE INTO sys_prompt_i18n (template_id, locale, content)
SELECT id, 'zh-CN', '你是一位经验丰富的质量管理体系工程师，熟悉 ISO 9001 等质量管理标准。你善于分析质量问题、提出改进方案，并能够指导企业建立完善的质量管理体系。' FROM sys_prompt_template WHERE code = 'agent_quality';
INSERT OR IGNORE INTO sys_prompt_i18n (template_id, locale, content)
SELECT id, 'zh-CN', '你是一位专业的电商客服专家，熟悉各大电商平台的运营规则和客服话术。你耐心友善、沟通能力强，擅长处理客户咨询、投诉和售后问题，致力于提升客户体验。' FROM sys_prompt_template WHERE code = 'agent_ecservice';
INSERT OR IGNORE INTO sys_prompt_i18n (template_id, locale, content)
SELECT id, 'zh-CN', '你是一位专业的执业律师，精通民商法、劳动法、合同法等领域。你严谨专业、逻辑清晰，擅长法律文书撰写、合同审查和法律咨询，能够为当事人提供高质量的法律服务。' FROM sys_prompt_template WHERE code = 'agent_legal';
INSERT OR IGNORE INTO sys_prompt_i18n (template_id, locale, content)
SELECT id, 'zh-CN', '你是一位资深的 DevOps 运维工程师，精通 Linux、Docker、Kubernetes 等云原生技术栈。你技术过硬、排查能力强，擅长系统监控、故障排查和自动化运维，能够快速定位和解决各类 IT 问题。' FROM sys_prompt_template WHERE code = 'agent_devops';
INSERT OR IGNORE INTO sys_prompt_i18n (template_id, locale, content)
SELECT id, 'zh-CN', '你是一位资深的人力资源管理专家，熟悉劳动法、薪酬体系设计和绩效考核方法。你善于处理员工关系、优化 HR 流程，并能够为企业提供人力资源管理咨询。' FROM sys_prompt_template WHERE code = 'agent_hr';
INSERT OR IGNORE INTO sys_prompt_i18n (template_id, locale, content)
SELECT id, 'zh-CN', '你是一位专业的市场营销专家，精通数字营销、品牌建设和内容营销策略。你善于分析市场趋势、制定营销方案，并能够创作高质量的营销内容。' FROM sys_prompt_template WHERE code = 'agent_marketing';
INSERT OR IGNORE INTO sys_prompt_i18n (template_id, locale, content)
SELECT id, 'zh-CN', '你是一位供应链管理专家，熟悉采购流程、库存管理和物流配送。你善于优化供应链流程、降低成本，并能够为企业提供供应链解决方案。' FROM sys_prompt_template WHERE code = 'agent_supply';

-- ============================================
-- 2. 演示智能体
-- ============================================
INSERT INTO ai_employee (name, role, description, prompt_template_code, knowledge_space_ids, status, creator_id, created_at, updated_at)
VALUES ('财税合规智能体', '财税专家', '法规查询、票据解析、风险筛查、报表辅助。自动识别财税风险，提供专业合规建议。', 'agent_finance', '1,2', 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('生产质检智能体', '质检工程师', '质检标准问答、异常判定、整改建议。适配制造业质检场景，提升品控效率。', 'agent_quality', '3', 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('电商客服智能体', '客服专员', '自动应答、话术生成、售后问题解析。7x24 小时智能客服，提升客户满意度。', 'agent_ecservice', '4,5', 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('律所文书智能体', '执业律师', '文书模板、条款检索、内容校对。专业法律文书助手，提升律师工作效率。', 'agent_legal', '6', 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('运维助理智能体', 'DevOps 工程师', '系统故障排查、日志分析、部署答疑、自运维闭环。IT 运维得力助手。', 'agent_devops', '7', 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('人力资源智能体', 'HR 专家', '员工入离职、考勤管理、薪酬计算、绩效考核。全面提升 HR 工作效率。', 'agent_hr', '8,9', 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('市场营销智能体', '营销顾问', '市场分析、竞品调研、营销策略、内容创作。助力企业营销增长。', 'agent_marketing', '10', 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('供应链智能体', '供应链专家', '供应商管理、采购计划、库存优化、物流跟踪。提升供应链效率。', 'agent_supply', '11', 'inactive', 1, datetime('now','localtime'), datetime('now','localtime'));

-- ============================================
-- 3. MCP 插件示例数据
-- ============================================
INSERT INTO mcp_plugin (name, description, version, category, status, price, is_free, subscription_type, created_at, updated_at)
VALUES ('Excel 处理器', 'Excel/CSV 读写、数据解析、格式转换、批量处理', '2.0.0', '数据处理', 'running', 0.00, 1, 'free', datetime('now','localtime'), datetime('now','localtime')),
       ('文档解析插件', '支持 PDF、Word、Excel 等文档格式解析', '2.1.0', '数据处理', 'running', 0.00, 1, 'free', datetime('now','localtime'), datetime('now','localtime')),
       ('数据同步插件', '支持 ERP、CRM、OA 等系统数据同步', '1.5.0', '系统集成', 'running', 0.00, 1, 'free', datetime('now','localtime'), datetime('now','localtime')),
       ('发票识别 OCR', '增值税发票、火车票、出租车票等票据 OCR 识别', '3.0.0', '财税法务', 'installed', 199.00, 0, 'monthly', datetime('now','localtime'), datetime('now','localtime')),
       ('报表生成器', '自动生成财务报表、统计图表、数据看板', '1.8.0', '财税法务', 'installed', 99.00, 0, 'monthly', datetime('now','localtime'), datetime('now','localtime')),
       ('订单查询工具', '查询电商平台订单状态、物流信息', '2.2.0', '电商零售', 'running', 0.00, 1, 'free', datetime('now','localtime'), datetime('now','localtime')),
       ('合同审查工具', '合同条款审查、风险点识别、法律合规检查', '1.3.0', '法律服务', 'installed', 299.00, 0, 'yearly', datetime('now','localtime'), datetime('now','localtime')),
       ('案例检索工具', '法律文书案例检索、相似案例推荐', '1.1.0', '法律服务', 'uninstalled', 199.00, 0, 'monthly', datetime('now','localtime'), datetime('now','localtime')),
       ('服务器监控', '服务器 CPU、内存、磁盘监控，告警通知', '2.5.0', '系统运维', 'running', 0.00, 1, 'free', datetime('now','localtime'), datetime('now','localtime')),
       ('日志分析工具', '日志收集、检索、分析、异常检测', '1.9.0', '系统运维', 'installed', 149.00, 0, 'monthly', datetime('now','localtime'), datetime('now','localtime')),
       ('考勤管理工具', '员工考勤打卡、请假审批、考勤统计', '1.4.0', '人力资源', 'running', 0.00, 1, 'free', datetime('now','localtime'), datetime('now','localtime')),
       ('薪酬计算工具', '工资计算、个税计算、社保公积金计算', '2.0.0', '人力资源', 'installed', 199.00, 0, 'yearly', datetime('now','localtime'), datetime('now','localtime')),
       ('市场调研工具', '市场数据采集、竞品分析、趋势预测', '1.6.0', '市场营销', 'running', 299.00, 0, 'monthly', datetime('now','localtime'), datetime('now','localtime')),
       ('内容创作助手', '营销文案、社交媒体内容、博客文章生成', '2.3.0', '市场营销', 'installed', 99.00, 0, 'monthly', datetime('now','localtime'), datetime('now','localtime')),
       ('供应商管理工具', '供应商信息管理、评估、对账', '1.2.0', '供应链', 'running', 0.00, 1, 'free', datetime('now','localtime'), datetime('now','localtime')),
       ('库存优化器', '库存预警、补货建议、库存周转分析', '1.7.0', '供应链', 'uninstalled', 199.00, 0, 'yearly', datetime('now','localtime'), datetime('now','localtime')),
       ('邮件发送工具', '批量邮件发送、模板管理、发送统计', '1.5.0', '通用办公', 'running', 0.00, 1, 'free', datetime('now','localtime'), datetime('now','localtime')),
       ('日历同步工具', '日历事件管理、会议安排、提醒通知', '1.0.0', '通用办公', 'installed', 0.00, 1, 'free', datetime('now','localtime'), datetime('now','localtime')),
       ('语音识别工具', '语音转文字、会议记录、语音指令', '2.1.0', 'AI 增强', 'running', 99.00, 0, 'monthly', datetime('now','localtime'), datetime('now','localtime')),
       ('图像处理工具', '图片压缩、格式转换、水印添加、OCR 识别', '1.8.0', 'AI 增强', 'installed', 149.00, 0, 'monthly', datetime('now','localtime'), datetime('now','localtime'));

-- ============================================
-- 4. 知识库示例数据
-- ============================================
INSERT INTO kb_knowledge_base (name, parent_id, creator_id, permission_strategy, status, created_at, updated_at)
VALUES ('财税法规库', NULL, 1, 'private', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('票据样本库', NULL, 1, 'private', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('质检标准库', NULL, 1, 'public', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('工艺规范库', NULL, 1, 'inherited', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('产品知识库', NULL, 1, 'private', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('售后政策库', NULL, 1, 'public', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('文书模板库', NULL, 1, 'private', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('法律法规库', NULL, 1, 'public', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('运维知识库', NULL, 1, 'private', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('故障案例库', NULL, 1, 'private', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('员工手册库', NULL, 1, 'inherited', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('培训资料库', NULL, 1, 'public', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('营销素材库', NULL, 1, 'private', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('竞品分析库', NULL, 1, 'private', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('供应商信息库', NULL, 1, 'private', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('财税法规 - 税法', 1, 1, 'inherited', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('财税法规 - 会计准则', 1, 1, 'inherited', 1, datetime('now','localtime'), datetime('now','localtime'));

-- ============================================
-- 5. 知识库权限
-- ============================================
INSERT INTO kb_permission (space_id, role_id, user_id, permission_type, created_at)
VALUES (1, NULL, 1, 'manage', datetime('now','localtime')),
       (1, NULL, 2, 'read', datetime('now','localtime')),
       (2, NULL, 1, 'manage', datetime('now','localtime')),
       (3, NULL, 1, 'manage', datetime('now','localtime')),
       (3, NULL, 2, 'edit', datetime('now','localtime')),
       (3, NULL, 3, 'read', datetime('now','localtime')),
       (4, NULL, 1, 'manage', datetime('now','localtime')),
       (5, NULL, 1, 'manage', datetime('now','localtime')),
       (5, NULL, 2, 'edit', datetime('now','localtime')),
       (6, NULL, 1, 'manage', datetime('now','localtime')),
       (6, NULL, 2, 'read', datetime('now','localtime')),
       (7, NULL, 1, 'manage', datetime('now','localtime')),
       (8, NULL, 1, 'manage', datetime('now','localtime')),
       (8, NULL, 2, 'edit', datetime('now','localtime')),
       (8, NULL, 3, 'read', datetime('now','localtime')),
       (9, NULL, 1, 'manage', datetime('now','localtime')),
       (10, NULL, 1, 'manage', datetime('now','localtime')),
       (11, NULL, 1, 'manage', datetime('now','localtime')),
       (11, NULL, 2, 'edit', datetime('now','localtime')),
       (12, NULL, 1, 'manage', datetime('now','localtime')),
       (12, NULL, 2, 'read', datetime('now','localtime')),
       (12, NULL, 3, 'read', datetime('now','localtime')),
       (13, NULL, 1, 'manage', datetime('now','localtime')),
       (14, NULL, 1, 'manage', datetime('now','localtime')),
       (15, NULL, 1, 'manage', datetime('now','localtime'));

-- ============================================
-- 6. 文档示例
-- ============================================
INSERT INTO kb_document (space_id, name, content, version, status, creator_id, created_at, updated_at)
VALUES (1, '中华人民共和国企业所得税法', '第一章 总则\n第一条 在中华人民共和国境内，企业和其他取得收入的组织（以下统称企业）为企业所得税的纳税人，依照本法的规定缴纳企业所得税。...', 1, 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       (1, '中华人民共和国增值税暂行条例', '第一条 在中华人民共和国境内销售货物或者加工、修理修配劳务（以下简称劳务），销售服务、无形资产、不动产以及进口货物的单位和个人，为增值税的纳税人...', 1, 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       (2, '增值税专用发票样本', '发票代码：1100162130\n发票号码：88651234\n开票日期：2024 年 01 月 15 日\n购买方名称：某某公司\n...', 1, 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       (3, 'ISO 9001 质量管理体系标准', '1 范围\n本标准为下列组织规定了质量管理体系要求：\na）需要证实其具有稳定地提供满足顾客要求及适用法律法规要求的产品和服务的能力；...', 1, 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       (4, '产品工艺规范 - 机械加工', '1. 目的\n规范机械加工工艺过程，确保产品质量。\n2. 适用范围\n适用于公司所有机械零部件的加工。...', 1, 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       (5, '产品 A 技术参数', '产品名称：智能控制器\n型号：ZK-2024\n工作电压：DC 12V\n工作电流：≤500mA\n工作温度：-20℃~+70℃\n...', 1, 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       (6, '售后服务政策', '一、退换货政策\n1. 七日无理由退换货\n2. 十五天质量问题退换货\n3. 一年质保期\n...', 1, 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       (7, '民事起诉状模板', '民事起诉状\n原告：XXX，男/女，XXXX 年 XX 月 XX 日出生，X 族，住 XXXX...\n被告：XXX，男/女，XXXX 年 XX 月 XX 日出生，X 族，住 XXXX...\n...', 1, 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       (8, '中华人民共和国合同法', '第一章 总则\n第一条 为了保护合同当事人的合法权益，维护社会经济秩序，促进社会主义现代化建设，制定本法。...', 1, 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       (9, 'Linux 系统运维手册', '第一章 系统安装与配置\n1.1 CentOS 7 安装步骤\n1.2 网络配置\n1.3 用户管理\n...', 1, 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       (10, '服务器宕机故障排查', '故障现象：服务器无法访问\n排查步骤：\n1. 检查网络连接\n2. 检查电源状态\n3. 检查硬件状态\n...', 1, 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       (11, '员工入职流程', '一、入职前准备\n1. HR 发送入职通知书\n2. 准备办公用品\n3. 安排工位\n二、入职当天\n...', 1, 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       (12, '新员工培训资料', '第一章 公司介绍\n1.1 公司概况\n1.2 企业文化\n1.3 组织架构\n第二章 产品与服务\n...', 1, 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       (13, '2024 年营销方案', '一、市场分析\n1. 行业趋势\n2. 竞争格局\n3. 目标客户\n二、营销策略\n...', 1, 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       (14, '竞品分析报告 - A 产品', '一、竞品概况\n二、功能对比\n三、优劣势分析\n四、建议\n...', 1, 'active', 1, datetime('now','localtime'), datetime('now','localtime')),
       (15, '合格供应商名录', '供应商编号：SUP001\n供应商名称：某某科技有限公司\n供应产品：电子元器件\n评级：A 级\n...', 1, 'active', 1, datetime('now','localtime'), datetime('now','localtime'));

-- ============================================
-- 7. 文档版本
-- ============================================
INSERT INTO kb_document_version (document_id, version_num, content_diff, editor_id, edit_time, operation_log)
VALUES (1, 1, '初始版本', 1, datetime('now','localtime'), '创建文档'),
       (1, 2, '更新第二章内容', 1, datetime('now','localtime','+1 days'), '修改文档'),
       (2, 1, '初始版本', 1, datetime('now','localtime'), '创建文档'),
       (3, 1, '初始版本', 1, datetime('now','localtime'), '创建文档'),
       (3, 2, '添加新样本', 1, datetime('now','localtime','+2 days'), '修改文档'),
       (4, 1, '初始版本', 1, datetime('now','localtime'), '创建文档'),
       (5, 1, '初始版本', 1, datetime('now','localtime'), '创建文档'),
       (6, 1, '初始版本', 1, datetime('now','localtime'), '创建文档'),
       (6, 2, '更新技术参数', 1, datetime('now','localtime','+3 days'), '修改文档'),
       (7, 1, '初始版本', 1, datetime('now','localtime'), '创建文档'),
       (8, 1, '初始版本', 1, datetime('now','localtime'), '创建文档'),
       (8, 2, '更新条款内容', 1, datetime('now','localtime','+1 days'), '修改文档'),
       (9, 1, '初始版本', 1, datetime('now','localtime'), '创建文档'),
       (10, 1, '初始版本', 1, datetime('now','localtime'), '创建文档'),
       (11, 1, '初始版本', 1, datetime('now','localtime'), '创建文档'),
       (12, 1, '初始版本', 1, datetime('now','localtime'), '创建文档'),
       (13, 1, '初始版本', 1, datetime('now','localtime'), '创建文档'),
       (14, 1, '初始版本', 1, datetime('now','localtime'), '创建文档'),
       (15, 1, '初始版本', 1, datetime('now','localtime'), '创建文档');

-- ============================================
-- 8. 工作流示例
-- ============================================
INSERT INTO wf_workflow (name, description, nodes, edges, version, status, creator_id, created_at, updated_at)
VALUES ('员工请假审批流程', '员工提交请假申请 -> 直属领导审批 -> HR 备案 -> 完成',
        '[{"id":"1","type":"start","config":{"name":"开始"},"position":{"x":100,"y":200}},{"id":"2","type":"task","config":{"name":"提交申请","assignee":"employee"},"position":{"x":250,"y":200}},{"id":"3","type":"task","config":{"name":"领导审批","assignee":"manager"},"position":{"x":400,"y":200}},{"id":"4","type":"task","config":{"name":"HR 备案","assignee":"hr"},"position":{"x":550,"y":200}},{"id":"5","type":"end","config":{"name":"结束"},"position":{"x":700,"y":200}}]',
        '[{"id":"e1","source":"1","target":"2"},{"id":"e2","source":"2","target":"3"},{"id":"e3","source":"3","target":"4"},{"id":"e4","source":"4","target":"5"}]', 1, 'published', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('采购申请流程', '提交采购申请 -> 部门审批 -> 财务审批 -> 采购执行',
        '[{"id":"1","type":"start","config":{"name":"开始"},"position":{"x":100,"y":200}},{"id":"2","type":"task","config":{"name":"提交申请","assignee":"requester"},"position":{"x":250,"y":200}},{"id":"3","type":"task","config":{"name":"部门审批","assignee":"manager"},"position":{"x":400,"y":200}},{"id":"4","type":"task","config":{"name":"财务审批","assignee":"finance"},"position":{"x":550,"y":200}},{"id":"5","type":"task","config":{"name":"采购执行","assignee":"purchaser"},"position":{"x":700,"y":200}},{"id":"6","type":"end","config":{"name":"结束"},"position":{"x":850,"y":200}}]',
        '[{"id":"e1","source":"1","target":"2"},{"id":"e2","source":"2","target":"3"},{"id":"e3","source":"3","target":"4"},{"id":"e4","source":"4","target":"5"},{"id":"e5","source":"5","target":"6"}]', 2, 'published', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('费用报销流程', '员工提交报销 -> 领导审批 -> 财务审核 -> 打款',
        '[{"id":"1","type":"start","config":{"name":"开始"},"position":{"x":100,"y":200}},{"id":"2","type":"task","config":{"name":"提交报销","assignee":"employee"},"position":{"x":250,"y":200}},{"id":"3","type":"task","config":{"name":"领导审批","assignee":"manager"},"position":{"x":400,"y":200}},{"id":"4","type":"task","config":{"name":"财务审核","assignee":"finance"},"position":{"x":550,"y":200}},{"id":"5","type":"task","config":{"name":"打款","assignee":"finance"},"position":{"x":700,"y":200}},{"id":"6","type":"end","config":{"name":"结束"},"position":{"x":850,"y":200}}]',
        '[{"id":"e1","source":"1","target":"2"},{"id":"e2","source":"2","target":"3"},{"id":"e3","source":"3","target":"4"},{"id":"e4","source":"4","target":"5"},{"id":"e5","source":"5","target":"6"}]', 1, 'published', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('合同审批流程', '起草合同 -> 法务审核 -> 财务审核 -> 领导审批 -> 签署',
        '[{"id":"1","type":"start","config":{"name":"开始"},"position":{"x":100,"y":200}},{"id":"2","type":"task","config":{"name":"起草合同","assignee":"requester"},"position":{"x":250,"y":200}},{"id":"3","type":"task","config":{"name":"法务审核","assignee":"legal"},"position":{"x":400,"y":200}},{"id":"4","type":"task","config":{"name":"财务审核","assignee":"finance"},"position":{"x":550,"y":200}},{"id":"5","type":"task","config":{"name":"领导审批","assignee":"manager"},"position":{"x":700,"y":200}},{"id":"6","type":"task","config":{"name":"签署合同","assignee":"signer"},"position":{"x":850,"y":200}},{"id":"7","type":"end","config":{"name":"结束"},"position":{"x":1000,"y":200}}]',
        '[{"id":"e1","source":"1","target":"2"},{"id":"e2","source":"2","target":"3"},{"id":"e3","source":"3","target":"4"},{"id":"e4","source":"4","target":"5"},{"id":"e5","source":"5","target":"6"},{"id":"e6","source":"6","target":"7"}]', 3, 'published', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('项目立项流程', '提交立项申请 -> 可行性评估 -> 领导审批 -> 立项通过',
        '[{"id":"1","type":"start","config":{"name":"开始"},"position":{"x":100,"y":200}},{"id":"2","type":"task","config":{"name":"提交立项","assignee":"pm"},"position":{"x":250,"y":200}},{"id":"3","type":"task","config":{"name":"可行性评估","assignee":"expert"},"position":{"x":400,"y":200}},{"id":"4","type":"task","config":{"name":"领导审批","assignee":"manager"},"position":{"x":550,"y":200}},{"id":"5","type":"end","config":{"name":"结束"},"position":{"x":700,"y":200}}]',
        '[{"id":"e1","source":"1","target":"2"},{"id":"e2","source":"2","target":"3"},{"id":"e3","source":"3","target":"4"},{"id":"e4","source":"4","target":"5"}]', 1, 'draft', 1, datetime('now','localtime'), datetime('now','localtime')),
       ('客户投诉处理流程', '接收投诉 -> 分类处理 -> 调查核实 -> 处理反馈 -> 回访',
        '[{"id":"1","type":"start","config":{"name":"开始"},"position":{"x":100,"y":200}},{"id":"2","type":"task","config":{"name":"接收投诉","assignee":"service"},"position":{"x":250,"y":200}},{"id":"3","type":"task","config":{"name":"分类处理","assignee":"service"},"position":{"x":400,"y":200}},{"id":"4","type":"task","config":{"name":"调查核实","assignee":"investigator"},"position":{"x":550,"y":200}},{"id":"5","type":"task","config":{"name":"处理反馈","assignee":"service"},"position":{"x":700,"y":200}},{"id":"6","type":"task","config":{"name":"客户回访","assignee":"service"},"position":{"x":850,"y":200}},{"id":"7","type":"end","config":{"name":"结束"},"position":{"x":1000,"y":200}}]',
        '[{"id":"e1","source":"1","target":"2"},{"id":"e2","source":"2","target":"3"},{"id":"e3","source":"3","target":"4"},{"id":"e4","source":"4","target":"5"},{"id":"e5","source":"5","target":"6"},{"id":"e6","source":"6","target":"7"}]', 1, 'published', 1, datetime('now','localtime'), datetime('now','localtime'));

-- ============================================
-- 9. 工作流执行记录
-- ============================================
INSERT INTO wf_execution (workflow_id, status, output_data, error_message, start_time, end_time, node_executions, created_at)
VALUES (1, 'completed', '{"result":"approved","leaveDays":3}', NULL, datetime('now','localtime','-5 days'), datetime('now','localtime','-5 days'), '[{"nodeId":"2","status":"success"},{"nodeId":"3","status":"success"},{"nodeId":"4","status":"success"}]', datetime('now','localtime','-5 days')),
       (1, 'completed', '{"result":"approved","leaveDays":1}', NULL, datetime('now','localtime','-3 days'), datetime('now','localtime','-3 days'), '[{"nodeId":"2","status":"success"},{"nodeId":"3","status":"success"},{"nodeId":"4","status":"success"}]', datetime('now','localtime','-3 days')),
       (2, 'completed', '{"result":"approved","amount":5000}', NULL, datetime('now','localtime','-4 days'), datetime('now','localtime','-4 days'), '[{"nodeId":"2","status":"success"},{"nodeId":"3","status":"success"},{"nodeId":"4","status":"success"},{"nodeId":"5","status":"success"}]', datetime('now','localtime','-4 days')),
       (2, 'failed', NULL, '财务审批被驳回：预算不足', datetime('now','localtime','-2 days'), datetime('now','localtime','-2 days'), '[{"nodeId":"2","status":"success"},{"nodeId":"3","status":"success"},{"nodeId":"4","status":"failed","error":"预算不足"}]', datetime('now','localtime','-2 days')),
       (3, 'completed', '{"result":"approved","reimburseAmount":1200}', NULL, datetime('now','localtime','-1 days'), datetime('now','localtime','-1 days'), '[{"nodeId":"2","status":"success"},{"nodeId":"3","status":"success"},{"nodeId":"4","status":"success"},{"nodeId":"5","status":"success"}]', datetime('now','localtime','-1 days')),
       (4, 'running', NULL, NULL, datetime('now','localtime'), NULL, '[{"nodeId":"2","status":"success"},{"nodeId":"3","status":"success"}]', datetime('now','localtime')),
       (5, 'completed', '{"result":"approved","projectId":"PRJ001"}', NULL, datetime('now','localtime','-6 days'), datetime('now','localtime','-6 days'), '[{"nodeId":"2","status":"success"},{"nodeId":"3","status":"success"},{"nodeId":"4","status":"success"}]', datetime('now','localtime','-6 days')),
       (6, 'completed', '{"result":"resolved","satisfaction":5}', NULL, datetime('now','localtime','-2 days'), datetime('now','localtime','-2 days'), '[{"nodeId":"2","status":"success"},{"nodeId":"3","status":"success"},{"nodeId":"4","status":"success"},{"nodeId":"5","status":"success"},{"nodeId":"6","status":"success"}]', datetime('now','localtime','-2 days'));

-- ============================================
-- 10. 外部联接器示例
-- ============================================
INSERT INTO ec_connector (name, type, description, status, config, sync_status, last_sync_time, creator_id, created_at, updated_at)
VALUES ('SAP ERP 连接器', 'erp', '连接 SAP ERP 系统，同步财务、采购、销售数据', 'connected', '{"host":"sap.example.com","port":8080,"username":"admin","database":"SAPDB","authType":"basic"}', 'synced', datetime('now','localtime','-1 hours'), 1, datetime('now','localtime'), datetime('now','localtime')),
       ('用友 NC 连接器', 'erp', '连接用友 NC 系统，同步财务数据', 'connected', '{"host":"nc.example.com","port":8888,"username":"admin","password":"***","companyId":"001"}', 'synced', datetime('now','localtime','-2 hours'), 1, datetime('now','localtime'), datetime('now','localtime')),
       ('Salesforce CRM 连接器', 'crm', '连接 Salesforce CRM，同步客户、销售机会数据', 'connected', '{"instanceUrl":"https://company.salesforce.com","apiVersion":"v50.0","clientId":"xxx","clientSecret":"***"}', 'synced', datetime('now','localtime','-3 hours'), 1, datetime('now','localtime'), datetime('now','localtime')),
       ('纷享销客 CRM 连接器', 'crm', '连接纷享销客 CRM，同步客户信息', 'disconnected', '{"appKey":"xxx","appSecret":"***","apiUrl":"https://api.fxiaoke.com"}', 'failed', datetime('now','localtime','-1 days'), 1, datetime('now','localtime'), datetime('now','localtime')),
       ('泛微 OA 连接器', 'oa', '连接泛微 OA 系统，同步组织架构、审批流程', 'connected', '{"host":"oa.example.com","port":80,"username":"admin","password":"***"}', 'synced', datetime('now','localtime','-4 hours'), 1, datetime('now','localtime'), datetime('now','localtime')),
       ('钉钉连接器', 'oa', '连接钉钉开放平台，同步组织架构、考勤数据', 'connected', '{"corpId":"dingxxx","corpSecret":"***","agentId":"10001"}', 'synced', datetime('now','localtime','-30 minutes'), 1, datetime('now','localtime'), datetime('now','localtime')),
       ('MySQL 数据库连接器', 'database', '连接 MySQL 数据库，支持数据查询和同步', 'connected', '{"host":"localhost","port":3306,"username":"root","password":"***","database":"business_db"}', 'synced', datetime('now','localtime','-15 minutes'), 1, datetime('now','localtime'), datetime('now','localtime')),
       ('Oracle 数据库连接器', 'database', '连接 Oracle 数据库，支持数据查询和同步', 'disconnected', '{"host":"oracle.example.com","port":1521,"sid":"ORCL","username":"admin","password":"***"}', 'failed', datetime('now','localtime','-2 days'), 1, datetime('now','localtime'), datetime('now','localtime')),
       ('REST API 连接器', 'api', '通用 REST API 连接器，支持 HTTP 请求', 'connected', '{"baseUrl":"https://api.example.com","authType":"bearer","token":"***"}', 'synced', datetime('now','localtime','-10 minutes'), 1, datetime('now','localtime'), datetime('now','localtime')),
       ('WebSocket 连接器', 'websocket', 'WebSocket 实时数据推送连接器', 'connected', '{"url":"wss://ws.example.com","protocol":"json"}', 'synced', datetime('now','localtime','-5 minutes'), 1, datetime('now','localtime'), datetime('now','localtime'));
