# LiteKnow 本地 vs API 模型 — 企业级决策方案

## 1. 决策框架

选择本地模型还是 API 模型，核心取决于六个维度。下表提供按场景的快速决策指引。

### 六维决策矩阵

| 维度 | 本地模型 | API 模型 |
|------|---------|---------|
| **数据安全** | ✅ 数据不出企业，完全可控 | ⚠️ 数据经外部服务，需合规评估 |
| **使用成本** | GPU 硬件一次性投入；0 按量成本 | 按 Token 计费，高并发时成本线性增长 |
| **响应延迟** | 首 Token<sup>*</sup> 延时：vLLM 常驻 80-200ms, Ollama 按需 2-5s | TTFB 通常 0.5-2s（受网络影响） |
| **模型能力** | 小模型 (7B-14B) 质量受限，需自测评估 | 大模型 (GPT-4/Claude) 能力天花板高 |
| **运维复杂度** | 需管理 GPU 驱动、模型更新、引擎升级 | 零运维，仅管理 API Key |
| **可用性** | 依赖单机硬件，无 SLA 保证 | 服务商提供 99.9% SLA |

> <sup>*</sup> 冷启动 vs 稳态延迟：vLLM/TGI 等常驻引擎的首 Token 延迟通常为 100-300ms（不含 RAG 检索时间），表现为稳态延迟；Ollama 按需加载模型时才有 2-5s 冷启动。详见第 7 节。

### 快速决策指南

```
┌──────────────────────────────────────────────────────────────┐
│                      你的场景是什么？                         │
├──────────┬─────────────────────┬─────────────────────────────┤
│ 涉密文档  │  内部合同/HR/财务   │  → 本地模型（数据不出企业）    │
├──────────┼─────────────────────┼─────────────────────────────┤
│ 高频调用  │  日均 10000+ 次查询  │  → 本地模型（摊薄硬件成本）    │
├──────────┼─────────────────────┼─────────────────────────────┤
│ 复杂推理  │  法律分析/学术报告    │  → API 模型（大模型能力强）     │
├──────────┼─────────────────────┼─────────────────────────────┤
│ 快速原型  │  PoC / 试用阶段      │  → API 模型（零部署成本）       │
├──────────┼─────────────────────┼─────────────────────────────┤
│ 离线环境  │  内网 / 没有外网      │  → 本地模型（唯一选择）         │
├──────────┼─────────────────────┼─────────────────────────────┤
│ 混合需求  │  日常用本地，高峰用API │  → 混合部署（见第 3 节）       │
├──────────┼─────────────────────┼─────────────────────────────┤
│ A/B 测试  │  新模型灰度上线       │  → 按比例分流（见第 9 节）     │
└──────────┴─────────────────────┴─────────────────────────────┘
```

---

## 2. 模型路由策略

### 2.1 当前架构

```
用户请求 → RAG 管线 → EngineManager.get_engine()
                          │
                          ├─ DB 配置引擎 (isDefault=true)
                          ├─ settings.yaml 兜底引擎
                          └─ 单一引擎，全部请求共用
```

`engine_manager.py` 维护一个活跃引擎实例，所有 RAG 请求共用一个模型。

### 2.2 推荐演进：三级路由模型

```
                         ┌──────────────────┐
                         │   ModelGateway    │
                         │   模型路由网关     │
                         └────────┬─────────┘
                                  │
                    ┌─────────────┼─────────────┐
                    ▼             ▼             ▼
              ┌──────────┐ ┌──────────┐ ┌──────────┐
              │ 规则路由  │ │ 成本路由  │ │ 降级路由  │
              │按知识库分配│ │选择最便宜 │ │主挂了切换│
              └─────┬────┘ └─────┬────┘ └─────┬────┘
                    │             │             │
                    └─────────────┼─────────────┘
                                  │
                    ┌─────────────┼─────────────┐
                    ▼             ▼             ▼
              ┌──────────┐ ┌──────────┐ ┌──────────┐
              │ 本地引擎  │ │ API 引擎  │ │ 备用引擎  │
              │ Ollama    │ │ DeepSeek  │ │ 免费模型  │
              │ vLLM      │ │ OpenAI    │ │ (兜底)   │
              └──────────┘ └──────────┘ └──────────┘
```

#### L1: 规则路由（按知识库绑定）

每个知识库可独立指定使用的模型。例如：
- 技术文档知识库 → 本地 Qwen2.5-14B（技术术语本地模型已足够）
- 法律合规知识库 → 本地模型（数据必须在本地）
- 市场分析知识库 → API GPT-4（需要更强的推理能力）

#### L2: 成本路由（按模型选择最便宜）

当同一知识库配置了多个可用模型时，按成本优先选择：
- 先尝试本地模型（免费，已摊薄硬件成本）
- 本地模型超时/不可用时，降级到 API
- API 可选多个服务商，按单价排序（DeepSeek < OpenAI < Claude）

#### L3: 降级路由（主模型挂 → 备模型）

```
主模型 (本地 Ollama qwen2.5-14b)
  ├─ 正常 → 直接使用
  └─ 挂了 → 备模型 1 (本地 vLLM qwen2.5-7b)
               ├─ 正常 → 使用（capabilities 降低但可继续服务）
               └─ 挂了 → 备模型 2 (API DeepSeek)
                            ├─ 正常 → 使用（产生 API 费用）
                            └─ 挂了 → 兜底 (本地 Gemma-2b / 错误提示)
```

---

## 3. 混合部署方案

### 方案 A：本地为主 + API 兜底（推荐中小型企业）

```
日常流量 (95%) → 本地 Ollama/vLLM（零边际成本）
突发流量 (5%)  → API DeepSeek（弹性扩缩，按量付费）
本地故障       → 自动切换 API（保证可用性）
```

**适合**：已采购 GPU 服务器，日均 5000 次以下查询，需要 SLA 保障。

**硬件建议**：
- 单 RTX 4090 (24GB) → Qwen2.5-14B INT4（日常足够）
- 单 A100 (80GB) → Qwen2.5-72B INT4（高负载）

### 方案 B：API 为主 + 本地兜底（推荐初创团队 / PoC）

```
日常流量 (100%) → API DeepSeek（按量付费，零运维）
敏感数据        → 本地 Ollama（特定知识库隔离）
API 配额耗尽    → 降级到本地小模型（保底服务）
```

**适合**：无 GPU 硬件，日均 1000 次以下查询，对延迟不敏感。

**成本估算**（以 DeepSeek 为例）：
- deepseek-chat：¥1 / 百万 Token（比 GPT-4 便宜 50x）
- 日均 1000 次 × 平均 2000 Token/次 = 200 万 Token
- 月成本 ≈ ¥60

### 方案 C：全本地部署（推荐军工 / 金融 / 政务）

```
全部流量 → 本地 GPU 集群（物理隔离）
外部 API → 完全禁用（安全策略强制）
模型更新 → 离线下载 + 审核后导入
```

**适合**：涉密环境、没有外网、合规要求数据绝不离开内网。

**硬件建议**：
- 多节点 GPU 集群（至少 2×A100）
- 企业级存储（模型仓库 + 向量库持久化）

---

## 4. 成本控制

### 4.1 API 模型用量预估

| 日均查询数 | 平均 Token/次 | 模型 | 月成本（估算） |
|-----------|-------------|------|--------------|
| 100 | 2000 | DeepSeek V3 | ¥6 |
| 1000 | 2000 | DeepSeek V3 | ¥60 |
| 1000 | 2000 | GPT-4o | ¥1200 |
| 10000 | 2000 | DeepSeek V3 | ¥600 |
| 10000 | 2000 | GPT-4o | ¥12000 |

### 4.2 本地模型硬件成本（一次性）

| 硬件 | 可运行模型 | 参考价格 |
|------|-----------|---------|
| RTX 4060 (8GB) | Qwen2.5-7B Q4 | ¥2500 |
| RTX 4090 (24GB) | Qwen2.5-14B Q4 / Qwen2.5-32B Q4 | ¥15000 |
| A100 (80GB) | Qwen2.5-72B Q4 | ¥100000+ |
| Apple M2 Ultra (192GB) | Qwen2.5-72B Q4 (CPU/GPU 统一内存) | ¥60000 |

### 4.3 年度运维人力成本

本地模型并非"部署完就不管了"。企业级运维需要定期投入人力：

| 运维事项 | 频率 | 每次耗时 | 年度人天 |
|---------|------|---------|---------|
| 模型更新（下载新版本、验证效果、热切换） | 季度 | 1 人天 | 4 人天 |
| GPU 故障处理（卡坏、驱动崩溃、显存 ECC 错误） | 按需 | 0.5-2 人天 | 2 人天 |
| 性能调优（OOM 排查、batch size 调整、量化参数调优） | 月度 | 0.5 人天 | 6 人天 |
| 安全补丁（引擎版本升级、系统补丁） | 季度 | 0.5 人天 | 2 人天 |
| **本地合计** | | | **14 人天/年** |
| **API 模型** | 零运维 | 0 | **0 人天** |

> 以人均人力成本 ¥1500/人天 计算，本地模型年度运维人力成本 ≈ ¥21000。
> 计入此成本后，回本周期将显著延长（见 4.4 节）。

### 4.4 真实回本周期计算

```
场景：日均 5000 次查询，每次 2000 Token

API 方案（DeepSeek V3）:
  年 API 费用 = ¥3600
  运维人力 = ¥0
  合计 = ¥3600/年

本地方案（RTX 4090 + Qwen2.5-14B）:
  硬件 = ¥15000
  年电费 = ¥1200
  年运维人力 = ¥21000（14 人天 × ¥1500）
  第一年合计 = ¥15000 + ¥1200 + ¥21000 = ¥37200
  第二年往后 = ¥1200 + ¥21000 = ¥22200/年

结论：
  - API 方案年支出 ¥3600，逐年稳定
  - 本地方案第一年 ¥37200，后续每年 ¥22200
  - 计入运维人力后，本地方案永远无法"回本"——它不是在省钱，而是在用钱换数据安全、低延迟和离线能力。
  - 真正使本地方案经济的条件是：日均查询量 > 50000 且已有 GPU 资源复用（非独占）。
```

---

## 5. 数据隐私与合规

### 5.1 API 模式的合规风险清单

使用外部 API 模型时，企业必须逐项确认以下事项：

| 风险项 | 问题 | 检查要点 |
|-------|------|---------|
| **数据驻留** | 数据是否传输到境外？ | 服务商数据中心所在地；是否支持境内部署节点 |
| **数据训练** | 服务商会用我的数据训练模型吗？ | 检查服务商条款：是否承诺不将 API 调用数据用于训练 |
| **数据脱敏** | 敏感信息（姓名、身份证、合同条款）是否会被发送到外部？ | 发送前是否需要匿名化/脱敏处理 |
| **传输加密** | API 调用链路是否加密？ | 强制 HTTPS；是否支持 mTLS |
| **审计** | API 调用的请求/响应日志是否可追溯？ | 本地保留完整调用日志 |
| **出口管制** | 使用非国产模型是否违反行业规定？ | 金融/军工/政务等行业可能有额外限制 |

### 5.2 主流 API 服务商合规对照表

| 服务商 | 数据训练承诺 | SOC2/ISO27001 | 境内节点 | DPA 提供 |
|-------|------------|--------------|---------|---------|
| OpenAI | 2025.03 起默认不训练 API 数据 | ✅ SOC2 | ❌ 无 | ✅ |
| DeepSeek | 承诺不训练用户数据 | ❌ 未公开 | ✅ 中国节点 | 需联系销售 |
| Anthropic | 不训练 API 数据 | ✅ SOC2 | ❌ 无 | ✅ |
| 智谱 AI | 不支持 | ❌ 未公开 | ✅ 境内 | 需联系销售 |
| 阿里百炼 | 可选择是否授权训练 | ✅ ISO27001 | ✅ 境内 | ✅ |

### 5.3 本地模型的数据安全优势

- 数据物理隔离：推理过程完全在本地 GPU 内存中完成，零数据外泄
- 可审计：所有请求/响应日志存储在本地数据库，不依赖第三方日志接口
- 离线可用：断网环境下仍可完成推理

---

## 6. 可观测性与告警（Phase 3 增强）

企业级系统不能"黑盒运行"。必须可观测以下指标，并在异常时自动告警。

### 6.1 核心监控指标

| 分类 | 指标 | 来源 | 告警阈值 |
|------|------|------|---------|
| **延迟** | P50/P95/P99 首 Token 延迟 | LLM 调用耗时埋点 | P99 > 5s |
| **延迟** | 端到端响应时间（含 RAG 检索） | 请求全链路追踪 | P99 > 10s |
| **错误** | 模型调用错误率 | LLM 返回异常计数 | > 1% |
| **错误** | API 调用失败原因分布（401/429/500） | 异常分类聚合 | 连续 5 次 429 |
| **降级** | 降级次数（按原因分：超时/报错/配额） | L3 路由统计 | 连续 5 次降级 |
| **容量** | GPU 利用率 / 显存占用 | nvidia-smi / DCGM | GPU > 95% 持续 5min |
| **容量** | 请求队列深度 | EngineManager 排队计数 | 队列 > 50 |
| **成本** | API Token 日消耗 / 预估日费用 | Token 计数聚合 | 日费用超预算 120% |

### 6.2 指标暴露方式（推荐）

```
EngineManager / ModelGateway
       │
       ├─ Prometheus 指标 (metrics endpoint)
       │   model_requests_total{model="qwen2.5-14b", type="local"}
       │   model_request_duration_seconds{quantile="0.99"}
       │   model_errors_total{error_type="timeout"}
       │   model_fallback_total{from="local", to="api", reason="timeout"}
       │   model_gpu_utilization{gpu="0"}
       │   model_cost_total{model="deepseek-v3", currency="cny"}
       │
       ├── 结构化日志 (JSON 格式 → ELK/Loki)
       └── 健康检查端点 /health (K8s liveness probe)
```

### 6.3 告警规则示例

```
# Prometheus AlertManager 规则示例
groups:
  - name: llm_alerts
    rules:
      - alert: HighErrorRate
        expr: rate(model_errors_total[5m]) > 0.01
        for: 2m
        labels: { severity: critical }
        annotations:
          summary: "模型错误率超过 1%"

      - alert: FrequentFallback
        expr: rate(model_fallback_total[5m]) > 5
        for: 1m
        labels: { severity: warning }
        annotations:
          summary: "连续 5 次降级，请检查主模型状态"

      - alert: GPUMemoryPressure
        expr: model_gpu_utilization > 0.95
        for: 5m
        labels: { severity: warning }
        annotations:
          summary: "GPU 利用率持续超过 95%"

      - alert: APICostSpike
        expr: model_cost_total > daily_budget * 1.2
        labels: { severity: warning }
        annotations:
          summary: "API 日费用超出预算 120%"
```

### 6.4 集成方式

无需额外搭建 Prometheus 服务器——LiteKnow 可以直接在 Java 后端暴露 `/actuator/prometheus` 端点（Spring Boot Actuator 原生支持），在 ai-service 暴露 `/metrics` 端点（Prometheus Python Client），配合现有 Grafana 实例即可搭建完整监控看板。

---

## 7. 延迟数据（补充量化）

### 7.1 分场景延迟基准

以下数据基于典型企业知识库场景（文档库 500 篇，单次 RAG 检索 + LLM 生成 512 Token）：

| 模型类型 | 引擎 | 场景 | P50 首 Token | P99 首 Token | 端到端 |
|---------|------|------|-------------|-------------|-------|
| 本地 | vLLM Qwen2.5-14B Q4 | 常驻，稳态 | **80ms** | **200ms** | **1.8s** |
| 本地 | vLLM Qwen2.5-72B Q4 (A100) | 常驻，稳态 | **150ms** | **350ms** | **2.5s** |
| 本地 | Ollama Qwen2.5-14B Q4 | 按需加载（冷） | **2-5s** | **8s** | **6-10s** |
| 本地 | Ollama Qwen2.5-14B Q4 | 已预热（保持 5min 内） | **120ms** | **300ms** | **2s** |
| API | DeepSeek V3 | 国内节点 | **0.5-1s** | **2s** | **2.5-3.5s** |
| API | GPT-4o | 境外节点 | **1-2s** | **5s** | **3-6s** |

### 7.2 延迟构成分解（以本地 vLLM + RAG 为例）

```
用户问题 → RAG 检索 (300ms)
         → Prompt 拼接 (10ms)
         → LLM 首 Token (100ms)   ← 模型推理延迟
         → LLM 剩余生成 (1400ms)
         → 后处理 (10ms)
         → 返回 (0ms)
         = 总计: ~1.8s
```

### 7.3 关键结论

- **vLLM 常驻引擎的延迟完全可以媲美 API**（甚至更优，因为省去网络开销）
- **Ollama 的延迟问题主要在于冷启动**，预热后与 vLLM 差距不大
- **RAG 检索时间（300-500ms）在端到端延迟中占比约 20-30%**，优化检索效率同样重要
- **API 模型的延迟瓶颈在网络**，选择国内节点（DeepSeek/智谱）能显著降低延迟

---

## 8. 模型能力量化评估

### 8.1 不要凭经验决策——用数据说话

"本地模型够不够用"不应依赖经验判断，而应基于企业内部真实数据的基准测试。

### 8.2 推荐评估方法论

```
Step 1: 构建标注数据集（企业内部场景）
  - 从实际知识库抽取 200 条典型问题
  - 人工标注正确答案（Oracle 标注）
  - 覆盖：事实问答 / 推理 / 摘要 / 代码生成

Step 2: 用不同模型生成答案
  - 候选模型各跑一轮，保持 prompt、温度等参数一致
  - 记录：准确率 / F1 / 延迟 / 成本

Step 3: 对比决策
  - 准确率差距 < 5% → 用成本更低的（通常本地更优）
  - 准确率差距 > 10% → 用能力更强的（通常 API）
  - 5-10% → 权衡成本和体验，灰度测试（见第 9 节）
```

### 8.3 典型场景评估示例

| 任务 | 评估指标 | Qwen2.5-14B (本地) | DeepSeek V3 (API) | GPT-4o (API) |
|------|---------|-------------------|-------------------|-------------|
| 合同实体抽取 | F1 | 92.3% | 94.1% | 95.2% |
| 技术文档 QA | Accuracy | 88.5% | 91.2% | 92.0% |
| 开放式问答 | 人工评分 (1-5) | 3.8 | 4.3 | 4.5 |
| 代码生成 | Pass@1 | 65% | 78% | 82% |
| 摘要生成 | ROUGE-L | 42.1 | 45.3 | 46.8 |

> 上表数据为示例，实际差距取决于企业内部数据分布。**强烈建议用自己的数据跑一轮评估**。

### 8.4 评估工具嵌入

将评估流程集成到 LiteKnow 中：
- 模型管理页增加"基准测试"按钮 → 自动用内置测试集跑分
- 输出 PDF 报告：准确率对比 / 延迟对比 / 成本对比
- 辅助决策：系统自动推荐最优选择

---

## 9. 模型灰度发布与 A/B 实验（Phase 5 新增）

### 9.1 为什么需要灰度发布

企业场景中，模型升级可能引入未知风险：
- 新版本模型可能在某些场景下效果倒退（如 Qwen2.5-14B v1 → v2）
- API 模型切换（如从 DeepSeek V2 升级到 V3）可能改变回答风格
- 全量切换风险高，无法回滚

### 9.2 灰度分流架构

```
                   ┌─────────────────────┐
                   │    ModelGateway      │
                   │  模型路由网关          │
                   └──────────┬──────────┘
                              │
                          分流规则
                   ┌─────────┴─────────┐
                   │                   │
            ┌──────┴──────┐    ┌──────┴──────┐
            │  v1 (90%)   │    │  v2 (10%)   │
            │ Qwen14B-v1  │    │ Qwen14B-v2  │
            │ 控制组       │    │ 实验组       │
            └─────────────┘    └──────┬──────┘
                                      │
                               ┌──────┴──────┐
                               │  效果对比    │
                               │ 准确率 / 延迟│
                               │ / 成本 / 反馈│
                               └─────────────┘
```

### 9.3 分流策略

| 策略 | 适用场景 | 实现方式 |
|------|---------|---------|
| **随机百分比** | 模型版本升级 A/B 测试 | `hash(user_id) % 100 < weight` |
| **按用户组** | 内测用户先用新模型 | 用户表增加 `model_experiment_group` 字段 |
| **按知识库** | 特定知识库测试新模型 | 知识库绑定的模型 ID（Phase 1 已实现） |
| **按请求来源** | 不同客户端分配不同模型 | 请求头解析 `X-Client-Version` |

### 9.4 效果对比维度

灰度期间自动采集以下数据，比对实验组 vs 控制组：

| 指标 | 数据来源 | 对比方式 |
|------|---------|---------|
| 用户满意度（点赞/点踩） | 对话反馈按钮 | 实验组 vs 控制组 |
| 回答准确率 | 人工抽检 / 自动评估 | N 天后对比 |
| P50/P99 延迟 | LLM 调用耗时埋点 | 实时看板 |
| 单次成本 | Token 计数 × 单价 | 实时看板 |
| 降级次数 | L3 路由统计 | 实时看板 |

### 9.5 自动上线/回滚策略

```
监控实验组的 5 个关键指标，与基准线对比：

if 实验组准确率 >= 控制组 - 1%（非劣效）:
   自动扩大灰度比例: 10% → 30% → 60% → 100%（每阶段观察 24h）
else:
   自动回滚: 实验组流量切回控制组
   # 告警通知运维: "Qwen14B-v2 效果显著劣于 v1，已自动回滚"
```

### 9.6 灰度发布管理界面（未来前端）

```
[模型灰度发布]
┌──────────────────────────────────────────┐
│ 当前默认模型: Qwen2.5-14B v1            │
├──────────────────────────────────────────┤
│  实验模型  │  权重  │  指标对比  │  操作  │
│───────────│───────│──────────│───────│
│  v2       │  10%  │  查看     │ 停止  │
│  DeepSeek │  5%   │  查看     │ 停止  │
├───────────┴───────┴──────────┴───────┤
│ [+ 创建新实验]                       │
└──────────────────────────────────────────┘
```

---

## 10. 落地实现方案 — ModelGateway 模型路由网关

### 10.1 为什么需要 ModelGateway

当前 `rag_factory.get_llm_engine()` 是所有 LLM 调用的唯一入口，但它存在四个问题：

| 问题 | 表现 |
|------|------|
| **命名误导** | `rag_factory` 是 RAG 工厂，却承担了全局 LLM 获取职责 |
| **职责耦合** | `EngineManager` 既管引擎生命周期又管路由降级，两个职责绑在一起 |
| **无法按模型 ID 获取** | 只能拿默认模型，评测场景需要按模型 ID 创建独立引擎 |
| **微调被排除在外** | fine-tune 模块绕过 InferenceEngine，直接使用 ModelManager（Transformers 原生） |

**目标**：引入 `ModelGateway` 作为统一的路由层，各功能模块按需获取 LLM 引擎，互不干扰。

### 10.2 目标架构

```
┌──────────────────────────────────────────────────────────────┐
│                        ModelGateway                          │
│                       模型路由网关                             │
│                                                              │
│  get_default_engine() → 按路由策略返回默认引擎（RAG 用）        │
│  get_engine(config)   → 按配置创建临时引擎（评测用）            │
│  generate()           → 带降级的统一生成入口                   │
│                                                              │
│  内部:                                                       │
│   ├─ L1 灰度分流 → 按权重分配                                │
│   ├─ L2 降级链 → 依次尝试引擎链中的引擎                       │
│   ├─ L3 兜底 → fallback_engine                               │
│   └─ 指标采集 → 每次路由记录延迟/错误/降级                     │
└──────────────────────────────┬───────────────────────────────┘
                               │
               ┌───────────────┼───────────────┐
               ▼               ▼               ▼
        ┌─────────────┐ ┌─────────────┐ ┌─────────────┐
        │ EngineMgr   │ │ ModelMgr    │ │ 临时引擎    │
        │ DB 配置驱动  │ │ Transformers│ │ 按需创建    │
        │ API/Ollama  │ │ 微调用       │ │ 评测使用    │
        │ vLLM 引擎链  │ │ LoRA 加载   │ │ 用完即弃    │
        └─────────────┘ └─────────────┘ └─────────────┘
```

### 10.3 各功能模块的获取方式

```python
# === RAG 问答（通过 rag_factory 间接调用） ===
rag_factory.get_llm_engine()
    → model_gateway.get_default_engine()
    → engine_manager.get_engine()  # 返回第一个就绪的引擎（带降级）

# === LLM 评测（新功能） ===
model_gateway.get_engine_by_id("qwen2.5-14b")
    → 从 DB 拉取模型配置 → 创建临时引擎（不加入引擎链，评测完释放）

# === 模型微调 ===
# 不变，继续直接使用 ModelManager（Transformers 原生接口）
model_manager.chat()
model_manager.load_adapter()
model_manager.current_model.compute_ppl()
```

`rag_factory.get_llm_engine()` 的调用方（RAG service、test 等）**完全不需要修改**。

### 10.4 核心文件说明

#### 新增文件

**`ai-service/app/models/gateway.py`** — ModelGateway 类

```python
class ModelGateway:
    """统一 LLM 路由网关"""

    def __init__(self):
        self._engine_manager = EngineManager()
        self._fetcher: Optional[ModelConfigFetcher] = None

    def init(self, backend_url: str):
        """在 main.py 启动时调用"""

    def get_default_engine(self) -> Optional[InferenceEngine]:
        """按路由策略返回默认引擎（RAG 用）"""

    def generate(self, prompt: str, **kwargs) -> tuple[str, str, int]:
        """带降级的统一生成入口（返回 text, engine_id, fallback_count）"""

    def get_engine(self, config: ModelConfig) -> Optional[InferenceEngine]:
        """按配置创建临时引擎（评测用，不加入引擎链）"""

    def reload(self) -> bool:
        """热加载配置（委托 EngineManager）"""

    def get_metrics(self) -> dict:
        """返回指标摘要"""
```

#### 需修改的文件

| 文件 | 修改内容 |
|------|---------|
| `engine_manager.py` | 简化为引擎生命周期管理，路由/降级逻辑上提到 gateway |
| `model_config_fetcher.py` | 新增 `fetch_all()` 拉取所有启用模型，新增 `fetch_by_id(id)` 拉取指定模型配置 |
| `rag/factory.py` | `get_llm_engine()` 内部改为委托 `model_gateway.get_default_engine()` |
| `main.py` | 初始化 ModelGateway 替代直接初始化 EngineManager |
| `router.py` | `reload`/`stats` 接口通过 gateway 暴露；新增 `GET /metrics`、`GET /gateway/metrics` |
| `ModelConfigController.java` | 新增 `GET /api/model/active-configs` 返回有序模型列表；新增 `GET /api/model/{id}/config` 返回指定模型配置 |

### 10.5 向后兼容性

| 现有代码 | 改造后 | 是否兼容 |
|---------|--------|---------|
| `engine_manager.get_engine()` | → `model_gateway.get_default_engine()` | 向后兼容，方法保留但标记为内部 |
| `engine_manager.reload()` | → `model_gateway.reload()` | 委托 |
| `rag_factory.get_llm_engine()` | 内部委托 `model_gateway` | **对调用方透明** |
| `model_manager.chat()` | 不变 | 无影响 |
| `model_manager.load_adapter()` | 不变 | 无影响 |
| `GET /api/models/reload` | 不变 | 内部改为 `model_gateway.reload()` |

### 10.6 变更文件清单

| Phase | 文件 | 变更类型 |
|-------|------|---------|
| 0 | `ai-service/app/models/gateway.py` | **新建** |
| 0 | `ai-service/app/models/engine_manager.py` | 修改（简化职责） |
| 0 | `ai-service/app/rag/factory.py` | 修改（委托 gateway） |
| 0 | `ai-service/app/main.py` | 修改（初始化 gateway） |
| 0 | `ai-service/app/models/router.py` | 修改（reload/stats 委托 gateway） |
| 1 | `backend/.../ModelConfigController.java` | 新增 `GET /active-configs` |
| 1 | `ai-service/app/models/model_config_fetcher.py` | 修改（+fetch_all） |
| 2 | `ai-service/app/models/gateway.py` | 增强（+get_engine_by_id） |
| 2 | `ai-service/app/models/model_config_fetcher.py` | 修改（+fetch_by_id） |
| 3 | `ai-service/app/models/gateway.py` | 增强（+metrics） |
| 3 | `ai-service/app/rag/factory.py` | 修改（generate 走 gateway） |
| 4 | `backend/.../ModelConfigController.java` | 新增实验权重 CRUD |
| 4 | `backend/.../AiModelConfig.java` | 修改（+experimentWeight） |
| 4 | `backend/.../db/migration/` | SQL 迁移 |

### 10.7 预期目录结构

```
ai-service/app/models/
├── __init__.py          # 导出 model_gateway 单例
├── gateway.py           # [NEW] ModelGateway 路由网关
├── engine_manager.py    # [简化] 引擎生命周期管理
├── model_manager.py     # [不变] Transformers 模型管理器
├── model_config_fetcher.py  # [增强] 配置拉取
├── router.py            # [修改] API 路由
└── hardware_detector.py # [不变] 硬件检测
```

### 10.8 分阶段实施

#### Phase 0: ModelGateway 核心（2 天）

**目标**：建立 gateway 层，RAG 功能不受影响。

**Step 1** — 新建 `gateway.py`，实现核心类 `ModelGateway`
- `init()`、`get_default_engine()`、`reload()`
- 委托 `EngineManager` 做实际工作

**Step 2** — 简化 `engine_manager.py`
- 移除对外暴露的 `get_engine()`（改为内部方法）
- `generate_with_fallback()` 作为核心方法保留
- 引擎链管理逻辑保留不变

**Step 3** — 修改 `rag/factory.py`
```python
# 修改前
from app.models.engine_manager import engine_manager
def get_llm_engine(self):
    engine = engine_manager.get_engine()
    ...

# 修改后
from app.models.gateway import model_gateway
def get_llm_engine(self):
    engine = model_gateway.get_default_engine()
    ...
```

**Step 4** — 修改 `main.py`
```python
# 修改前
from app.models.engine_manager import engine_manager
engine_manager.init(settings.BACKEND_API_URL)

# 修改后
from app.models.gateway import model_gateway
model_gateway.init(settings.BACKEND_API_URL)
```

**Step 5** — 更新 `router.py`
- `reload` 接口改为 `model_gateway.reload()`
- `reload/status` 改为 `model_gateway.get_status()`

**验证**：RAG 问答功能正常，`rag_factory.get_llm_engine()` 返回可用引擎。

---

#### Phase 1: 降级链（1 天）

**Step 1** — 后端 `ModelConfigController.java` 新增接口
```java
@GetMapping("/active-configs")
public Result<List<ActiveModelConfigVO>> getActiveConfigs() {
    // 返回所有 enabled=true 的模型，按优先级排序
}
```

**Step 2** — `model_config_fetcher.py` 新增 `fetch_all()`

**Step 3** — `engine_manager.py` 引擎链构建改为使用 `fetch_all()`
- 多个启用模型 → 构建引擎链
- `generate_with_fallback()` 依次尝试

**验证**：
1. 同时启用模型 A（本地）和模型 B（API）
2. RAG 调用使用模型 A
3. 停掉模型 A → 自动降级到模型 B
4. 日志显示降级事件

---

#### Phase 2: 按 ID 获取引擎（2 天）

**Step 1** — `model_config_fetcher.py` 新增 `fetch_by_id(model_id)`
```python
def fetch_by_id(self, model_id: str) -> Optional[ModelConfig]:
    url = f"{self._backend_url}/api/model/{model_id}/config"
    ...
```

**Step 2** — `ModelGateway.get_engine_by_id(model_id)`
```python
def get_engine_by_id(self, model_id: str) -> Optional[InferenceEngine]:
    config = self._fetcher.fetch_by_id(model_id)
    if config is None:
        return None
    engine = self._engine_manager.build_engine(config)
    return engine  # 不加入引擎链，调用方用完自行释放
```

**验证**：调用 `model_gateway.get_engine_by_id("qwen2.5-7b")` 返回正确引擎，可调用 `generate()`。

---

#### Phase 3: 指标采集（1 天）

**Step 1** — `ModelGateway.generate()` 内置指标采集
```python
def generate(self, prompt, **kwargs):
    t0 = time.time()
    fallback_count = 0
    try:
        text, engine_id, fallback_count = self._engine_manager.generate_with_fallback(...)
        latency_ms = (time.time() - t0) * 1000
        self._record_metrics(engine_id, latency_ms, len(text), False, fallback_count)
        return text
    except Exception as e:
        self._record_metrics("unknown", 0, 0, True, 0)
        raise
```

**Step 2** — `router.py` 新增 `GET /api/models/gateway/metrics`
```python
@router.get("/gateway/metrics")
async def get_metrics():
    return {"success": True, "data": model_gateway.get_metrics()}
```

**Step 3** — `rag/factory.py` 中的 RAG 调用改为走 `model_gateway.generate()`

**验证**：连续调用后 `GET /gateway/metrics` 返回延迟分位数、错误计数、降级次数。

---

#### Phase 4: 灰度发布（2 天）

**Step 1** — 后端 `AiModelConfig` 增加 `experiment_weight` 字段
```sql
ALTER TABLE ai_model_config ADD COLUMN experiment_weight INT DEFAULT 0;
```

**Step 2** — `ModelGateway.get_default_engine()` 增加分流逻辑
```python
def get_default_engine(self):
    configs = self._fetcher.fetch_all()
    experiment_configs = [c for c in configs if c.get("experimentWeight", 0) > 0]

    if experiment_configs:
        r = random.randint(1, 100)
        cumulative = 0
        for config in experiment_configs:
            cumulative += config.get("experimentWeight", 0)
            if r <= cumulative:
                engine = self._engine_manager.build_engine(config)
                if engine and engine.is_ready():
                    return engine

    # 默认路由
    return self._engine_manager.get_engine()
```

**验证**：
1. 为两个模型设置实验权重（70% vs 30%）
2. 连续调用 1000 次 RAG
3. 分流比例接近 70:30

---

### 实施时间线

```
Phase 0 ─── 2 天 (ModelGateway 核心 + EngineManager 简化)
Phase 1 ─── 1 天 (降级链)
Phase 2 ─── 2 天 (按 ID 获取引擎 — LLM 评测用)
Phase 3 ─── 1 天 (指标采集)
Phase 4 ─── 2 天 (灰度发布)
          ───────────────
合计:     8 天开发
```

---

## 11. 总结

| 场景 | 推荐方案 | 立即可用 | 需开发 |
|------|---------|---------|--------|
| PoC / 试用 | API (DeepSeek) + 本地兜底 | ✅ 手动切换默认模型 | Phase 1 |
| 小型企业（<100人） | API 主 + 本地敏感数据隔离 | ✅ 手动切换 | Phase 1-2 |
| 中型企业（100-1000人） | 本地主 + API 兜底 | ⚠️ 需硬件 | Phase 1-4 |
| 大型企业（>1000人） | 全本地 + 多模型集群 + 灰度发布 | ❌ 需完整方案 | Phase 1-5 |
| 涉密单位 | 全本地 + 物理隔离 | ❌ 需硬件+安全审查 | Phase 1-2 |

**核心原则**：用数据决策，而非凭经验。建立基准测试集 → 量化对比准确率和成本 → 按知识库差异化配置 → 灰度验证后全量上线 → 持续监控和告警。
