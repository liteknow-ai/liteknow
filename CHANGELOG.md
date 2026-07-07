# Changelog

## [0.1.0] - 2026-07-07

### 新增

- RAG 知识库问答：多格式文档上传解析，BM25 + 向量混合检索 + RRF 融合，多轮对话引用溯源
- 模型微调（LoRA/QLoRA）：数据集管理、预设训练模板、实时 Loss 监控、版本管理
- Agent 引擎：IntentClassifier 意图识别、EnterprisePrompts 模板库、ReAct 检索闭环、CoT 拆解
- MCP 插件系统：Java / Python 双语言插件宿主，支持热插拔
- 双模式架构：轻量化（Chroma + Ollama）和企业级（Milvus + vLLM）一键切换
- 全链路量化：INT8 Embedding + 4-bit / 8-bit LLM
- JWT 认证 + RBAC 权限控制
- 审计日志、国际化（5 语言）
- Admin Console（React 19）和 Claw Console（React 18 + Tauri）双前端
- Docker Compose 一键部署
