# LiteKnow ModelGateway 架构改造方案

## 1. 背景与问题

### 1.1 当前架构

```
rag_factory.get_llm_engine()
    → engine_manager.get_engine()
        → 单引擎（全部请求共用）
```

所有 LLM 调用都通过 `rag_factory`，但它实际只服务 RAG 场景。

### 1.2 问题

| 问题 | 表现 |
|------|------|
| **命名误导** | `rag_factory` 却承担了全局 LLM 获取职责 |
| **职责耦合** | `EngineManager` 既管引擎生命周期又管路由降级 |
| **无法按需获取** | 只能拿默认模型，无法按模型 ID 获取引擎（评测需要） |
| **微调被排除在外** | fine-tune 模块直接绕过，使用 `model_manager`（Transformers 原生） |
| **无统一观测** | 各模块各自调用，没有集中的指标采集点 |

### 1.3 目标

引入 `ModelGateway` 作为统一的路由层，各功能模块按需获取 LLM，互不干扰。

---

## 2. 目标架构

### 2.1 分层结构

```
┌──────────────────────────────────────────────────────────────┐
│                        ModelGateway                          │
│                       模型路由网关                             │
│                                                              │
│  get_default_engine()  → 按路由策略返回默认引擎（RAG）         │
│  get_engine(config)    → 按配置创建临时引擎（评测）             │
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

### 2.2 各功能模块的获取方式

```python
# === RAG（通过 rag_factory 间接调用） ===
rag_factory.get_llm_engine()
    → model_gateway.get_default_engine()
    → engine_manager.get_engine()  # 返回第一个就绪的引擎（带降级）

# === LLM 评测（新功能） ===
model_gateway.get_engine_by_id("qwen2.5-14b")
    → 从 DB 拉取模型配置 → 创建临时引擎（不加入引擎链，评测完释放）

# === 模型微调 ===
# 不变，继续直接使用 model_manager（Transformers 原生接口）
model_manager.chat()
model_manager.load_adapter()
model_manager.current_model.compute_ppl()
```

---

## 3. 核心文件说明

### 3.1 新增文件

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
        """带降级的统一生成入口"""
        # 返回 (text, engine_id, fallback_count)

    def get_engine(self, config: ModelConfig) -> Optional[InferenceEngine]:
        """按配置创建临时引擎（评测用，不加入引擎链）"""

    def reload(self) -> bool:
        """热加载配置（委托 EngineManager）"""

    def get_metrics(self) -> dict:
        """返回指标摘要"""
```

### 3.2 需修改的文件

| 文件 | 修改内容 |
|------|---------|
| `engine_manager.py` | 简化为引擎生命周期管理，路由/降级逻辑上提到 gateway |
| `model_config_fetcher.py` | 新增 `fetch_all()` 拉取所有启用模型，新增 `fetch_by_id(id)` 拉取指定模型 |
| `rag/factory.py` | `get_llm_engine()` 内部改为委托 `model_gateway.get_default_engine()` |
| `main.py` | 初始化 ModelGateway 替代直接初始化 EngineManager |
| `router.py` | `reload`/`stats` 接口通过 gateway 暴露；新增 `GET /metrics`、`GET /engine/stats` |
| `ModelConfigController.java` | 新增 `GET /api/model/active-configs` 返回有序模型列表 |

---

## 4. 实施阶段

### Phase 0: ModelGateway 核心（2 天）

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

### Phase 1: 降级链（1 天）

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

### Phase 2: 按 ID 获取引擎（2 天）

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

### Phase 3: 指标采集（1 天）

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

**Step 3** — `rag/factory.py` 中的 `get_llm_engine()` 调用改为走 `model_gateway.generate()`

**验证**：连续调用后 `GET /gateway/metrics` 返回延迟分位数、错误计数、降级次数。

---

### Phase 4: 灰度发布（2 天）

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

## 5. 与现有代码的兼容性

| 现有代码 | 改造后 | 是否兼容 |
|---------|--------|---------|
| `engine_manager.get_engine()` | → `model_gateway.get_default_engine()` | 向后兼容，方法保留但标记为内部 |
| `engine_manager.reload()` | → `model_gateway.reload()` | 委托 |
| `rag_factory.get_llm_engine()` | 内部委托 `model_gateway` | **对调用方透明** |
| `model_manager.chat()` | 不变 | 无影响 |
| `model_manager.load_adapter()` | 不变 | 无影响 |
| `GET /api/models/reload` | 不变 | 内部改为 `model_gateway.reload()` |

`rag_factory.get_llm_engine()` 的调用方（RAG service、test）**完全不需要修改**。

---

## 6. 变更文件清单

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

---

## 7. 文件命名规范

整个改造涉及的核心模块集中在新目录：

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
