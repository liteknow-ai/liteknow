<p align="center">
  <img src="https://img.shields.io/badge/Java-17-blue.svg" alt="Java 17">
  <img src="https://img.shields.io/badge/Spring%20Boot-3.5.9-brightgreen.svg" alt="Spring Boot 3.5.9">
  <img src="https://img.shields.io/badge/Python-3.10-blue.svg" alt="Python 3.10">
  <img src="https://img.shields.io/badge/React-18-61DAFB.svg" alt="React 18">
  <img src="https://img.shields.io/badge/license-Apache%202.0-green.svg" alt="License">
  <img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg" alt="PRs Welcome">
</p>

<h1 align="center">LiteKnow · 轻知</h1>

<p align="center">
  <strong>轻量化企业 AI 工作台 — RAG 知识库 · 模型微调 · 智能体 Agent</strong>
</p>

<p align="center">
  LiteKnow 是一个开源的私有化 AI 工作台。它可以是你业务的AI底座，也可以是你AI工作台，用你自己的数据和大模型，搭建<strong>知识库问答</strong>、<strong>AI Agent</strong> 和<strong>模型微调</strong>能力 — 全部运行在你的服务器上，数据不出内网。
</p>

---

## 特性

- **RAG 知识库问答** — PDF、Word、Excel 等多格式文档上传，智能分块，BM25+向量混合检索，多轮对话溯源
- **模型微调（LoRA/QLoRA）** — 预设训练模板，实时 Loss 监控，4-bit/8-bit 量化训练，低至 4GB 显存可用
- **AI Agent 编排（基于 AgentScope）** — 多工具协作、MCP 插件生态、记忆系统（L1/L2/L3）、意图识别
- **MCP 插件体系** — Java/Python 双语言插件宿主，工具回调架构，开箱即用的插件集（数据库查询、文档生成、消息通知等）
- **双模式部署** — 轻量化模式（Chroma+Ollama）适合开发测试，企业级模式（Milvus+vLLM）适合生产，一键切换
- **全链路量化** — INT8 Embedding + 4-bit/8-bit LLM，显存降低 50-70%，低配硬件可用
- **私有化部署** — Docker Compose 一键启动，数据不出域，内网可用

> 🗺️ 完整的产品路线图见 [ROADMAP.md](ROADMAP.md)。

## 系统架构

LiteKnow 采用四层分层架构，核心围绕 ModelGateway 统一路由网关串联各层：

```
┌──────────────────────────────────────────────────────────┐
│                    应用接口层 (API Layer)                   │
│   REST API │ WebSocket │ 前端可视化 │ Java 端编排层          │
└────────────────────────────┬─────────────────────────────┘
                             │
┌────────────────────────────┼─────────────────────────────┐
│              智能体核心决策层 (Agent Core)                  │
│  ┌──────┐ ┌──────┐ ┌──────┐ ┌────┐ ┌────┐ ┌────┐       │
│  │意图   │ │Prompt│ │溯源  │ │CoT │ │ReAct│ │Query│       │
│  │识别   │ │模板库│ │格式化│ │拆解 │ │检索 │ │改写 │       │
│  └──────┘ └──────┘ └──────┘ └────┘ └────┘ └────┘       │
│  ┌──────┐ ┌──────┐ ┌──────┐ ┌────────┐                  │
│  │结果   │ │记忆  │ │MCP  │ │Agent   │   ModelGateway    │
│  │聚合   │ │管理  │ │工具  │ │路由/审批│  统一路由网关     │
│  └──────┘ └──────┘ └──────┘ └────────┘                  │
└────────────────────────────┬─────────────────────────────┘
                             │
┌────────────────────────────┼─────────────────────────────┐
│                 大模型推理服务层 (LLM Layer)                │
│  ┌─────────────────────┐  ┌──────────────────────────┐   │
│  │ 轻量化 (Lite)       │  │ 企业级 (Enterprise)      │   │
│  │ Ollama + Qwen3-4B   │  │ vLLM + Qwen3-8B AWQ     │   │
│  │ Q4_K_M 量化         │  │ INT4 量化               │   │
│  └─────────────────────┘  └──────────────────────────┘   │
└────────────────────────────┬─────────────────────────────┘
                             │
┌────────────────────────────┼─────────────────────────────┐
│                 知识库底座层 (KB Layer)                     │
│  ┌─────────────────────┐  ┌──────────────────────────┐   │
│  │ 轻量化 (Lite)       │  │ 企业级 (Enterprise)      │   │
│  │ Chroma + BM25+RRF   │  │ Milvus + BM25+RRF       │   │
│  │ 智能分块             │  │ 智能分块 + Reranker      │   │
│  └─────────────────────┘  └──────────────────────────┘   │
└──────────────────────────────────────────────────────────┘
```

### 双模式设计

系统支持两种部署规格，通过配置一键切换：

| 维度 | 轻量化 (Lite) | 企业级 (Enterprise) |
|------|---------------|-------------------|
| **适用场景** | 开发/测试/低配服务器 | 生产/高并发/海量数据 |
| **推理引擎** | Ollama + Qwen3-4B Q4_K_M | vLLM + Qwen3-8B AWQ INT4 |
| **向量存储** | Chroma（零运维） | Milvus（分布式） |
| **GPU 显存** | ~4 GB | ~8 GB |
| **Embedding** | BGE-Large-ZH (INT8) | BGE-M3 (INT8) |
| **切片上限** | ≤10 万条 | 亿级 |
| **并发能力** | ≤5 QPS | ≤50+ QPS |

### 核心模块说明

- **IntentClassifier** — 场景意图识别，判断用户输入所属的业务场景
- **EnterprisePrompts** — 5 套 Prompt 模板库，通过 DB 管理 + 渲染引擎注入变量
- **CoT 拆解器** — 思维链拆解，将复杂问题分解为子步骤
- **ReAct 检索器** — 迭代检索闭环，多轮思考-行动-观察循环
- **MCP 工具** — 通过 MCP 协议调用外部系统（DB、文档、消息通知等）
- **记忆管理** — L1 短期（内存）、L2 长期（MySQL）、L3 会话（FULLTEXT 索引）三层架构
- **ModelGateway** — 统一路由网关，在轻量化/企业级模式间动态切换

## 快速开始

### 前置要求

- Docker 20.x+ & Docker Compose
- NVIDIA Container Toolkit（GPU 支持，可选）
- Git

### 启动

```bash
# 1. 克隆项目
git clone https://github.com/your-org/liteknow.git
cd liteknow

# 2. 启动基础设施（MySQL、MinIO、Milvus）
cd docker
docker compose -f docker-compose.infra.yml up -d

# 3. 准备模型（见下方说明）

# 4. 启动应用服务
docker compose up -d
```

访问 http://localhost 进入管理后台。

> 详细部署文档见 [docker/README.md](docker/README.md)。

## 截图

> 截图待补充

## 项目结构

```
liteknow/
├── api/                    # Spring Boot 3.5 后端 (com.ailite)
│   ├── controller/         # REST API 控制器
│   ├── orchestration/      # Agent 编排 (AgentScope ReAct)
│   ├── intent/             # 意图识别
│   ├── memory/             # 三层记忆系统
│   ├── prompt/             # 模板渲染引擎
│   ├── mcp/                # MCP 客户端
│   └── skill/              # Skill 运行时
├── ai-client/              # 共享 DTO + LLM 调用接口 (独立 jar)
├── ai/                     # Python AI 推理服务 (FastAPI)
│   ├── rag/                # RAG 引擎（轻量化/企业级双模式）
│   ├── finetune/           # 模型微调（LoRA/QLoRA）
│   └── models/             # 模型版本管理
├── web/
│   ├── admin/              # React 管理后台
│   └── claw/               # React 个人AI工作台
├── mcp-jhost/              # Java MCP Server (Spring AI)
├── mcp-jplugins/           # Java MCP 插件集
│   ├── plugin-dbquery      #   数据库查询
│   ├── plugin-docgen       #   文档生成
│   ├── plugin-notification #   消息通知
│   ├── plugin-lark-doc     #   飞书文档
│   └── ...                 #   更多插件
├── mcp-pyplugins/          # Python MCP 插件集
│   ├── plugin-audio-transcription  # 语音转文字
│   └── plugin-ocr-recognition      # 文字识别
└── docker/                 # Docker Compose 部署配置
```

## 技术栈

| 层 | 技术 | |
|----|------|---|
| **后端** | Java 17 + Spring Boot 3.5 + MyBatis-Plus + MySQL 8 | Spring Security + JWT |
| **前端** | React 18 + TypeScript + Vite + Tailwind CSS + shadcn/ui | Zustand 状态管理、i18n |
| **AI 服务** | Python 3.10 + FastAPI | AgentScope 2.0、Transformers、PEFT |
| **推理引擎** | Ollama（轻量）/ vLLM（企业） | BGE 系列 Embedding 模型 |
| **向量存储** | Chroma（轻量）/ Milvus（企业） | BM25+向量混合检索 + RRF |
| **插件系统** | Java Spring AI MCP Server + Python MCP | 双语言插件宿主 |
| **基础设施** | Docker Compose + MinIO（S3 对象存储） | NVIDIA Container Toolkit |

## 插件生态

LiteKnow 的 MCP 插件体系将第三方集成能力完全解耦，每个插件独立开发、独立部署：

**Java 插件（mcp-jplugins）**

| 插件 | 功能 |
|------|------|
| plugin-datetime | 日期时间查询与计算 |
| plugin-dbquery | MySQL 数据库只读查询 |
| plugin-dbwrite | 数据写入（需显式授权） |
| plugin-httpclient | HTTP 请求调用 |
| plugin-contact | 通讯录查询 |
| plugin-lark-doc | 飞书文档读取 |
| plugin-notification | 消息推送通知 |
| plugin-docgen | 文档生成（Word/PDF） |
| plugin-aggregator | 多工具聚合编排 |
| plugin-orchestration | 子 Agent 编排 |

**Python 插件（mcp-pyplugins）**

| 插件 | 功能 |
|------|------|
| plugin-audio-transcription | 语音识别转文字 |
| plugin-ocr-recognition | 图片文字识别 |

> 插件开发指南见 [mcp-jplugins/README.md](mcp-jplugins/README.md)。

## 社区

<p align="left">
  <img src="docs/imgs/community-qr.png" width="180" alt="飞书社区群二维码">
  <br>
  <em>扫码加入飞书群 → 提反馈、聊需求、参与共建</em>
</p>

## 贡献

LiteKnow 还远不完美，Bug 不少、文档有缺口 —— **正因如此才更需要你**。任何形式的贡献都欢迎，不只是写代码。

详细指南见 [CONTRIBUTING.md](CONTRIBUTING.md)，快速入口：

- 报告 Bug 或功能建议 → [新建 Issue](https://github.com/your-org/liteknow/issues/new)
- 代码贡献 → Fork 仓库，提交 PR
- 插件开发 → 参考现有插件实现

## 开源许可

[Apache License 2.0](LICENSE)

```
Copyright 2025 LiteKnow Contributors

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
```
