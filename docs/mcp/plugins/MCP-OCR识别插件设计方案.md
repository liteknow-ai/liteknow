# MCP OCR 识别插件设计方案

## 整体架构

```
┌─────────────────────────────────────────────────────────┐
│                    插件市场 (api :8080)                   │
│  管理插件元数据、上架/下架、触发安装/卸载                    │
└────────────┬───────────────────────────────┬────────────┘
             │  install/install-by-key       │  install/uninstall
             ▼                               ▼
┌────────────────────────┐    ┌─────────────────────────────┐
│  Java MCP 插件层        │    │  Python 插件层               │
│  (mcp-jhost :8089)      │    │  (mcp-pyhost :8002)         │
│                         │    │                             │
│  URLClassLoader 动态加载 │    │  PluginRegistry 动态激活     │
│  每个插件一个 ClassLoader │    │  pip install/uninstall      │
│  工具注册到 MCP Server   │    │  路由注册到 FastAPI          │
│                         │    │                             │
│  工具：                  │    │  端点：                      │
│  - ocr_recognize         │    │  POST /api/ocr/recognize    │
│  - ocr_recognize_async   │    │  POST /api/ocr/recognize/async
│  - get_ocr_status        │    │  GET  /api/ocr/status/{id}  │
│  - ocr_get_supported_    │    │  GET  /api/ocr/languages    │
│    languages             │    │                             │
└────────────────────────┘    └──────────┬──────────────────┘
                                         │
                                         ▼
                              ┌─────────────────────┐
                              │    OCR 引擎层         │
                              │    (GPU/CPU)          │
                              │                      │
                              │  PaddleOCR / Surya   │
                              │  Tesseract(fallback)  │
                              └─────────────────────┘
```

**三层插件体系**：与 audio-transcription 插件对称设计。

| 层 | 位置 | 作用 | 示例 |
|----|------|------|------|
| **Java MCP 插件** | mcp-jhost (:8089) + jplugins | 向 LLM 注册工具，定义工具名称/参数/schema | `plugin-ocr` JAR |
| **Python 插件** | mcp-pyhost (:8002) | 执行实际 OCR 推理（模型推理、图像预处理等） | OCR 模块 (PaddleOCR) |
| **Plugin Key** | 三者共有 | 关联标识 `ocr-recognition` | `ocr-recognition` |

> 此插件需要 Java + Python 两端，Java 端负责工具注册和 MCP 协议，Python 端负责实际 OCR 推理。

## 调用流程

LLM 调用 OCR 工具时的完整链路：

```
LLM (Claude/其他)
 │
 │  MCP协议: tools/list → 返回 ocr_recognize 等工具定义
 │  MCP协议: tools/call → 调用 ocr_recognize({image_url: "..."})
 │
 ▼
┌──────────────────────────────────────────────────┐
│  Java MCP 服务 (同一进程)                          │
│                                                   │
│  McpSyncServer 接收 MCP 请求                       │
│    → DynamicToolRegistry 路由到 OcrPlugin          │
│      → ToolInvoker.invoke(args)                   │
│        → OcrTools.recognize(image_url, ...)        │
│          → HttpClient POST                        │
│            http://localhost:8002/api/ocr/recognize │
│                                                   │
│  收到 Python 返回结果                              │
│    → 组装为 MCP CallResult                         │
│    → 返回给 LLM                                    │
└──────────────────────────────────────────────────┘
 │
 ▼
┌──────────────────────────────────────────────────┐
│  Python OCR 服务 (mcp-pyhost :8002)               │
│                                                   │
│  FastAPI 接收 POST /api/ocr/recognize              │
│    → download_file(image_url) → 下载到临时文件      │
│    → 预处理 (缩放/灰度/纠偏)                        │
│    → 版面分析 (layout analysis)                    │
│    → 逐区域 OCR 识别 (PaddleOCR)                   │
│    → 表格识别 (可选)                               │
│    → 后处理格式化 (text/markdown/json)             │
│    → 返回识别结果 JSON                              │
└──────────────────────────────────────────────────┘
```

**关键要点**：
- LLM 与 Java MCP Server 通过 **stdio 管道**通信（MCP 协议），整个过程对 LLM 透明
- Java 端与 Python 端通过 **HTTP** 通信（FastAPI 端点），同一主机内环回网络
- Java 端不执行任何 OCR 计算，只做参数校验、协议转换、结果透传
- Python 端不暴露 MCP 协议，只提供 REST API 供 Java 端调用
- 若 mcp-pyhost 未启动，Java 端返回清晰的错误信息给 LLM

## 插件定义

| 字段 | 值 |
|------|------|
| id | `ocr-recognition` |
| plugin_key | `ocr-recognition` |
| name | OCR 识别插件 |
| description | 将图片/扫描件/PDF中的文字识别为可编辑文本，支持中英文及多语言混合识别、表格识别、版面分析。支持 jpg/png/bmp/tiff/webp 等常见图片格式，支持 PDF 文档。中文识别准确率约 95-99%，英文约 90-98%。 |
| category | `media` |
| 依赖 | JDK HttpClient + Python 端 |

## 工具接口

### 1. `ocr_recognize` — 同步 OCR 识别

对单张图片或 PDF 进行文字识别，返回结构化文本结果。

**能力边界**：
- 支持的格式：jpg、png、bmp、tiff、webp、pdf（首页或全部页面）
- 图片要求：分辨率无限制（自动缩放处理），彩色/灰度/黑白均可
- 大小限制：单张图片 < 20MB，PDF < 50MB 或 < 50 页
- 语言支持：中文、英文、中英混合、日语、韩语、法语、德语等 80+ 语言
- 版面分析：自动检测表格、标题、段落、图片区域
- 表格识别：自动输出 Markdown 表格格式
- 准确率：清晰扫描件字准确率约 95-99%，手写体约 70-85%，复杂版面约 90-95%

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `image_url` | string | 是 | 图片或 PDF 文件的 HTTP URL |
| `language` | string | 否 | 语言代码 `auto`（自动）/ `ch`（中文）/ `en`（英文）/ `japan`（日语）/ `korean`（韩语），默认 `auto` |
| `page_number` | integer | 否 | PDF 页码（从 1 开始），`0` 表示所有页，默认 `0`。仅对 PDF 有效。 |
| `table_recognition` | boolean | 否 | 是否启用表格识别，默认 `true` |
| `layout_analysis` | boolean | 否 | 是否启用版面分析（标题/段落/图片区域），默认 `true` |
| `response_format` | string | 否 | `text`（纯文本）/ `markdown`（保留版面）/ `json`（结构化），默认 `markdown` |

返回：

```json
{
  "text": "这是识别出的全文内容，按版面保留段落结构。\n\n## 第二节\n\n这是第二段内容...",
  "pages": [
    {
      "page": 1,
      "width": 1240,
      "height": 1754,
      "text": "第一页识别内容...",
      "blocks": [
        {
          "type": "title",
          "text": "这是标题",
          "bbox": [100, 50, 500, 90],
          "confidence": 0.98
        },
        {
          "type": "paragraph",
          "text": "这是段落文本内容。",
          "bbox": [100, 120, 700, 200],
          "confidence": 0.95
        },
        {
          "type": "table",
          "text": "| 列1 | 列2 |\n|------|------|\n| 数据1 | 数据2 |",
          "bbox": [50, 300, 800, 600],
          "confidence": 0.92
        }
      ]
    }
  ],
  "page_count": 1,
  "language_detected": "ch",
  "processing_time_ms": 2350
}
```

`text` 格式（纯文本，无版面信息）：

```
这是识别出的全文内容。

这是第二段内容。
```

`markdown` 格式（保留标题层级、表格、列表）：

```markdown
# 这是标题

这是段落文本内容。

| 列1 | 列2 |
|------|------|
| 数据1 | 数据2 |

## 二级标题

另一段落内容。
```

### 2. `ocr_recognize_async` — 异步 OCR 识别

适合大文件（多页 PDF、高分辨率图片）。提交后立即返回任务 ID。

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `image_url` | string | 是 | 图片或 PDF 文件 URL |
| `language` | string | 否 | 语言代码，默认 `auto` |
| `page_number` | integer | 否 | PDF 页码，`0` 表示所有页，默认 `0` |
| `table_recognition` | boolean | 否 | 是否启用表格识别，默认 `true` |
| `layout_analysis` | boolean | 否 | 是否启用版面分析，默认 `true` |
| `response_format` | string | 否 | `text` / `markdown` / `json`，默认 `markdown` |

返回：

```json
{
  "task_id": "ocr-xxxxxxxxxxxx",
  "status": "pending",
  "estimated_seconds": 30
}
```

### 3. `get_ocr_status` — 查询异步任务状态

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `task_id` | string | 是 | 异步任务 ID |

返回：

```json
{
  "task_id": "ocr-xxxxxxxxxxxx",
  "status": "completed",
  "progress": 100,
  "result": {
    "text": "识别结果全文...",
    "pages": [...],
    "page_count": 5,
    "language_detected": "ch",
    "processing_time_ms": 12500
  }
}
```

### 4. `ocr_get_supported_languages` — 查询支持的语言列表

无需参数，返回当前引擎支持的语言代码和名称。

返回：

```json
{
  "languages": [
    { "code": "ch", "name": "中文（简体）", "accuracy": "excellent" },
    { "code": "en", "name": "英文", "accuracy": "excellent" },
    { "code": "japan", "name": "日语", "accuracy": "good" },
    { "code": "korean", "name": "韩语", "accuracy": "good" },
    { "code": "fr", "name": "法语", "accuracy": "good" },
    { "code": "de", "name": "德语", "accuracy": "good" },
    { "code": "ru", "name": "俄语", "accuracy": "fair" },
    { "code": "auto", "name": "自动检测", "accuracy": "-" }
  ],
  "default_language": "auto",
  "engine": "PaddleOCR"
}
```

## 核心处理流程

```
                    ┌─────────────────────┐
                    │   图片/PDF (URL)      │
                    └────────┬────────────┘
                             │
                             ▼
                    ┌─────────────────────┐
                    │  下载 + 预处理        │
                    │  · 格式归一化         │
                    │  · 缩放（宽≤1920）    │
                    │  · 纠偏/去噪          │
                    │  · PDF 解页           │
                    └────────┬────────────┘
                             │
                  ┌──────────┴──────────┐
                  │                     │
                  ▼                     ▼
         ┌─────────────────┐  ┌─────────────────┐
         │  版面分析         │  │  OCR 文字识别     │
         │  (layout)        │  │  (det+rec)       │
         │                  │  │                  │
         │  检测区域:        │  │  逐区域识别:      │
         │  · 标题           │  │  · 文本框检测     │
         │  · 段落           │  │  · 文字方向分类   │
         │  · 表格           │  │  · 文字识别       │
         │  · 图片           │  │  · 置信度打分     │
         │  · 页眉/页脚       │  │                  │
         └────────┬────────┘  └────────┬─────────┘
                  │                     │
                  └──────────┬──────────┘
                             │
                             ▼
                    ┌─────────────────────┐
                    │  表格识别             │
                    │  (table structure)   │
                    │  · 单元格检测         │
                    │  · 行列结构还原       │
                    │  · Markdown 格式化    │
                    └────────┬────────────┘
                             │
                             ▼
                    ┌─────────────────────┐
                    │  后处理 + 格式化      │
                    │  · 段落合并           │
                    │  · 版面还原           │
                    │  · Markdown 输出      │
                    │  · 结构化 JSON        │
                    └─────────────────────┘
```

### 各步骤说明

#### 1. 图像预处理

```
输入: 扫描件 (300 DPI, 彩色, 2480×3508)
  → 缩放至宽 1920（保持宽高比）
  → 灰度化（如引擎需要）
  → 自适应二值化（去背景噪点）
  → 纠偏（检测文本行倾斜角度，旋转校正）
  → 输出: 预处理后的 numpy array
```

#### 2. 版面分析

基于 PaddleOCR 的 `PP-OCRv4` 布局模型，检测区域类型：

| 区域类型 | 检测目标 | 后续处理 |
|----------|---------|---------|
| `title` | 标题行（大字、居中/加粗） | 保留层级（h1/h2/h3） |
| `paragraph` | 正文段落 | 按阅读顺序合并 |
| `table` | 表格区域 | 送入表格识别模块 |
| `figure` | 图片/图表 | 跳过或提取 alt text |
| `header` | 页眉 | 跳过或保留（根据配置） |
| `footer` | 页脚/页码 | 跳过或保留（根据配置） |

#### 3. 文字识别

```
版面区域 → 按阅读顺序排序（Z字型/TL → BR）
  → 逐区域检测文本框（DB++ 检测模型）
  → 裁剪文本框 → 文字方向分类
  → 送入识别模型（SVTR / CRNN）
  → 输出: [{text, confidence, bbox}]
```

#### 4. 表格识别

```
检测到的表格区域
  → 表格结构分析（TableMaster / SLANet）
  → 单元格坐标检测
  → 行列归属判断
  → 逐单元格 OCR 识别
  → 组装为 Markdown 表格
  → 输出: "| 列1 | 列2 |\n|------|------|\n| 数据 | 数据 |"
```

#### 5. 后处理

```
各区域识别结果
  → 按阅读顺序排列（先从左到右，再从上到下）
  → 同一段落的多行合并（根据行间距判断）
  → 标题层级标记（根据字体大小/版面类型推断）
  → 空行分隔不同段落
  → 表格结果整合
  → 格式化输出（text / markdown / json）
```

## OCR 引擎对比

### 自托管方案

| 引擎 | 中文准确率 | 英文准确率 | 速度 | 显存 | 版面分析 | 表格识别 | 协议 | 备注 |
|------|-----------|-----------|------|------|---------|---------|------|------|
| **PaddleOCR** (PP-OCRv4) | **98-99%** | 95-97% | **快** | ~1.5GB | **内置** | **内置** | Apache2 | **默认推荐**，中文最强，端到端全流程 |
| **Surya** | 95-97% | **98-99%** | 中 | ~4GB | **内置** | 需外接 | GPLv3 | 多语言通用，英文和排版最佳 |
| **Tesseract 5.x** | 85-92% | 90-95% | 中 | CPU only | 需外接 | 需外接 | Apache2 | 传统方案，生态成熟，fallback 首选 |
| **EasyOCR** | 90-95% | 93-97% | 慢 | ~2GB | 不支持 | 不支持 | Apache2 | 简单易用，精度一般 |
| **MinerU** | 96-98% | 95-97% | 慢 | ~4GB | **最强** | **内置** | Apache2 | PDF 解析最优，含公式/图表 |
| **Docling** | 93-96% | 94-97% | 中 | ~3GB | **内置** | **内置** | MIT | IBM 出品，PDF 版面还原好 |

### 云 API 方案

| 服务 | 中文准确率 | 表格识别 | 版面分析 | 价格 | 备注 |
|------|-----------|---------|---------|------|------|
| **百度 OCR** | 99%+ | **支持** | **支持** | ~¥0.004/次 | 中文最优，有专用高精度模式 |
| **阿里云 OCR** | 98-99% | **支持** | **支持** | ~¥0.01/次 | 结构化能力强，PDF 解析好 |
| **腾讯云 OCR** | 98-99% | **支持** | **支持** | ~¥0.008/次 | 性价比高 |
| **Azure AI OCR** (Read) | 95-98% | **支持** | **支持** | $0.001/次 | 多语言均衡 |

### 综合推荐

| 场景 | 推荐方案 | 理由 |
|------|---------|------|
| **本地部署 · 中文为主** | **PaddleOCR** | 中文准确率最高，版面分析+表格识别内置，端到端一站式 |
| **本地部署 · 英文/多语言** | **Surya** | 英文识别精度最高，版面还原自然，支持 90+ 语言 |
| **本地部署 · PDF 文档** | **MinerU / Docling** | PDF 解析专精，公式/图表/页眉页脚全支持 |
| **本地部署 · 轻量/CPU** | **PaddleOCR (轻量版)** | 模型小（~10MB），CPU 可跑，速度极快 |
| **云 API · 中文文档** | **百度 OCR** | 中文识别业界标杆，高精度模式 |
| **云 API · 通用** | **Azure AI OCR** | 标准 API，全球可用 |

### 对本项目的建议

**优先推荐 PaddleOCR (PP-OCRv4)**，理由：

1. **中文最优**：在中文场景准确率 98%+，远超 Tesseract（85-92%）
2. **端到端全内置**：文字检测 + 方向分类 + 文字识别 + 版面分析 + 表格识别，一站式解决
3. **模型轻量**：检测模型 ~5MB，识别模型 ~10MB，GPU 显存需求仅 ~1.5GB
4. **CPU 可用**：轻量版在 CPU 上也能达到较好速度
5. **Apache2 协议**：商用友好，无 GPL 传染风险

**备选方案**：如主要处理英文/多语言文档且对版面还原有高要求，可选择 **Surya**。如主要处理 PDF 文档（含复杂公式、图表），可选择 **MinerU**（项目已集成，见 `ai/app/rag/parser/external/mineru_parser.py`）。

## 语言支持策略

### PaddleOCR 支持的语言

PaddleOCR PP-OCRv4 支持 80+ 种语言识别，按准确率分层：

| 层级 | 准确率 | 语言 | 说明 |
|------|--------|------|------|
| **Tier 1** (高精度) | 98-99% | ch（简体中文）、en（英文） | 核心语言，模型优化充分 |
| **Tier 2** (良好) | 93-97% | japan（日语）、korean（韩语）、fr（法语）、de（德语）、es（西班牙语）、pt（葡萄牙语）、it（意大利语）、ru（俄语） | 常用语言，通用识别模型 |
| **Tier 3** (可用) | 85-92% | arabic（阿拉伯语）、hi（印地语）、th（泰语）、vi（越南语）、tr（土耳其语）、nl（荷兰语）等 | 覆盖广泛，精度有保障 |
| **Tier 4** (基础) | 75-85% | 其他小语种（约 60+） | 使用通用多语言模型 |

### 自动检测策略

```
language=auto 时的处理流程:

1. 用 PaddleOCR 的多语言文本方向分类器判断文本方向
2. 对检测到的文本行，用语言检测模型识别语言
3. 统计各语言占比，取主要语言
4. 用对应语言模型重新识别（提升精度）
5. 如果多语言混合（如中英文档），启用多语言模式

多语言混合策略:
- 按文本行检测语言
- 逐行使用对应语言识别
- 保留原文语言混合的版面
```

## 支持的图片格式

### 核心格式

| 格式 | 扩展名 | 常见场景 | 说明 |
|------|--------|---------|------|
| JPEG | `.jpg` / `.jpeg` | 照片、扫描件 | 有损压缩，应用最广 |
| PNG | `.png` | 截图、图表、透明背景 | 无损，适合文字截图 |
| BMP | `.bmp` | 原始位图、旧扫描仪 | 无压缩，文件大 |
| TIFF | `.tiff` / `.tif` | 传真、扫描文档、多页文档 | 支持多页 |
| WebP | `.webp` | 网页图片 | Google 格式，压缩比高 |

### PDF 支持

| 类型 | 处理方式 | 说明 |
|------|---------|------|
| **文字型 PDF** | 直接提取文本（无需 OCR） | PyMuPDF/fitz 提取，速度快 |
| **扫描型 PDF** | 每页转图片 → OCR | 自动检测是否含文字层 |
| **混合型 PDF** | 文字层提取 + OCR 补充 | 覆盖所有内容 |

> PDF 处理通过 pyMuPDF (fitz) 完成，支持文字提取、页面渲染、文档结构分析。

### 图片质量要求

| 参数 | 建议 | 说明 |
|------|------|------|
| **分辨率** | 200-300 DPI | 低于 150 DPI 小字识别率明显下降 |
| **宽度** | 800-1920 px | 自动缩放至适宜尺寸 |
| **对比度** | 高对比度 | PaddleOCR 有二值化预处理，但过低的对比度仍会影响 |
| **倾斜** | < 15° | 自动纠偏可补偿，但过大倾斜会导致版面分析偏差 |
| **噪点** | 低 | 自动去噪可处理轻度噪点，重度噪点需预处理 |

## 与现有 RAG 图片解析器的关系

当前项目中已有基于 **Tesseract** 的图片解析器 (`ai/app/rag/parser/native/image_parser.py`)，用于 RAG 文档解析。本插件与它的关系：

| 维度 | 现有 ImageParser (RAG) | OCR 插件 (MCP) |
|------|------------------------|----------------|
| **定位** | RAG 管道的图片解析组件 | 独立 MCP 工具，按需调用 |
| **引擎** | Tesseract 5.x（CPU only） | PaddleOCR（GPU/CPU） |
| **中文精度** | 85-92% | 98-99% |
| **版面分析** | 不支持 | **支持**（标题/表格/段落） |
| **表格识别** | 不支持 | **支持** |
| **PDF 支持** | 不支持 | **支持** |
| **调用方式** | 内部 RAG 流程 | LLM 通过 MCP 工具调用 |

> 两个模块可以共存。RAG 图片解析器保持轻量（Tesseract 零依赖门槛），OCR 插件提供高精度能力供 Agent 按需使用。后续如果 RAG 管道需要更高精度的图片解析，可以复用 OCR 插件的引擎。

## 硬件资源要求

### 模型存储

| 模型 | 磁盘 | 显存 (GPU) | 说明 |
|------|------|-----------|------|
| PaddleOCR 检测模型 (ch_PP-OCRv4_det) | ~5 MB | ~500 MB | 文本框检测 |
| PaddleOCR 识别模型 (ch_PP-OCRv4_rec) | ~12 MB | ~800 MB | 文字识别 |
| PaddleOCR 方向分类器 | ~1 MB | ~100 MB | 文字方向判断 |
| PaddleOCR 版面分析模型 | ~3 MB | ~200 MB | 版面区域检测 |
| PaddleOCR 表格识别模型 | ~8 MB | ~500 MB | 表格结构识别 |
| **总计** | **~30 MB** | **~2.1 GB** | |
| **轻量版总计（不含表、版面）** | **~18 MB** | **~1.4 GB** | |

### 部署配置推荐

| 配置 | CPU | 内存 | GPU | 显存 | 单次识别耗时 (A4 扫描件) |
|------|-----|------|-----|------|------------------------|
| **最低配置** | 4 核 | 4 GB | - | - | 5-15s (CPU 推理) |
| **推荐配置** | 8 核 | 8 GB | NVIDIA T4/RTX 3060 | 8 GB | 1-3s |
| **生产配置** | 16 核 | 16 GB | NVIDIA A10/RTX 4090 | 24 GB | 0.5-1s |

> PaddleOCR 模型非常轻量，对比 WhisperX（~2.5GB 模型、~6GB 显存），**OCR 插件的资源消耗约为其 1/3**。16GB 显存的 GPU 可并发处理 4-6 路 OCR 请求。

### 并发能力估算

| 配置 | 并发数 | 单次耗时 (A4 扫描件) | 吞吐量 |
|------|--------|---------------------|--------|
| CPU 8核 | 2-4 | 5-15s | ~20 页/分钟 |
| T4/RTX3060 | 4-6 | 1-3s | ~120 页/分钟 |
| A10/RTX4090 | 8-12 | 0.5-1s | ~600 页/分钟 |

## 实现步骤

| 步骤 | 内容 | 预估 |
|------|------|------|
| 1 | `mcp-pyplugins/plugin-ocr-recognition/` Python 插件：结构搭建 | 0.5h |
| 2 | PaddleOCR 封装（初始化、推理、资源管理） | 1h |
| 3 | 图像预处理模块（格式转换、缩放、纠偏、去噪） | 1h |
| 4 | 版面分析 + 区域排序（layout analysis） | 1.5h |
| 5 | 表格识别 + Markdown 格式化 | 1.5h |
| 6 | PDF 支持（PyMuPDF 文字提取 + 扫描页 OCR fallback） | 1h |
| 7 | 异步任务管理（task_manager + 进度回调） | 0.5h |
| 8 | FastAPI 路由（同步/异步/状态/语言列表） | 0.5h |
| 9 | `mcp-jplugins/jplugins/plugin-ocr/` Java 插件：工具注册 | 0.5h |
| 10 | DB 迁移追加种子数据 + 更新 deploy_market.py | 0.5h |
| 11 | 构建、上架、安装、测试 | 1h |

### Python 插件模块结构

```
mcp-pyplugins/plugin-ocr-recognition/
├── pyproject.toml
├── plugin_ocr_recognition/
│   ├── __init__.py
│   ├── plugin.py              # BasePlugin 实现
│   ├── routes.py              # FastAPI 路由定义
│   ├── models.py              # Pydantic 请求/响应模型
│   ├── service.py             # 编排：预处理 → 版面分析 → OCR → 后处理
│   ├── ocr_engine.py          # PaddleOCR 封装（加载/推理/卸载）
│   ├── preprocessor.py        # 图像预处理（缩放/纠偏/去噪）
│   ├── layout.py              # 版面分析 + 区域排序
│   ├── table_recognizer.py    # 表格识别 + Markdown 转换
│   ├── pdf_handler.py         # PDF 支持（文字提取 + 页面渲染）
│   ├── languages.py           # 语言支持列表 + 自动检测
│   └── task_manager.py        # 异步任务管理
```

### Java 插件模块结构

```
mcp-jplugins/jplugins/plugin-ocr/
├── pom.xml
└── src/main/java/com/ailite/mcp/plugin/ocr/
    ├── OcrPlugin.java          # McpPlugin 实现
    └── OcrTools.java           # 工具方法（调用 Python OCR 端点）
```

### 关键代码示意

#### Python: PaddleOCR 封装

```python
# ocr_engine.py
from paddleocr import PaddleOCR


_ocr_instance = None
_ocr_config = {}


def get_engine(config: dict | None = None) -> PaddleOCR:
    global _ocr_instance, _ocr_config
    if config:
        _ocr_config.update(config)
    if _ocr_instance is None:
        use_angle_cls = _ocr_config.get("use_angle_cls", True)
        lang = _ocr_config.get("lang", "ch")
        use_gpu = _ocr_config.get("use_gpu", True)
        show_log = _ocr_config.get("show_log", False)

        _ocr_instance = PaddleOCR(
            use_angle_cls=use_angle_cls,
            lang=lang,
            use_gpu=use_gpu,
            show_log=show_log,
            # PP-OCRv4 默认使用最新模型
        )
    return _ocr_instance


def unload_engine():
    global _ocr_instance
    if _ocr_instance is not None:
        _ocr_instance = None
        import gc
        gc.collect()
        import torch
        torch.cuda.empty_cache()
```

#### Python: 完整编排

```python
# service.py
async def recognize(
    image_url: str,
    language: str = "auto",
    table_recognition: bool = True,
    layout_analysis: bool = True,
    response_format: str = "markdown",
) -> dict:
    # 1. 下载图片/PDF
    file_path = await download_file(image_url)

    try:
        if is_pdf(file_path):
            pages = await process_pdf(file_path, language, table_recognition, layout_analysis)
        else:
            # 2. 预处理
            img = preprocess(file_path)

            # 3. 版面分析（可选）
            regions = analyze_layout(img) if layout_analysis else [full_page_region(img)]

            # 4. OCR 识别
            ocr_engine = get_engine()
            results = []
            for region in sort_by_reading_order(regions):
                result = ocr_engine.ocr(crop_region(img, region.bbox))
                text = post_process(result, region.type)
                results.append(RegionResult(region, text))

            # 5. 表格识别（可选）
            if table_recognition:
                for region in results:
                    if region.type == "table":
                        region.text = recognize_table(crop_region(img, region.bbox))

            # 6. 格式化
            pages = [format_page(results, response_format)]

        return format_response(pages, response_format)

    finally:
        file_path.unlink(missing_ok=True)
```

#### Java: MCP 工具注册

```java
// OcrPlugin.java
public class OcrPlugin implements McpPlugin {
    private final OcrTools impl = new OcrTools();

    @Override
    public String getId() { return "ocr"; }

    @Override
    public String getName() { return "OCR识别插件"; }

    @Override
    public String getVersion() { return "1.0.0"; }

    @Override
    public void init(Map<String, String> config) { }

    @Override
    public void destroy() { }

    @Override
    public List<PluginToolDef> getTools() {
        return List.of(
            new PluginToolDef("ocr_recognize", "对图片/PDF进行文字识别",
                JsonSchema.of("object", Map.of(
                    "image_url", Map.of("type", "string", "description", "图片或PDF文件的HTTP URL"),
                    "language", Map.of("type", "string", "description", "语言代码 auto/ch/en/japan/korean..."),
                    "page_number", Map.of("type", "integer", "description", "PDF页码，0表示所有页"),
                    "table_recognition", Map.of("type", "boolean", "description", "是否启用表格识别"),
                    "layout_analysis", Map.of("type", "boolean", "description", "是否启用版面分析"),
                    "response_format", Map.of("type", "string", "description", "text/markdown/json")
                ), List.of("image_url")),
                args -> impl.recognize(
                    (String) args.get("image_url"),
                    (String) args.getOrDefault("language", "auto"),
                    (int) args.getOrDefault("page_number", 0),
                    (boolean) args.getOrDefault("table_recognition", true),
                    (boolean) args.getOrDefault("layout_analysis", true),
                    (String) args.getOrDefault("response_format", "markdown")
                )),
            // ocr_recognize_async, get_ocr_status, ocr_get_supported_languages ...
        );
    }
}
```

## 依赖变更

### mcp-pyhost 新增依赖

Python OCR 插件的依赖在插件自身的 `pyproject.toml` 中声明：

```toml
# plugin-ocr-recognition/pyproject.toml
dependencies = [
    "paddlepaddle-gpu>=2.6.0",    # PaddlePaddle GPU 版（CPU 环境用 paddlepaddle）
    "paddleocr>=2.8.0",           # PaddleOCR
    "PyMuPDF>=1.23.0",            # PDF 处理
    "opencv-python>=4.8.0",       # 图像预处理
    "numpy>=1.24.0",              # 数组处理
    "Pillow>=10.0.0",             # 图片处理
    "fastapi>=0.100.0",
    "httpx>=0.27.0",
    "pydantic>=2.0.0",
]
```

### Windows 特殊说明

PaddlePaddle 在 Windows 上建议使用 CPU 版或通过 WSL2 使用 GPU：

```bash
# Windows GPU (CUDA 11.x)
pip install paddlepaddle-gpu==2.6.0 -f https://www.paddlepaddle.org.cn/whl/windows/mkl/avx/stable.html

# Windows CPU
pip install paddlepaddle==2.6.0

# Linux GPU
pip install paddlepaddle-gpu==2.6.0
```

## 注意事项

1. **中文场景最强**：PaddleOCR 在中文文档识别上准确率 98%+，远超 Tesseract 的 85-92%。本项目以中文为主场景，PaddleOCR 是最优选择。

2. **与 RAG ImageParser 的关系**：RAG ImageParser 保留 Tesseract（零依赖，开箱即用），OCR 插件提供高精度能力供 Agent 调用。两者不冲突。

3. **PaddlePaddle 体积**：PaddlePaddle GPU 包约 400MB，首次安装较慢。可通过 `paddlepaddle==2.6.0`（CPU 版，约 80MB）降低下载量。

4. **多进程安全**：PaddleOCR 在多进程环境下需要单例管理，每个进程只初始化一次引擎。

5. **显存管理**：PaddleOCR 推理完会自动释放显存，但如果同时运行其他 GPU 任务（如 WhisperX），需要留意显存竞争。

6. **表格识别限制**：PaddleOCR 的表格识别对无线表（无边框表格）效果一般，复杂合并单元格可能识别不完整。

7. **手写体识别**：对中文手写体的准确率约 70-85%，明显低于印刷体。频繁手写场景建议使用专用的手写识别方案。

8. **PDF 来源**：支持从多种来源获取：用户上传文件（S3 URL）、知识库文档、扫描件链接。

> **Python 插件系统设计详见独立文档**：[Python插件宿主设计.md](../Python插件宿主设计.md)
