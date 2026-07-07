-- Test seed data for integration tests
-- Loaded via @Sql on BaseIntegrationTest (runs BEFORE_TEST_CLASS)
-- R__base_schema.sql already seeds admin user (id=1), roles, permissions

-- Knowledge base for FAQ testing (公司考勤制度)
INSERT OR IGNORE INTO kb_knowledge_base (id, name, description, category, user_id, creator_id, status)
VALUES (10001, '公司制度', '公司管理制度知识库', '制度', 1, 1, 1);

-- AI Employee with knowledge base (for FAQ / memory / timeout tests)
INSERT OR IGNORE INTO ai_employee (id, name, role, description, knowledge_space_ids, status, creator_id, employee_no)
VALUES (10001, '考勤助手', '考勤助手', '负责回答考勤相关问题', '10001', 'active', 1, 1001);

-- AI Employee without knowledge base (for chitchat / role-based response tests)
INSERT OR IGNORE INTO ai_employee (id, name, role, description, knowledge_space_ids, status, creator_id, employee_no)
VALUES (10002, '闲聊助手', '闲聊助手', '负责日常聊天', '', 'active', 1, 1002);
