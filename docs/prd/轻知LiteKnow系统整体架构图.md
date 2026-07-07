# 轻知LiteKnow 系统整体架构图

## 系统分层架构

```mermaid
flowchart TB
  %% 颜色定义
  classDef ext fill:#F0F4C0,stroke:#B5BD68,stroke-width:1px,color:#4A4F1E
  classDef dmz fill:#D5D8F0,stroke:#6C71C4,stroke-width:1px,color:#2E2B5E
  classDef l1 fill:#C4D9F0,stroke:#3B7DD8,stroke-width:1px,color:#1A3C6E
  classDef l2 fill:#C8E6C9,stroke:#388E3C,stroke-width:1px,color:#1B5E20
  classDef l3 fill:#FFE0B2,stroke:#E65100,stroke-width:1px,color:#5D2E00
  classDef l4 fill:#E1BEE7,stroke:#7B1FA2,stroke-width:1px,color:#3E1A4A
  classDef l5 fill:#CFD8DC,stroke:#455A64,stroke-width:1px,color:#263238
  classDef l6 fill="#FFCDD2",stroke="#C62828",stroke-width:1px,color="#7F1D1D"
  classDef edgeLabel font-size:11px,color:#666

  %% ========== 外网层 ==========
  subgraph EXT["🌐 外网接入层"]
      direction LR
      EXT1["微信生态<br/>公众号 / 小程序"] --- EXT2["飞书接入<br/>机器人 / 工作台"]
      EXT2 --- EXT3["企业微信<br/>办公 / 客户"]
      EXT3 --- EXT4["Web浏览器<br/>管理后台"]
  end

  %% ========== DMZ ==========
  subgraph DMZ["🛡️ 内外网隔离网关"]
      direction LR
      DMZ1["Nginx 反向代理"] --- DMZ2["消息脱敏网关<br/>敏感词过滤 / 白名单"]
      DMZ2 --- DMZ3["统一认证<br/>JWT / OAuth2"]
  end

  %% ========== 接入层 ==========
  subgraph L1["接入层"]
      direction LR
      L1A["API 网关<br/>RESTful API"] --- L1B["WebSocket<br/>实时推送"]
      L1B --- L1C["消息路由<br/>协议转换"]
  end

  %% ========== 应用层 ==========
  subgraph L2["应用层 — 8 大核心业务模块"]
      L2A["📚 知识库模块<br/>知识空间 / 多源同步<br/>召回测试 / 效果评测"]
      L2B["🔌 MCP 插件生态<br/>插件市场 / 生命周期<br/>协议适配 / 权限管控"]
      L2C["🤖 AI 智能体<br/>角色定义 / 资源绑定<br/>任务拆解 / 自主推理"]
      L2D["⚡ 低代码工作流<br/>可视化编排<br/>触发器 / 行业模板"]
      L2E["🔗 企业联接器<br/>老旧系统集成<br/>多协议零代码适配"]
      L2F["🔓 开放对接<br/>飞书 / 企微 / 微信<br/>内外网脱敏透传"]
      L2G["🎯 模型微调<br/>LoRA 低秩适配<br/>小样本全内网训练"]
      L2H["⚙️ 权限与运维<br/>RBAC 三级权限<br/>多租户逻辑隔离"]
  end

  %% ========== 引擎层 ==========
  subgraph L3["引擎层 — AI 与流程引擎"]
      direction LR
      L3A["大模型推理引擎<br/>CPU 纯推理<br/>多模型切换"] --- L3B["RAG 检索引擎<br/>向量 / BM25 / RRF<br/>CrossEncoder 重排序"]
      L3B --- L3C["Dify 工作流引擎<br/>二次开发轻量化<br/>CPU 调度"]
      L3C --- L3D["Agent 调度内核<br/>自研 ReAct<br/>多轮任务拆解"]
      L3D --- L3E["OCR 识别引擎<br/>Tesseract / MinerU<br/>Docling"]
  end

  %% ========== 集成层 ==========
  subgraph L4["集成层 — 存量系统集成"]
      direction LR
      L4A["Apache Camel<br/>协议适配 / 数据路由"] --- L4B["JDBC 数据库直连<br/>MySQL / SQL Server"]
      L4B --- L4C["轻量化 Selenium<br/>老旧网页抓取"]
      L4C --- L4D["Groovy 动态脚本<br/>非标数据清洗"]
      L4D --- L4E["Canal 增量监听<br/>binlog 日志解析"]
  end

  %% ========== 数据层 ==========
  subgraph L5["数据层 — 私有化存储"]
      direction LR
      L5A["MySQL 8.0<br/>结构化事务存储<br/>字段级加密"] --- L5B["MinIO<br/>非结构化对象存储<br/>文档 / 图片 / 插件包"]
      L5B --- L5C["Milvus 2.x<br/>向量检索引擎<br/>语义检索"]
      L5C --- L5D["Elasticsearch 7.x<br/>全文检索<br/>日志审计"]
      L5D --- L5E["Redis<br/>缓存 / 分布式锁<br/>会话管理"]
  end

  %% ========== 基建层 ==========
  subgraph L6["基建层 — 私有化运维"]
      direction LR
      L6A["Docker + Docker Compose<br/>容器化编排"] --- L6B["Prometheus + Grafana<br/>指标监控 / 告警"]
      L6B --- L6C["自研运维工具<br/>一键部署 / 备份 / 升级"]
      L6C --- L6D["操作审计<br/>全链路日志溯源"]
  end

  %% ========== 外部系统 ==========
  subgraph SYS["外部存量系统"]
      direction LR
      SYS1["ERP 系统"] --- SYS2["OA 系统"]
      SYS2 --- SYS3["CRM 系统"]
      SYS3 --- SYS4["老旧数据库 / 网页"]
  end

  %% ========== 层间连接 ==========
  EXT --> DMZ --> L1 --> L2 --> L3 --> L4 --> L5
  L4 -.-> SYS
  L6 -.- L5
  L6 -.- L4
  L6 -.- L3
  L6 -.- L2
  L6 -.- L1

  %% 应用样式
  class EXT,EXT1,EXT2,EXT3,EXT4 ext
  class DMZ,DMZ1,DMZ2,DMZ3 dmz
  class L1,L1A,L1B,L1C l1
  class L2,L2A,L2B,L2C,L2D,L2E,L2F,L2G,L2H l2
  class L3,L3A,L3B,L3C,L3D,L3E l3
  class L4,L4A,L4B,L4C,L4D,L4E l4
  class L5,L5A,L5B,L5C,L5D,L5E l5
  class L6,L6A,L6B,L6C,L6D l6
  class SYS,SYS1,SYS2,SYS3,SYS4 ext
```

## 核心数据流

```mermaid
flowchart LR
  U(["👤 用户请求"]) -->|"外网请求"| G["🛡️ 脱敏网关<br/>敏感词过滤 + 白名单"]
  G -->|"脱敏透传"| APP["📱 应用层<br/>知识库 / 智能体 / 工作流"]
  APP -->|"调用引擎"| ENG["⚙️ 引擎层<br/>RAG 检索 / AI 推理 / 工作流执行"]
  ENG -->|"读写数据"| DATA["💾 数据层<br/>MySQL / MinIO / Milvus / ES / Redis"]
  APP -.->|"系统对接"| INT["🔗 集成层<br/>Camel / JDBC / Selenium / Canal"]
  INT -->|"数据同步"| LEGACY["🏢 存量系统<br/>ERP / OA / CRM / 老旧数据库"]

  style U fill:#E8EAF6,stroke:#5C6BC0,stroke-width:2px
  style G fill:#FFF9C4,stroke:#F57F17,stroke-width:2px
  style APP fill:#C8E6C9,stroke:#388E3C,stroke-width:2px
  style ENG fill:#FFE0B2,stroke:#E65100,stroke-width:2px
  style DATA fill:#CFD8DC,stroke:#455A64,stroke-width:2px
  style INT fill:#E1BEE7,stroke:#7B1FA2,stroke-width:2px
  style LEGACY fill:#F0F4C0,stroke:#B5BD68,stroke-width:2px
```

## 部署拓扑（单机方案 — 16GB 低配服务器）

```mermaid
flowchart TB
  HOST(["🖥️ 物理机 / VM · 16GB RAM · 4 核 CPU · 无 GPU"]) --> DOCKER["🐳 Docker Compose 编排"]

  subgraph DOCKER["🐳 Docker Compose"]
      direction TB
      subgraph WEB["Web 服务"]
          W1["Nginx<br/>端口 80/443"]
          W2["前端静态资源<br/>Vue3 SPA"]
      end
      subgraph APP_SVC["后端服务"]
          A1["API 服务<br/>端口 8080<br/>Spring Boot 3.x"]
          A2["AI 推理引擎<br/>端口 8000<br/>FastAPI"]
          A3["Dify 工作流<br/>端口 5000"]
          A4["MCP 宿主<br/>jhost + pyhost"]
      end
      subgraph DATA_SVC["存储服务"]
          D1["MySQL 8.0<br/>端口 3306"]
          D2["MinIO<br/>端口 9000"]
          D3["Milvus<br/>端口 19530"]
          D4["Elasticsearch<br/>端口 9200"]
          D5["Redis<br/>端口 6379"]
      end
  end

  WEB --> APP_SVC
  APP_SVC --> DATA_SVC

  style HOST fill:#FFF8E1,stroke:#E65100,stroke-width:2px,color:#E65100
  style DOCKER fill:#F5F5F5,stroke:#9E9E9E,stroke-width:1px,color:#333
  style WEB fill:#E3F2FD,stroke:#1E88E5,stroke-width:1px,color:#0D47A1
  style APP_SVC fill:#E8F5E9,stroke:#388E3C,stroke-width:1px,color:#1B5E20
  style DATA_SVC fill:#ECEFF1,stroke:#546E7A,stroke-width:1px,color:#263238
```

## 架构核心原则

| 原则 | 说明 |
|------|------|
| **全内网私有化闭环** | 所有组件、算力、数据、日志 100% 无公网依赖，支持完全离线运行 |
| **极致轻量化适配** | 精简微服务冗余架构，16G 低配服务器 + CPU 纯推理稳定运行 |
| **零代码业务落地** | 可视化配置全流程，业务人员自主完成对接、配置与运维 |
| **老旧系统全兼容** | 无 API / 闭源 / 碎片化系统零侵入集成，无需改造原有系统 |
| **公私域安全联动** | 内网算力自持 + 外网脱敏透传，原始数据全程不跨网传输 |

---

> 文档版本：v1.0 · 最后更新：2026-06-09
>
> 颜色标识：🟢 应用层 · 🟠 引擎层 · 🔵 接入/数据层 · 🟣 集成层 · 🔴 基建层 · 🟡 外网/外部系统
