# 本地 LLM 模型一键下载与安装方案

## 1. 整体架构

### 现状缺口

```
Frontend (已有) → Java Backend (已有) → ??? → AI Service (缺失)
                                                ├─ 下载端点缺失
                                                ├─ 硬件检测缺失
                                                ├─ 模型推荐缺失
                                                └─ Ollama/vLLM 安装缺失
```

### 改造后数据流

模型下载任务复用系统中已有的**统一任务模块**（与文档解析任务同级别）：

```
用户点"一键下载"
  → 前置检查:
     1. AiServiceClient.detectHardware() → 检测 GPU/CPU/RAM/OS/Arch
     2. 若 Ollama 未安装 → 引导安装
     3. 前端展示推荐模型列表（带硬件匹配标签）
  → 用户选择模型 → 点击下载
    → Java Backend 创建 model_download_job 记录 (status=pending)
    → ModelDownloadWorker @Scheduled 轮询到待处理任务
      → AiServiceClient.startModelDownload(taskId, modelId, callbackUrl)
        → AI Service POST /api/model/download
          → 后台执行:
            ┌─ Ollama 路径: ollama pull qwen2:7b (流式进度)
            └─ HuggingFace 路径: huggingface-cli download
          → 回调 Java Backend: POST /api/callback/model-download
            → 更新 model_download_job.progress / status
    → 下载完成 → 自动创建 ai_model_config 记录
    → 自动 POST /api/models/reload 使新模型生效

前端侧:
  ┌─ 下载页: 展示硬件信息 + 推荐模型列表 + 下载按钮
  └─ 任务页: 统一查看所有任务进度（文档解析 + 模型下载）
```

### 引擎选择矩阵

| 引擎 | Linux | Windows | macOS | x86 | ARM | NVIDIA GPU | AMD GPU | Apple Silicon | CPU Only |
|------|-------|---------|-------|-----|-----|-----------|---------|--------------|----------|
| Ollama | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| vLLM | ✅ | ❌ | ❌ | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ |

**结论：Ollama 作为主引擎，vLLM 作为 Linux+NVIDIA 高性能备选。**

---

## 2. 数据库表

**参照 `kb_document_job` 表结构，新建 `model_download_job` 表。**

```sql
-- MySQL
CREATE TABLE IF NOT EXISTS `model_download_job` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT,
    `model_id`        VARCHAR(64)  NOT NULL COMMENT '模型标识 (如 qwen2.5-7b-ollama)',
    `model_name`      VARCHAR(128) NOT NULL COMMENT '模型显示名称',
    `engine`          VARCHAR(32)  NOT NULL DEFAULT 'ollama' COMMENT '引擎类型: ollama / vllm / direct',
    `pull_name`       VARCHAR(128) NOT NULL COMMENT 'Ollama pull 名称或 HuggingFace repo_id',
    `status`          VARCHAR(20)  NOT NULL DEFAULT 'pending' COMMENT 'pending/running/completed/failed',
    `progress`        INT          NOT NULL DEFAULT 0 COMMENT '0-100',
    `current_step`    VARCHAR(200) DEFAULT '' COMMENT '当前步骤描述',
    `error_message`   TEXT         COMMENT '错误信息',
    `retry_count`     INT          NOT NULL DEFAULT 0,
    `max_retries`     INT          NOT NULL DEFAULT 3,
    `created_by`      BIGINT       DEFAULT NULL,
    `created_at`      DATETIME     DEFAULT CURRENT_TIMESTAMP,
    `updated_at`      DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    INDEX `idx_status` (`status`)
);
```

```sql
-- SQLite
CREATE TABLE IF NOT EXISTS `model_download_job` (
    `id`              INTEGER      PRIMARY KEY AUTOINCREMENT,
    `model_id`        TEXT         NOT NULL,
    `model_name`      TEXT         NOT NULL,
    `engine`          TEXT         NOT NULL DEFAULT 'ollama',
    `pull_name`       TEXT         NOT NULL,
    `status`          TEXT         NOT NULL DEFAULT 'pending',
    `progress`        INTEGER      NOT NULL DEFAULT 0,
    `current_step`    TEXT         DEFAULT '',
    `error_message`   TEXT,
    `retry_count`     INTEGER      NOT NULL DEFAULT 0,
    `max_retries`     INTEGER      NOT NULL DEFAULT 3,
    `created_by`      INTEGER      DEFAULT NULL,
    `created_at`      DATETIME     DEFAULT CURRENT_TIMESTAMP,
    `updated_at`      DATETIME     DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS `idx_model_download_status` ON `model_download_job` (`status`);
```

---

## 3. 后端实体层

### ModelDownloadJob Entity

**新建文件：** `backend/.../model/entity/ModelDownloadJob.java`

```java
@Data
@TableName("model_download_job")
public class ModelDownloadJob {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private String modelId;       // 模型标识
    private String modelName;     // 显示名称
    private String engine;        // ollama / vllm / direct
    private String pullName;      // pull 名称或 HF repo_id
    private String status;        // pending / running / completed / failed
    private Integer progress;     // 0-100
    private String currentStep;   // 当前步骤描述
    private String errorMessage;

    private Integer retryCount;
    private Integer maxRetries;

    @TableField(fill = FieldFill.INSERT)
    private Long createdBy;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
```

### ModelDownloadJobMapper

**新建文件：** `backend/.../mapper/ModelDownloadJobMapper.java`

```java
@Mapper
public interface ModelDownloadJobMapper extends BaseMapper<ModelDownloadJob> {
}
```

### ModelDownloadJobService

**新建文件：** `backend/.../service/ModelDownloadJobService.java` / `impl/ModelDownloadJobServiceImpl.java`

参照 `DocumentJobService` 的完整模式：
- `createJob(modelId, modelName, engine, pullName)` → 创建 pending 任务
- `pollPendingJobs(limit)` → 轮询待处理
- `claimJob(jobId)` → 原子抢占 (CAS: `eq(status, "pending")`)
- `updateStatus(jobId, status, progress, errorMessage, currentStep)` → 更新进度
- `updateProgress(jobId, progress, currentStep)` → 实时进度
- `retryIfPossible(jobId)` → 重试（检查 retryCount < maxRetries）
- `findTimedOutProcessingJobs(timeoutMinutes)` → 超时恢复
- `manualRetry(jobId)` → 用户手动重试

### AiServiceClient 补充方法

**修改文件：** `AiServiceClient.java`

```java
/**
 * 启动模型下载（AI Service 异步执行）
 */
public ModelDownloadResult startModelDownload(Long jobId, String modelId,
                                               String engine, String pullName,
                                               String callbackUrl) {
    // POST /api/model/download
    // body: { jobId, modelId, engine, pullName, callbackUrl }
    // 返回: { status: "accepted", taskId: "..." }
}

/**
 * 主动查询下载状态
 */
public Map<String, Object> getModelDownloadStatus(String taskId) {
    // GET /api/model/download/status/{taskId}
}
```

---

## 4. ModelDownloadWorker（任务调度器）

**新建文件：** `backend/.../service/worker/ModelDownloadWorker.java`

完全参照 `DocumentProcessingWorker` 的模式：

```java
@Component
@Slf4j
public class ModelDownloadWorker {

    private final ModelDownloadJobService jobService;
    private final AiServiceClient aiServiceClient;
    private final ThreadPoolTaskExecutor executor;

    // @PostConstruct 恢复启动时卡住的 running 任务
    @PostConstruct
    public void recoverStuckJobsOnStartup() {
        List<ModelDownloadJob> stuck = jobService.findTimedOutProcessingJobs(5);
        for (ModelDownloadJob job : stuck) {
            jobService.updateStatus(job.getId(), "failed", job.getProgress(),
                    "服务重启中断，请重试", "");
        }
    }

    // @Scheduled 每 5s 轮询待处理任务
    @Scheduled(fixedDelayString = "${ailite.job.poll-interval-ms:5000}")
    public void processPendingJobs() {
        List<ModelDownloadJob> pending = jobService.pollPendingJobs(3);
        for (ModelDownloadJob job : pending) {
            executor.submit(() -> processJob(job));
        }
    }

    private void processJob(ModelDownloadJob job) {
        // 1. claimJob (CAS 抢锁)
        boolean claimed = jobService.claimJob(job.getId());
        if (!claimed) return;

        try {
            // 2. 提交给 AI Service 异步下载
            String callbackUrl = callbackBaseUrl + "/callback/model-download";
            aiServiceClient.startModelDownload(
                job.getId(), job.getModelId(),
                job.getEngine(), job.getPullName(),
                callbackUrl
            );
        } catch (Exception e) {
            jobService.updateStatus(job.getId(), "failed", job.getProgress(),
                    e.getMessage(), "");
        }
    }

    // @Scheduled 每 60s 检测超时
    @Scheduled(fixedDelay = 60000)
    public void recoverTimedOutJobs() {
        List<ModelDownloadJob> timedOut = jobService.findTimedOutProcessingJobs(30);
        for (ModelDownloadJob job : timedOut) {
            jobService.updateStatus(job.getId(), "failed", job.getProgress(),
                    "下载超时", "");
        }
    }
}
```

### 回调端点

**修改文件：** `DocumentParseCallbackController.java` → 新增模型下载回调：

```java
@PostMapping("/callback/model-download")
public ResponseEntity<Map<String, String>> handleModelDownloadCallback(
        @RequestBody Map<String, Object> body) {
    Long jobId = Long.valueOf(body.get("jobId").toString());
    int progress = ((Number) body.get("progress")).intValue();
    String step = (String) body.getOrDefault("currentStep", "");
    String status = (String) body.getOrDefault("status", "running");
    String error = (String) body.getOrDefault("error", "");

    if ("completed".equals(status)) {
        jobService.updateStatus(jobId, "completed", 100, null, "下载完成");
        // 自动创建模型配置 + reload
        afterDownloadComplete(jobId);
    } else if ("failed".equals(status)) {
        jobService.updateStatus(jobId, "failed", progress, error, step);
    } else {
        jobService.updateProgress(jobId, progress, step);
    }

    return ResponseEntity.ok(Map.of("status", "ok"));
}
```

### 下载完成后的自动处理

```java
private void afterDownloadComplete(Long jobId) {
    ModelDownloadJob job = jobService.getById(jobId);
    if (job == null) return;

    // 1. 自动创建 ai_model_config 记录
    ModelCreateDTO dto = new ModelCreateDTO(
        job.getModelName(),           // name
        "local",                      // type（本地模型）
        "ollama",                     // provider
        null,                         // apiKey
        "http://localhost:11434",     // apiEndpoint
        job.getPullName(),            // modelName（Ollama用 pull_name）
        null, null, false, 4096, 0.7, 0, ""
    );
    // 调用 ModelConfigController.createModel 或直接 mapper.insert

    // 2. 通知 ai-service reload
    aiServiceClient.reloadModelEngine();

    log.info("模型下载完成并自动配置: jobId={}, modelName={}", jobId, job.getModelName());
}
```

---

## 5. 集成到统一任务模块

**修改文件：** `TaskController.java`

在 `TaskController` 中增加 `model_download` 类型处理：

```java
// list 方法中
if ("model_download".equals(type)) {
    List<ModelDownloadJob> jobs = modelDownloadJobMapper.selectList(wrapper);
    return jobs.stream().map(job -> toTaskVO(job)).toList();
}

// stats 方法中
// 增加 model_download 的统计

// retry 中
case "model_download" -> modelDownloadJobService.manualRetry(Long.valueOf(id));

// cancel 中
case "model_download" -> modelDownloadJobService.updateStatus(
    Long.valueOf(id), "stopped", 0, "用户取消", "");

// delete 中
case "model_download" -> modelDownloadJobMapper.deleteById(Long.valueOf(id));

// toTaskVO 转换
private TaskVO toTaskVO(ModelDownloadJob job) {
    return new TaskVO(
        job.getId().toString(),
        "model_download",
        "模型下载",
        job.getModelName(),
        job.getStatus(),
        job.getProgress(),
        job.getCurrentStep(),
        job.getErrorMessage(),
        job.getCreatedAt() != null ? job.getCreatedAt().toString() : "",
        job.getUpdatedAt() != null ? job.getUpdatedAt().toString() : "",
        null  // documentName 不适用
    );
}
```

---

## 6. HardwareDetector 模块（不变）

**新建文件：** `ai-service/app/models/hardware_detector.py`

### 检测项

```python
@dataclass
class HardwareInfo:
    os_type: str           # linux / windows / darwin
    arch: str              # x86_64 / aarch64 / arm64
    cpu_cores: int
    cpu_model: str
    total_ram_gb: float
    available_ram_gb: float
    disk_free_gb: float

    has_nvidia_gpu: bool
    nvidia_driver_version: str
    gpu_count: int
    gpus: List[GPUInfo]

    has_apple_silicon: bool
    has_amd_gpu: bool
    rocm_available: bool

@dataclass
class GPUInfo:
    index: int
    name: str
    vram_total_gb: float
    vram_free_gb: float
    compute_capability: str
```

### 实现方式

| 检测项 | 方法 | 依赖 |
|--------|------|------|
| OS/Arch | `platform.system()` / `platform.machine()` | 标准库 |
| CPU 核心 | `os.cpu_count()` | 标准库 |
| CPU 型号 | `/proc/cpuinfo` (Linux) / `wmic` (Windows) | 标准库 |
| 系统 RAM | `psutil.virtual_memory()` | `psutil` |
| 磁盘空间 | `psutil.disk_usage()` | `psutil` |
| NVIDIA GPU | `pynvml` 或 `torch.cuda` | `pynvml` 可选 |
| Apple Silicon | `platform.machine()` == "arm64" | 标准库 |
| AMD GPU/ROCm | `os.path.exists("/opt/rocm")` | 标准库 |

所有依赖均为可选，try/except 降级。

### 典型检测结果

```python
# 消费级 GPU
{"os": "linux", "arch": "x86_64", "ram": 32, "gpu": "RTX 4090", "vram": 24}
  → Ollama + qwen2.5:7b (4bit ~6GB) 或 qwen2.5:14b (4bit ~10GB)

# 纯 CPU
{"os": "windows", "arch": "x86_64", "ram": 16, "gpu": "none"}
  → Ollama + qwen2.5:7b (CPU) 或 llama3.2:3b

# Apple Silicon
{"os": "darwin", "arch": "arm64", "ram": 16, "apple_silicon": true}
  → Ollama + qwen2.5:7b 或 llama3.2:3b
```

---

## 7. 模型推荐引擎

**新建文件：** `ai-service/app/models/model_recommender.py`

### 模型注册表

```python
LOCAL_MODEL_REGISTRY = {
    # ── Ollama 模型（跨平台，推荐首选）──
    "qwen2.5-7b-ollama": {
        "name": "qwen2.5:7b",
        "engine": "ollama",
        "pull_name": "qwen2.5:7b",
        "disk_size": "~4.7GB",
        "ram_required": 8,
        "vram_required": 6,
        "cpu_only": True,
        "description": "阿里通义千问2.5 7B，中文强，适合通用场景",
        "recommended_for": ["通用对话", "知识问答", "内容生成"],
    },
    "qwen2.5-14b-ollama": {
        "name": "qwen2.5:14b",
        "engine": "ollama",
        "pull_name": "qwen2.5:14b",
        "disk_size": "~9GB",
        "ram_required": 16,
        "vram_required": 10,
        "cpu_only": False,
        "description": "通义千问2.5 14B，推理更强",
        "recommended_for": ["复杂推理", "代码生成"],
    },
    "llama3.2-3b-ollama": {
        "name": "llama3.2:3b",
        "engine": "ollama",
        "pull_name": "llama3.2:3b",
        "disk_size": "~2GB",
        "ram_required": 4,
        "vram_required": 3,
        "cpu_only": True,
        "description": "Meta Llama 3.2 3B，轻量高效，适合低配",
        "recommended_for": ["轻量对话", "低配设备"],
    },
    "deepseek-r1-7b-ollama": {
        "name": "deepseek-r1:7b",
        "engine": "ollama",
        "pull_name": "deepseek-r1:7b",
        "disk_size": "~4.5GB",
        "ram_required": 8,
        "vram_required": 6,
        "cpu_only": True,
        "description": "DeepSeek-R1 7B，推理能力强",
        "recommended_for": ["推理", "数学", "编程"],
    },

    # ── vLLM 模型（高性能，仅 Linux+NVIDIA）──
    "qwen2.5-7b-vllm": {
        "name": "Qwen2.5-7B-Instruct",
        "engine": "vllm",
        "hf_id": "Qwen/Qwen2.5-7B-Instruct",
        "disk_size": "~15GB",
        "vram_required": 14,
        "vram_4bit": 6,
        "cpu_only": False,
        "description": "通义千问2.5 7B (全精度)",
        "requires_gpu": True,
    },
}
```

### 推荐算法

```python
def recommend_models(hardware: HardwareInfo) -> List[RecommendedModel]:
    # 引擎可用性过滤
    # 硬件门槛过滤（RAM/VRAM）
    # 按匹配度排序
    pass  # 详细实现见推荐算法章节
```

---

## 8. AI Service 新端点

**修改文件：** `ai-service/app/models/router.py`

### 新增端点

| 端点 | 方法 | 用途 |
|------|------|------|
| `/api/model/download/list` | GET | 可下载模型列表（带硬件适配标记） |
| `/api/model/download` | POST | 启动下载（body: jobId, modelId, engine, pullName, callbackUrl） |
| `/api/model/download/status/{taskId}` | GET | 主动查询下载进度 |
| `/api/model/hardware` | GET | 返回硬件检测信息 |
| `/api/model/recommend` | GET | 返回推荐模型列表（已过滤不可用的） |
| `/api/model/engine/install` | POST | 一键安装推理引擎 |
| `/api/model/engine/status` | GET | 引擎安装状态 |

### 下载实现

```python
# POST /api/model/download — 异步执行, 通过 callbackUrl 回传进度

@router.post("/download")
async def start_download(body: DownloadRequest):
    task_id = str(uuid.uuid4())
    # 启动后台线程:
    thread = threading.Thread(
        target=_do_download,
        args=(task_id, body.engine, body.pullName, body.callbackUrl, body.jobId),
        daemon=True,
    )
    thread.start()
    return {"status": "accepted", "taskId": task_id}

def _do_download(task_id, engine, pull_name, callback_url, job_id):
    if engine == "ollama":
        _pull_ollama_model(task_id, pull_name, callback_url, job_id)
    elif engine == "vllm":
        _download_huggingface(task_id, pull_name, callback_url, job_id)

def _pull_ollama_model(task_id, model_name, callback_url, job_id):
    """Ollama pull 流式下载，通过 callback 回传进度"""
    import httpx
    with httpx.Client() as client:
        with client.stream(
            "POST", f"{OLLAMA_HOST}/api/pull",
            json={"name": model_name, "stream": True},
        ) as resp:
            for line in resp.iter_lines():
                data = json.loads(line)
                progress = _calc_progress(data)
                step = data.get("status", "")
                # 回调 Java 后端更新 job
                httpx.post(callback_url, json={
                    "jobId": job_id,
                    "progress": progress,
                    "currentStep": step,
                    "status": "running",
                })
                if data.get("status") == "success":
                    httpx.post(callback_url, json={
                        "jobId": job_id,
                        "progress": 100,
                        "status": "completed",
                    })
```

---

## 9. 引擎安装模块

**新建文件：** `ai-service/app/models/engine_installer.py`

### Ollama 自动安装

```python
class OllamaInstaller:
    @staticmethod
    def is_installed() -> bool:
        """检测 Ollama 是否已安装"""
        try:
            resp = httpx.get("http://localhost:11434/api/tags", timeout=2)
            return resp.status_code == 200
        except:
            return False

    @staticmethod
    def install(hardware: HardwareInfo, callback_url: str, job_id: int) -> bool:
        """安装 Ollama"""
        # 检测到未安装时，返回安装引导命令
        # 不走自动安装（需要 root），改为"引导模式"
        pass

    @staticmethod
    def get_install_guide(hardware: HardwareInfo) -> str:
        """返回不同平台的安装命令"""
        guides = {
            "linux": "curl -fsSL https://ollama.com/install.sh | sh",
            "windows": "下载 https://ollama.com/download/OllamaSetup.exe 并运行",
            "darwin": "brew install ollama",
        }
        return guides.get(hardware.os_type, "请访问 https://ollama.com 下载")
```

> **设计决策：** Ollama 安装涉及 root 权限（Linux）或 GUI 安装程序（Windows），不适合全自动。采用**引导模式**——检测到未安装时，在前端展示安装命令，用户自行安装后点"检测"按钮确认。

### vLLM 安装检测

```python
class VLLMInstaller:
    @staticmethod
    def can_install(hardware: HardwareInfo) -> bool:
        return (
            hardware.os_type == "linux"
            and hardware.arch == "x86_64"
            and hardware.has_nvidia_gpu
        )

    @staticmethod
    def get_install_guide() -> str:
        return "pip install vllm"
```

---

## 10. 前端补充

### 修改文件

| 文件 | 改动 |
|------|------|
| `frontend/.../api/tasks.ts` | `TaskType` 增加 `'model_download'` |
| `frontend/.../api/models.ts` | 补充硬件检测、推荐接口 |
| `frontend/.../ModelManagementPage.tsx` | 硬件信息展示、推荐标签、引擎安装引导 |
| `frontend/.../TaskManagementPage.tsx` | `TASK_TYPE_CONFIG` 增加 model_download 配置 |

### TaskType 配置

```typescript
// tasks.ts
export type TaskType = 'document_job' | 'finetune' | 'evaluation' | 'model_download' | 'all';

// TaskManagementPage.tsx 的 TASK_TYPE_CONFIG
const TASK_TYPE_CONFIG = {
  document_job:  { label: '文档解析', icon: FileTextIcon, color: 'blue' },
  finetune:      { label: '模型微调', icon: CpuIcon, color: 'purple' },
  evaluation:    { label: '效果评测', icon: BarChartIcon, color: 'green' },
  model_download:{ label: '模型下载', icon: DownloadIcon, color: 'orange' },
};
```

### 下载页 UI 增强

- 顶部展示硬件检测信息（GPU 型号、显存、内存、磁盘）
- 每个模型卡片标注"推荐"、"适合"、"显存不足"等标签
- 首次进入检测 Ollama 是否安装，未安装时展示引导面板

---

## 11. 下载生命周期完整流程

```
用户操作        Java Backend                AI Service                  Ollama/HF
───────        ────────────                ──────────                  ────────

1. 打开下载页
   ← GET /api/model/hardware
   ← GET /api/model/recommend
   ← (展示硬件信息 + 推荐列表)

2. 点击"下载"                                                      
   → POST /model/download/job           (创建 model_download_job, status=pending)
   ← { jobId: 123 }

3. Worker 轮询到任务                                                
   → claimJob(123) ← CAS 抢锁成功                                    
   → AiServiceClient.startDownload()                                 
      → POST /api/model/download                                     
         └─ 后台线程: _do_download()                                  
            ├─ Ollama: POST /api/pull (stream) ──────────────────→ ollama pull
            │                                                       │
            │ ← 流式进度: {"status":"pulling","completed":X,"total":Y}
            │                                                       │
            └─ 每次状态更新 → POST callbackUrl ──→ Java 更新 job 进度

4. 前端轮询任务列表
   → GET /task/list?type=model_download
   ← { progress: 45, currentStep: "正在下载模型文件..." }

5. 下载完成
   AI Service → callback → Java:
     ├─ updateStatus(123, "completed", 100)
     ├─ 自动创建 ai_model_config
     └─ reloadModelEngine()

6. 前端看到任务完成，新模型可用
```

---

## 12. 实施步骤

### Phase 1: 数据库 + 后端基础（2天）

| 步骤 | 内容 | 文件 |
|------|------|------|
| 1.1 | 建表 MySQL + SQLite | `schema.sql`, `schema-sqlite.sql` |
| 1.2 | ModelDownloadJob Entity + Mapper | `entity/ModelDownloadJob.java`, `mapper/ModelDownloadJobMapper.java` |
| 1.3 | ModelDownloadJobService | `service/ModelDownloadJobService.java` |
| 1.4 | AiServiceClient 补充下载方法 | `AiServiceClient.java` |
| 1.5 | Flyway 迁移 | `V004__create_model_download_job.sql` |

### Phase 2: 硬件检测 + 推荐（2天）

| 步骤 | 内容 | 文件 |
|------|------|------|
| 2.1 | HardwareDetector | `ai-service/.../hardware_detector.py` |
| 2.2 | ModelRecommender | `ai-service/.../model_recommender.py` |
| 2.3 | AI Service 硬件/推荐端点 | `ai-service/.../router.py` |
| 2.4 | OllamaEngine.list_models() | `inference_engine.py` |

### Phase 3: Worker + Pipeline + AI Service 下载（3天）

| 步骤 | 内容 | 文件 |
|------|------|------|
| 3.1 | ModelDownloadWorker (@Scheduled) | `service/worker/ModelDownloadWorker.java` |
| 3.2 | 模型下载回调端点 | `controller/...CallbackController.java` |
| 3.3 | 下载完成自动创建配置 | `controller/ModelConfigController.java` |
| 3.4 | AI Service POST /api/model/download | `ai-service/.../router.py` |
| 3.5 | Ollama pull 流式下载 + 回调 | `ai-service/.../router.py` |

### Phase 4: 集成到统一任务 + 前端（2天）

| 步骤 | 内容 | 文件 |
|------|------|------|
| 4.1 | TaskController 增加 model_download | `TaskController.java` |
| 4.2 | 前端 tasks.ts 增加类型 | `frontend/.../api/tasks.ts` |
| 4.3 | 前端 TaskManagementPage 配置 | `TaskManagementPage.tsx` |
| 4.4 | 下载页硬件信息 + 推荐展示 | `ModelManagementPage.tsx` |
| 4.5 | 引导安装面板 | `ModelManagementPage.tsx` |

### Phase 5: 引擎安装 + 联调（2天，可选）

| 步骤 | 内容 |
|------|------|
| 5.1 | 引擎安装引导模块 |
| 5.2 | 自动创建模型配置后的 reload 联调 |
| 5.3 | Linux/Windows 双平台测试 |

---

## 13. 新增/修改文件清单

```
backend/src/main/java/com/ailite/
  ├── model/entity/ModelDownloadJob.java          # NEW
  ├── mapper/ModelDownloadJobMapper.java           # NEW
  ├── service/ModelDownloadJobService.java         # NEW
  ├── service/impl/ModelDownloadJobServiceImpl.java# NEW
  ├── service/worker/ModelDownloadWorker.java      # NEW
  ├── service/client/AiServiceClient.java          # MOD (补充下载方法)
  ├── controller/TaskController.java               # MOD (增加 model_download)
  ├── controller/DocumentParseCallbackController   # MOD (增加下载回调)
  └── controller/ModelConfigController.java        # MOD (下载完成回调处理)

backend/src/main/resources/
  ├── db/schema.sql                                # MOD (新增 model_download_job)
  ├── db/schema-sqlite.sql                         # MOD (新增 model_download_job)
  └── db/migration/mysql/V5__create_model_download_job.sql  # NEW Flyway

ai-service/app/models/
  ├── hardware_detector.py                         # NEW
  ├── model_recommender.py                         # NEW
  ├── engine_installer.py                          # NEW
  └── router.py                                    # MOD (新增端点)

frontend/client/src/
  ├── api/tasks.ts                                 # MOD (增加 model_download)
  ├── api/models.ts                                # MOD (补充硬件/推荐接口)
  └── pages/ModelManagementPage/                   # MOD (下载 UI 增强)
```

---

## 14. 对比：改前 vs 改后的任务管理方式

| 维度 | 改前（旧方案） | 改后（复用任务模块） |
|------|--------------|-------------------|
| 任务存储 | AI Service 内存 Dict | `model_download_job` DB 表 |
| 进度管理 | 前端轮询 ai-service | 前端轮询统一 `/task/list` |
| 任务恢复 | 重启后丢失 | `@PostConstruct recover` |
| 统一 UI | 独立进度条 | 复用 TaskManagementPage |
| 重试机制 | 无 | 自动重试 + 手动重试 |
| 并发控制 | 无 | Worker + CAS claimJob |
| 超时检测 | 无 | @Scheduled 定时恢复 |

---

## 15. 依赖变更

```txt
# AI Service 新增依赖（均为可选）
psutil>=5.9.0              # 系统信息检测
huggingface_hub>=0.24.0    # HuggingFace 模型下载（vLLM 路径）
pynvml>=11.5.0             # NVIDIA GPU 检测
```

---

## 16. 推荐模型列表（按硬件分级）

| 硬件等级 | 示例配置 | 引擎 | 推荐模型 | 磁盘 | 显存需求 |
|---------|---------|------|---------|------|---------|
| 🥇 旗舰 | A100 80G | vLLM | Qwen2.5-72B（4bit） | ~90GB | 40GB |
| 🥈 高端 | RTX 4090 24G | Ollama | Qwen2.5:14B | ~9GB | 10GB |
| 🥉 主流 | RTX 3060 12G | Ollama | Qwen2.5:7B | ~5GB | 6GB |
| 💻 CPU | 32GB RAM | Ollama | Qwen2.5:7B（CPU） | ~5GB | 0 |
| 💻 低配 | 16GB / M1 | Ollama | Llama3.2:3B | ~2GB | 3GB |
