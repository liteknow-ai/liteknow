# Claw 多模态文件处理方案

## 一、现状分析

### 已有能力

| 层面 | 已实现 | 缺失 |
|------|--------|------|
| **前端** | 文件拖拽/选择上传；Whisper 语音按钮（仅转文字到输入框）；multimodalCaps 检测 | 无文件预览（图片/音频/文档）；无语音录制；无文件类型识别后的差异化 UI |
| **后端 Java** | 文件上传到对象存储；Apache Tika 文本提取（PDF/DOCX 等）；`fileIds` 传递到 ReAct 循环 | Tika 对图片只提空文本；无音频转写；无视觉识别；无多模态 LLM 传图 |
| **Python AI** | 文档解析（PDF/DOCX/XLSX 等）；图片 OCR（Tesseract） | 无 Whisper ASR；无视觉 LLM（GPT-4V/Claude Vision）；无 TTS |
| **AgentScope** | `UserMessage.textContent()` 仅文本 | ContentBlock 不支持多模态消息块 |

### 当前文件处理链路

```
用户上传 → 对象存储 → fileId
    ↓
Agent 调用时提取附件上下文 (extractAttachmentContext)
    ↓
Apache Tika → 纯文本 → 注入 prompt
```

## 二、总体架构

```
┌────────────────────────────────────────────────────────┐
│  Frontend (Claw)                                       │
│  ├── 文件上传 (已有) → fileId + presigned URL           │
│  ├── 图片/音频/文档预览 (新增)                          │
│  ├── 语音录制按钮 (已有，增强)                          │
│  └── 多模态能力检测 → 决定前端交互行为                   │
└────────────────────┬───────────────────────────────────┘
                     │ POST /call/stream { fileIds, input }
                     ▼
┌────────────────────────────────────────────────────────┐
│  Java Backend (AgentController)                        │
│  ├── FilePreprocessor (新增)                           │
│  │   ├── 图片 → Python AI (视觉描述/OCR)                │
│  │   ├── 音频 → Python AI (Whisper 转写)               │
│  │   ├── 文档 → Python AI (结构化解析)                  │
│  │   └── 已有文本文件 → Tika (保持不变)                 │
│  ├── 多模态消息构建 (新增)                               │
│  │   └── 如果是多模态 LLM → 传 image_url 而不是文本描述  │
│  └── ReAct Loop (AgentScope + Toolkit)                 │
│      └── 注册文件工具 (新增):                            │
│          ├── image_analyze(fileId)                      │
│          ├── audio_transcribe(fileId)                   │
│          └── document_parse(fileId)                     │
└────────────────────┬───────────────────────────────────┘
                     │ AI Service HTTP
                     ▼
┌────────────────────────────────────────────────────────┐
│  Python AI Service (FastAPI)                           │
│  ├── ASR Module (新增) — Whisper API / local Whisper   │
│  ├── Vision Module (新增) — 图片描述/分析               │
│  ├── Document Parsing (已有) — PDF/DOCX/XLSX/PPTX      │
│  ├── OCR (已有) — Tesseract                            │
│  └── RAG Pipeline (已有)                                │
└────────────────────────────────────────────────────────┘
```

## 三、分阶段实施方案

### Phase 1 — 文件智能预处理（核心，高优先级）

**目标**：上传的文件在进入 ReAct 循环前被智能识别和转写，LLM 能看到文件内容。

#### 1.1 后端新增 `FilePreprocessorService`

**位置**：`api/src/main/java/com/ailite/service/FilePreprocessorService.java`

职责：根据文件类型分发处理策略：

| 文件类型 | 检测方式 | 处理策略 | 工具 |
|---------|---------|---------|------|
| 图片 (jpg/png/gif/webp/bmp) | `contentType.startsWith("image/")` | **策略A**: 多模态 LLM → 传 image_url；**策略B**: Python Vision API → 文本描述；**策略C**: OCR → 文本 | Python: GPT-4V/Claude Vision 或 Qwen-VL |
| 音频 (mp3/wav/m4a/ogg) | `contentType.startsWith("audio/")` | Whisper 转写 → 文本 | Python: `openai-whisper` 或 OpenAI API |
| 文档 (pdf/docx/xlsx/pptx) | 文件扩展名 | Python 解析器 → 结构化文本 | Python: 已有 parser 模块 |
| 纯文本 (txt/md/json) | 扩展名 | Tika（现有逻辑，不变） | Apache Tika |

```java
// FilePreprocessorService 核心逻辑
public FileProcessResult processFile(
        String fileId, String objectKey, String contentType, boolean isMultimodalModel) {
    if (contentType.startsWith("image/")) {
        return processImage(fileId, objectKey, isMultimodalModel);
    } else if (contentType.startsWith("audio/")) {
        return processAudio(fileId, objectKey);
    } else if (isDocument(objectKey)) {
        return processDocument(fileId, objectKey);
    } else {
        return processText(fileId, objectKey); // Tika fallback
    }
}
```

#### 1.2 Python 新增 ASR 和 Vision Router

**ASR 模块** (`ai/app/services/asr_service.py`)：

```python
# 接收音频文件 → Whisper 转写 → 返回文本
# 支持两种模式：
# - openai: OpenAI Whisper API（推荐生产用）
# - local: 本地 whisper 模型

@router.post("/asr/transcribe")
async def transcribe_audio(file: UploadFile):
    # 保存临时文件
    # 调用 Whisper 转写
    # 返回 { text: "转写结果" }
```

**Vision 模块** (`ai/app/services/vision_service.py`)：

```python
# 接收图片 → 调用视觉模型 → 返回文本描述
# 支持：OpenAI GPT-4V, Claude Vision, Qwen-VL 等
# 注意：LLM 已在 Java 侧，此处仅用于非多模态模型的降级方案

@router.post("/vision/describe")
async def describe_image(file: UploadFile, prompt: str = "请详细描述这张图片"):
    # 调用视觉模型
    # 返回 { description: "图片描述文本" }
```

**路由注册** (在 `ai/app/router.py` 或 `ai/app/main.py` 中)：

```
POST /api/asr/transcribe — 音频转写
POST /api/vision/describe — 图片描述
POST /api/vision/ocr — 图片 OCR（增强现有）
```

#### 1.3 改造 extractAttachmentContext

当前 `AgentController.extractAttachmentContext()` 仅用 Tika 提文本。改造为：

```java
private String extractAttachmentContext(Long agentId, List<String> fileIds) {
    // 1. 判断当前模型是否支持多模态
    boolean isMultimodal = checkModelMultimodalCapability(modelConfigId);

    // 2. 对每个文件调用 FilePreprocessorService
    for (String fileId : fileIds) {
        FileProcessResult result = filePreprocessor.processFile(
            fileId, objectKey, contentType, isMultimodal);

        if (result.hasImageUrl() && isMultimodal) {
            // 多模态模型：传图片 URL（需要扩展 UserMessage）
            multimodalUrls.add(result.getImageUrl());
        } else {
            // 非多模态模型：文本描述注入 prompt
            context.append(result.getTextDescription());
        }
    }

    // 3. 如果有图片 URL 且模型支持多模态 → 构建多模态 UserMessage
    // 否则 → 文本注入
}
```

#### 1.4 Prompt 模板更新

修改 `agent.attachment-context` 模板，增加对图片描述和音频转写的支持变量：

```
{{attachment_context}}  // 已有：纯文本附件内容
{{image_descriptions}}  // 新增：图片描述列表
{{audio_transcripts}}   // 新增：音频转写列表
```

### Phase 2 — 多模态 LLM 支持（中优先级）

**目标**：当使用的模型支持视觉时，直接将图片 URL 传给 LLM，而不是降级为文本描述。

#### 2.1 模型多模态能力注册

在 `ai_model_config` 表或 provider 配置中增加：

- `supports_vision: boolean` — 是否支持视觉输入
- `supports_audio: boolean` — 是否支持音频输入

#### 2.2 扩展 UserMessage

AgentScope 的 `UserMessage` 目前仅支持 `textContent`。需要：

- **方案 A**：检查 AgentScope 是否已支持 `ImageBlock` / `MultimodalBlock`，若支持则直接使用
- **方案 B**：将图片转为 markdown `![image](presigned_url)` 嵌入文本中（大多数 LLM 支持这个格式）

方案 B 对大多数模型有效（GPT-4V、Claude 3+、Qwen-VL 都支持 markdown 图片引用），且改动最小。

```java
// 方案 B 示例
String userInput = dto.input() != null ? dto.input() : "";
StringBuilder multimodalInput = new StringBuilder();

// 将图片 URL 以 markdown 格式嵌入
for (String imageUrl : multimodalUrls) {
    multimodalInput.append("![image](").append(imageUrl).append(")\n");
}
multimodalInput.append(userInput);
```

#### 2.3 Presigned URL 有效期延长

目前图片 URL 有效期 3600s（1小时），对长对话不够。改为：

- 图片类文件有效期延长到 24h
- 或增加 refresh token 机制

### Phase 3 — Agent 文件工具（中优先级）

**目标**：LLM 在对话过程中可以按需调用文件处理工具。

注册以下 Core Tool（同 `KnowledgeRetrieveTool` 级别）：

| 工具名 | 功能 | 参数 |
|-------|------|------|
| `image_analyze` | 分析图片内容 | `fileId: string`, `question?: string` |
| `audio_transcribe` | 转写音频 | `fileId: string` |
| `document_parse` | 解析文档 | `fileId: string` |

在 `AgentFactory.createAgent()` 中注册：

```java
toolkit.registerTool(imageAnalyzeTool);
toolkit.registerTool(audioTranscribeTool);
toolkit.registerTool(documentParseTool);
```

### Phase 4 — 前端增强（中优先级）

#### 4.1 文件预览优化

| 文件类型 | 预览方式 |
|---------|---------|
| 图片 | 缩略图 + 点击放大（已有部分能力，增强） |
| 音频 | 播放器 UI（Waveform + 播放/暂停） |
| PDF/文档 | 内嵌预览或链接打开 |
| 视频 | 视频播放器 |

#### 4.2 语音录制增强

当前 Whisper 按钮只转写到输入框。增强：

- 支持按住录音 → 松手发送语音消息
- 语音消息在聊天中显示为音频卡片，可播放
- 后端转写后，LLM 看到转录文本

#### 4.3 拖拽/粘贴增强

- 支持从剪贴板粘贴图片直接发送
- 拖拽文件时显示上传进度
- 多文件同时上传

### Phase 5 — 补充与优化（低优先级）

#### 5.1 TTS（文本转语音）

- 前端播放 LLM 回复的语音
- Python 新增 TTS 服务

#### 5.2 文件管理

- 每个会话的文件列表
- 文件引用追溯

#### 5.3 性能优化

- 文件处理结果缓存（相同文件避免重复处理）
- 异步文件预处理（不阻塞消息发送）

## 四、关键数据流

### 图片上传 & 识别流程（多模态模型）

```
用户拖拽图片 → 前端上传 → 对象存储 → presigned URL
    ↓
发送消息 { input: "描述这张图", fileIds: [...] }
    ↓
AgentController.callAgentStream()
    ↓
FilePreprocessor 检测到图片 + 模型支持多模态
    ↓
构建 UserMessage: "![image](presigned_url)\n描述这张图"
    ↓
LLM (GPT-4V/Claude Vision) → 直接理解图片内容
```

### 图片上传 & 识别流程（非多模态模型）

```
用户拖拽图片 → 前端上传 → 对象存储
    ↓
发送消息 { input: "描述这张图", fileIds: [...] }
    ↓
FilePreprocessor 检测到图片 + 模型不支持多模态
    ↓
调用 Python Vision Service → 图片描述文本
    ↓
注入 Prompt: "[图片描述: 一个穿红色连衣裙的女孩在沙滩上奔跑]\n用户问: 描述这张图"
    ↓
LLM → 基于文本描述回答
```

### 音频上传 & 转写流程

```
用户录音/上传音频 → 对象存储
    ↓
发送消息 { input: "", fileIds: [...] }
    ↓
FilePreprocessor 检测到音频
    ↓
调用 Python ASR Service (Whisper) → 转写文本
    ↓
注入 Prompt: "[音频转写: 今天天气怎么样？]\n用户上传了一段音频"
    ↓
LLM → 基于转写文本回答
```

## 五、文件类型支持矩阵

| 类别 | 格式 | 处理方式 | 预览 |
|------|------|---------|------|
| **图片** | jpg, jpeg, png, gif, webp, bmp, svg | 多模态 LLM / Vision API / OCR | 缩略图+点击放大 |
| **文档** | pdf, docx, doc, xlsx, xls, pptx, ppt | Python 解析器 → 结构化文本 | 链接/内嵌预览 |
| **文档** | md, txt, csv, json, html, rtf | Tika 提取 / Python 解析 | 文本预览 |
| **音频** | mp3, wav, m4a, aac, ogg, flac, wma | Whisper 转写 | 音频播放器 |
| **视频** | mp4, mov, avi, mkv | 暂只提取元数据（后续可加关键帧分析） | 视频播放器 |

## 六、配置文件变更

### 后端 application.yml

```yaml
ailite:
  file:
    processing:
      multimodal-enabled: true              # 是否启用多模态处理
      image-max-size: 20MB                  # 图片最大尺寸（MB）
      audio-max-size: 50MB                  # 音频最大尺寸
      presigned-url-expiry-hours: 24        # 多模态文件 URL 有效期
    vision:
      default-provider: auto                # auto | openai | claude | qwen
    asr:
      default-provider: openai              # openai | local
      openai-model: whisper-1
      local-model: base                     # tiny/base/small/medium/large
```

### Python settings.yaml

```yaml
asr:
  provider: openai                    # openai | local
  openai:
    model: whisper-1
  local:
    model_size: base                  # whisper model size
vision:
  enabled: true
  default_provider: auto
```

## 七、建议实施顺序

| 阶段 | 内容 | 预估工时 | 依赖 |
|------|------|---------|------|
| **P1** | FilePreprocessor + Python ASR/Vision 路由 | 4-5 天 | 无 |
| **P2** | 多模态 LLM 传图支持 | 2-3 天 | P1 |
| **P3** | Agent 文件工具 (image_analyze 等) | 2 天 | P1 |
| **P4** | 前端预览/录制增强 | 3-4 天 | P1-P2 |
| **P5** | 优化 (TTS/缓存/文件管理) | 2-3 天 | P1-P4 |

**合计**：约 2-3 周（可并行）

## 八、设计原则

1. **不破坏现有架构** — FilePreprocessor 作为新增 Service，与原 Tika 逻辑并行
2. **按模型能力自动降级** — 多模态模型传原图，普通模型用 Vision API 转为文本描述
3. **Python AI 做重型处理** — ASR/Vision 放在 Python 侧，与现有文档解析架构一致
4. **前端渐进增强** — 从文件预览到语音录制，逐步丰富交互
5. **Token 预算控制** — 任何附件内容注入前必须做 token 估算，防止超出模型上下文窗口
