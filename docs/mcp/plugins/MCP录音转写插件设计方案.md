# MCP 录音转写插件设计方案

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
└────────────────────────┘    └─────────────────────────────┘
                                      │
                                      ▼
                              ┌─────────────────┐
                              │  WhisperX 引擎   │
                              │  (GPU/CPU)       │
                              └─────────────────┘
```

**三层插件体系**：每个市场插件可能包含 0~2 个运行时组件：

| 层 | 位置 | 作用 | 示例 |
|----|------|------|------|
| **Java MCP 插件** | mcp-jhost (:8089) + jplugins | 向 LLM 注册工具，定义工具名称/参数/schema | `audio-transcription` JAR |
| **Python 插件** | mcp-pyhost (:8002) | 执行实际计算（模型推理、文件处理等），按需加载 | ASR 模块 (WhisperX) |
| **Plugin Key** | 三者共有 | 关联标识，用于安装/卸载/路由 | `audio-transcription` |

> 一个插件可以只有 Java 端（如 datetime 插件，纯逻辑），也可以有 Java + Python 两端（如录音转写，需要 Python 模型推理）。安装时根据插件定义决定是否激活 Python 端。

## 插件定义

| 字段 | 值 |
|------|------|
| id | `audio-transcription` |
| plugin_key | `audio-transcription` |
| name | 录音转写插件 |
| description | 将录音/音频文件转写为文字，支持中英文及混合语言，自动识别说话人。支持 mp3/wav/m4a/ogg/flac 等常见格式，单次最长 30 分钟音频。字准确率约 90-95%（清晰录音），约消耗音频时长 0.3-2 倍的转写时间（取决于 GPU/CPU）。 |
| category | `media` |
| 依赖 | 无（只用 `java.net.http.HttpClient`） |

## 工具接口

### 1. `transcribe_audio` — 同步转写

将录音/音频文件转写为文字，支持说话人识别和标点恢复。适合短音频（<30min）。

**能力边界**：
- 支持的格式：mp3、wav、m4a、aac、ogg、opus、flac、wma、amr、webm、aiff 等常见格式
- 音频要求：采样率无限制（自动重采样为 16kHz），立体声/单声道均可
- 时长限制：单次最长 30 分钟（超长音频建议使用异步转写）
- 语言支持：中文、英文、中英混合、日语等 99+ 语言（自动检测或指定）
- 说话人识别：自动分离不同说话人，编号为"说话人1、说话人2…"，适用于 2-8 人会议
- 准确率：清晰录音字准确率约 92-96%，有噪音或口音约 80-90%，专业术语可能下降
- 性能：转写耗时约为音频时长的 0.3-2 倍（GPU 快，CPU 慢），首次加载模型需 10-60 秒

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `audio_url` | string | 是 | 音频文件 HTTP URL（mp3/wav/m4a/ogg 等常见格式均可） |
| `language` | string | 否 | 语言代码 `auto`（自动检测）/ `zh`（中文）/ `en`（英文）/ `multilingual`（中英混合），默认 `auto` |
| `speaker_detection` | boolean | 否 | 是否启用说话人识别，默认 `true`。关闭可提升速度并降低资源占用 |
| `response_format` | string | 否 | `json`（结构化带说话人）/ `text`（纯文本）/ `srt`（字幕），默认 `json` |

返回：

```json
{
  "text": "你好，今天会议主要讨论三个议题。首先……其次……最后……",
  "segments": [
    { "start": 0.0, "end": 3.2, "text": "你好，今天会议主要讨论三个议题。", "speaker": "说话人1" },
    { "start": 3.5, "end": 8.1, "text": "首先，我们来回顾一下上个季度的数据。", "speaker": "说话人1" },
    { "start": 8.5, "end": 12.0, "text": "我觉得这个方案还需要再优化一下。", "speaker": "说话人2" },
    { "start": 12.5, "end": 18.3, "text": "你说得对，特别是第三部分的实施方案。", "speaker": "说话人1" }
  ],
  "speakers": ["说话人1", "说话人2"],
  "language": "zh",
  "duration_seconds": 120.0
}
```

`srt` 格式输出示例：

```
1
00:00:00,000 --> 00:00:03,200
[说话人1] 你好，今天会议主要讨论三个议题。

2
00:00:03,500 --> 00:00:08,100
[说话人1] 首先，我们来回顾一下上个季度的数据。

3
00:00:08,500 --> 00:00:12,000
[说话人2] 我觉得这个方案还需要再优化一下。
```

**中英文混合输出**（`language=multilingual`）：

```json
{
  "text": "好的，我们来看一下这个 API 的 response。The response time is too slow，需要优化一下数据库查询。另外，I found a bug in the login flow，用户登录时会超时。",
  "segments": [
    { "start": 0.0, "end": 4.5, "text": "好的，我们来看一下这个 API 的 response。", "speaker": "说话人1" },
    { "start": 4.8, "end": 9.2, "text": "The response time is too slow，需要优化一下数据库查询。", "speaker": "说话人1" },
    { "start": 9.5, "end": 15.0, "text": "另外，I found a bug in the login flow，用户登录时会超时。", "speaker": "说话人2" }
  ],
  "speakers": ["说话人1", "说话人2"],
  "language": "multilingual",
  "duration_seconds": 120.0
}
```

需要注意：Whisper 对中英文混合场景的识别准确率可能略低于纯中文或纯英文，建议对混合程度高的音频使用 `zh` 模式，Whisper 会在中文上下文中尽力识别嵌入的英文术语。

### 2. `transcribe_audio_async` — 异步转写

适合长音频/大文件（超过 30 分钟或 >200MB）。提交后立即返回任务 ID，通过 `get_transcribe_status` 查询进度。转写耗时与同步模式一致（音频时长的 0.3-2 倍）。

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `audio_url` | string | 是 | 音频文件 URL |
| `language` | string | 否 | 语言代码 `auto`/`zh`/`en`/`multilingual`，默认 `auto` |
| `speaker_detection` | boolean | 否 | 是否启用说话人识别，默认 `true` |

返回：

```json
{
  "task_id": "asr-xxxxxxxxxxxx",
  "status": "pending"
}
```

### 3. `get_transcribe_status` — 查询异步任务状态

查询之前提交的异步转写任务进度和结果。任务完成后返回结果格式与 `transcribe_audio` 一致。

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `task_id` | string | 是 | 任务 ID |

返回：

```json
{
  "task_id": "asr-xxxxxxxxxxxx",
  "status": "completed",
  "result": {
    "text": "转写全文（含标点）...",
    "segments": [{ "start": 0.0, "end": 3.2, "text": "...", "speaker": "说话人1" }],
    "speakers": ["说话人1", "说话人2", "说话人3"],
    "duration_seconds": 600.0
  }
}
```

## 支持的音频格式

由于采用 ffmpeg 做预处理，**所有 ffmpeg 能解封装的格式都支持**。转写前统一重采样为 16kHz 单声道 WAV（ASR 标准输入格式）。

### 完整格式列表

| 格式 | 扩展名 | 常见场景 | 说明 |
|------|--------|---------|------|
| MP3 | `.mp3` | 通用录音、语音消息 | 最广泛兼容 |
| WAV | `.wav` | 专业录音、PCM 原始音频 | 无损，文件大 |
| M4A | `.m4a` | iPhone/微信录音、iTunes | AAC 编码，iOS 生态 |
| AAC | `.aac` | 专业录音设备、直播 | 压缩效率高 |
| OGG | `.ogg` | 开源生态、游戏录音 | Vorbis/OPUS 编码 |
| OPUS | `.opus` | 高压缩比录音、WhatsApp | 压缩率最高，质量好 |
| FLAC | `.flac` | 无损录音、归档 | 无损压缩 |
| WMA | `.wma` | Windows 录音、旧设备 | 兼容性一般 |
| AMR | `.amr` | 早期手机录音、语音留言 | 低码率，质量差 |
| WebM | `.webm` | 浏览器录音 | 含 OPUS 音频流 |
| AIFF | `.aiff` | Apple 专业音频 | 无损，生态封闭 |
| PCM | `.pcm` / `.raw` | 裸音频数据 | 无头部信息，需额外参数 |

### 音频指标要求

| 参数 | 要求 | 备注 |
|------|------|------|
| **采样率** | 16kHz (推荐) | WhisperX 内部会重采样，但 16kHz 是最优输入 |
| **声道** | 单声道 (Mono) | 多声道自动混音为单声道 |
| **位深** | 16-bit | ffmpeg 自动转换 |
| **编码** | PCM (WAV) | ffmpeg 自动转码 |
| **最大时长** | 同步: <30min / 异步: 不限 | 超长音频自动使用异步模式 |
| **最大文件** | 同步: <200MB / 异步: 不限 | 大文件建议异步 |

### 异常格式处理

```
MP3 (32kHz, 立体声, 128kbps)
  → ffmpeg: 重采样 16kHz + 混音单声道 + PCM 编码
  → 16kHz / Mono / 16-bit WAV
  → WhisperX 转写
```

所有音频格式在转写前都会经过 ffmpeg 归一化处理，用户无需关心原始格式。

## 核心处理流程

```
                    ┌─────────────────────┐
                    │   音频文件 (URL)      │
                    └────────┬────────────┘
                             │
                             ▼
                    ┌─────────────────────┐
                    │  下载 + 格式转换      │  ffmpeg → 16kHz WAV
                    └────────┬────────────┘
                             │
                  ┌──────────┴──────────┐
                  │                     │
                  ▼                     ▼
         ┌─────────────────┐  ┌─────────────────┐
         │  说话人分离       │  │  语音转写         │
         │  pyannote.audio  │  │  faster-whisper   │
         │                  │  │                  │
         │  输出:           │  │  输出:            │
         │  [{start, end,   │  │  [{start, end,   │
         │    speaker}]     │  │    text}]         │
         └────────┬────────┘  └────────┬─────────┘
                  │                     │
                  └──────────┬──────────┘
                             │
                             ▼
                    ┌─────────────────────┐
                    │  对齐合并             │  将时间戳对齐，每个片段
                    │  (时间戳重叠匹配)      │  标注 speaker 标签
                    └────────┬────────────┘
                             │
                             ▼
                    ┌─────────────────────┐
                    │  标点恢复             │  添加，。？！、等标点
                    │  (punctuation model) │
                    └────────┬────────────┘
                             │
                             ▼
                    ┌─────────────────────┐
                    │  格式化输出           │  json / srt / text
                    └─────────────────────┘
```

### 说话人分离原理

pyannote.audio 的 speaker-diarization-3.1 pipeline 分三步：

1. **语音活动检测 (VAD)**：判断哪些时间段有人说话
2. **声纹嵌入 (Embedding)**：将每个说话片段转换为声纹向量
3. **聚类 (Clustering)**：用谱聚类将相似声纹归为同一说话人，自动编号

输出示例：
```
[{start: 0.0, end: 5.2, speaker: "SPEAKER_01"},
 {start: 5.2, end: 12.8, speaker: "SPEAKER_02"},
 {start: 12.8, end: 18.5, speaker: "SPEAKER_01"}]
```

对齐合并时，对 faster-whisper 的每个文本片段，取时间戳对应的说话人标签。同一说话人的连续片段合并为一段话。

## 语言支持策略

### 支持的语言范围

| 模式 | language 参数 | 适用场景 |
|------|---------------|----------|
| 自动检测 | `auto` | 不确定音频语言，让 Whisper 自动识别 |
| 中文 | `zh` | 纯中文录音（普通话） |
| 英文 | `en` | 纯英文录音 |
| 中英混合 | `multilingual` | 中英文混杂，如技术会议、中英双语课堂 |

### faster-whisper 语言处理

faster-whisper 基于 large-multilingual 模型训练，本身支持 99+ 种语言的识别：

```
auto 模式:   Whisper 先检测语言 → 再用对应语言解码
zh 模式:    强制中文解码，包含中英文混合场景
en 模式:    强制英文解码，仅英文
multilingual: 强制 multilingual 解码，不做语言偏向
```

对于 **中英文混合录音**（如"这个 API 的 response 需要 handle 一下"），推荐使用 `zh` 模式。Whisper 在中文模式下仍能识别嵌入的英文单词和术语，效果优于 `auto`。

### 说话人分离 vs 语言

pyannote.audio 的说话人分离是**语言无关**的——它基于声学特征（音色、音调、语速）区分不同说话人，不依赖语言。同一段音频中，说话人 A 说中文、说话人 B 说英文也能正确分离。

### 标点恢复 vs 语言

标点恢复需要根据语言选择模型：

| 语言 | 标点模型 | 说明 |
|------|----------|------|
| 中文 | `bert-base-chinese-punctuation` | BERT 中文标点，支持，。？！、 |
| 英文 | `whisper-punctuator` | 英文标点，支持 ,.?! |
| 中英混合 | 两者组合判断 | 先按 Unicode 判断文本语言分段，分别恢复标点 |

标点恢复逻辑：

```python
def restore_punctuation(segments, language):
    if language == "zh" or language == "multilingual":
        for seg in segments:
            if contains_chinese(seg.text):
                seg.text = chinese_punctuator.restore(seg.text)
            else:
                seg.text = english_punctuator.restore(seg.text)
    elif language == "en":
        for seg in segments:
            seg.text = english_punctuator.restore(seg.text)
    return segments
```

## 转写引擎对比

### 自托管方案（本地部署）

| 引擎 | 准确率 (WER) | 中文质量 | 速度 | 显存 | 说话人分离 | 标点 | 协议 | 备注 |
|------|-------------|---------|------|------|-----------|------|------|------|
| **faster-whisper** | 8-12% | ★★★★ | 快 (4x实时) | ~2GB(small) | 需外接 | 需外接 | MIT | **默认推荐**，CTranslate2 加速，社区最活跃 |
| **WhisperX** | 8-12% | ★★★★ | 快 (3x实时) | ~2.5GB | **内置** (pyannote) | **内置** | BSD-2 | 比 faster-whisper 多对齐 + 标点 + 说话人，一站式 |
| **SenseVoice** (阿里) | 6-10% | **★★★★★** | **极快 (10x实时)** | ~1.5GB | 需外接 | **内置** | Apache2 | **中文最优**，支持情感识别，多语言含粤语/日语/韩语 |
| **FunASR** (阿里) | 6-10% | **★★★★★** | 快 (5x实时) | ~2GB | **内置** | **内置** | Apache2 | 生产级，VAD + 说话人 + 标点全内置，**中文最强** |
| **Paraformer** | 8-12% | ★★★★ | **极快 (10x+实时)** | ~1.5GB | 需外接 | 需外接 | MIT | 非自回归架构，延迟极低，适合实时场景 |
| **Whisper.cpp** | 8-14% | ★★★★ | 中 (~1x实时) | ~1GB(CPU) | 需外接 | 需外接 | MIT | **CPU 可跑**，无 GPU 首选，ARM/Intel 优化 |
| **OpenAI Whisper** (PyTorch) | 8-12% | ★★★★ | 慢 (0.5x实时) | ~3GB(small) | 需外接 | 需外接 | MIT | baseline，faster-whisper 已全面超越 |
| **Vosk** | 15-25% | ★★ | 快 | <500MB | 不支持 | **内置** | Apache2 | 轻量离线，适合简单指令，复杂场景不推荐 |

### 云 API 方案

| 服务 | 准确率 | 中文质量 | 说话人分离 | 标点 | 价格 | 备注 |
|------|--------|---------|-----------|------|------|------|
| **OpenAI Whisper API** | 7-10% | ★★★★ | 不支持 | **内置** | $0.006/min | 全球最通用，英文最强 |
| **阿里云 ASR** | 5-8% | **★★★★★** | **支持** (8人) | **内置** | ~¥2/小时 | **中文最佳云 API**，支持热词定制 |
| **腾讯云 ASR** | 5-8% | **★★★★★** | **支持** (6人) | **内置** | ~¥1.5/小时 | 性价比高，中文+英文混合好 |
| **Azure Speech** | 6-10% | ★★★★ | **支持** (8人) | **内置** | $0.006/min | 多语种均衡，定制能力强 |
| **Google Cloud STT** | 6-10% | ★★★ | **支持** | **内置** | $0.006/min | 英文最强，中文一般 |

### 综合推荐

| 场景 | 推荐方案 | 理由 |
|------|---------|------|
| 本地部署 · 中文为主 | **FunASR** | 中文准确率最高，VAD+说话人+标点全内置，一套搞定 |
| 本地部署 · 中英混合 | **WhisperX** | 对齐 + 标点 + 说话人集成好，无需拼凑多个模型 |
| 本地部署 · 纯中文 | **SenseVoice** | 推理速度极快，支持情感识别，模型小巧 |
| 本地部署 · 无 GPU | **Whisper.cpp** | CPU 优化最好，ARM/Intel SIMD 加速 |
| 云 API · 中文为主 | **阿里云 ASR** | 性价比高，说话人分离、热词定制都支持 |
| 云 API · 通用 | **OpenAI Whisper API** | 简单，全球可用，英文最强 |

### 对本项目的建议

**优先推荐 WhisperX**，理由：

1. **一站式**：faster-whisper 做转写 → wav2vec2 对齐 → pyannote 说话人分离 → 标点恢复，全流程打通，不需要自己写对齐逻辑
2. **与当前设计兼容**：底层仍用 faster-whisper，只是多了对齐和说话人分离的自动集成
3. **中英文都好**：Whisper 模型基座 + wav2vec2 强制对齐，英文词级时间戳比 faster-whisper 更准

如果**中文占比极高（>90%）**，则改用 **FunASR**，中文优化更极致且生产验证充分。

### WER 说明

Word Error Rate（词错误率）是 ASR 领域标准指标，**数值越低越好**：

$$WER = \frac{\text{替换词} + \text{漏词} + \text{多词}}{\text{参考文本总词数}}$$

#### 直观理解 WER=10%

假设一段录音原文 100 个字，WER=10% 意味着转写结果中大约有 **10 个字出问题**：

```
原文:  今天下午三点钟在会议室召开项目进度评审会议
转写: 今天下午三点钟在会议室召开项目进度评审会议
错字:                         进度→进度的  评→平        (2个替换)
漏字:  今天下午三点钟在会议室召开项目____评审会议          (1个漏词)
多词:  今天下午三点钟在会议室召开项目进度评审的会议        (1个多词)
                                                        合计: 4/36 ≈ 11%
```

**对于中文**，实际字准确率 ≈ 1 - WER，即 WER=10% 对应约 **90% 的字是正确的**。一段 1000 字的会议记录，大约有 900 字正确，100 字需要人工修正。

#### WER 分级及实际体验

| WER | 相当于 | 实际体验 |
|-----|--------|---------|
| **5-8%** | 专业人工转录水平 | 清晰录音、标准普通话/英语，可直接使用 |
| **8-15%** | 良好 | 稍有背景噪音或轻微口音，少量专有名词错误，快速阅读可理解 |
| **15-25%** | 可用 | 明显噪音、较强口音或专业领域术语，需逐段校对 |
| **>25%** | 差 | 不适合生产环境 |

#### 为什么不是 99%？

ASR 做不到 100% 准确的根本原因：

1. **同音字**："权利" vs "权力"，"的得地"——Whisper 靠上下文推测，但无法保证
2. **专有名词**："吴恩达" → 可能转写成"吴恩达"或"吴恩大"，人名/地名/品牌名是 ASR 通病
3. **背景噪音**：键盘声、空调声、多人重叠说话都会干扰识别
4. **口音和语速**：方言口音、语速过快、吞音会导致漏词
5. **标点位置**：语音中没有标点，模型只能根据语气停顿推断

#### 对比参考

| 场景 | 典型 WER |
|------|---------|
| 新闻播音（标准普通话，无噪音） | 3-5% |
| 会议录音（安静会议室，普通话） | 8-12% |
| 微信语音消息（日常环境） | 10-15% |
| 远程会议（有回音/杂音） | 12-18% |
| 多人同时说话 | 20-30% |
| 专业人工转录 | 3-5% |

> **结论**：WER 8-12% 是当前公开可用的 ASR 系统的正常水平，对于会议记录、语音消息等场景完全可用。转写后的文本结合 LLM 做上下文纠错可以进一步降低实际错误率。

## ai 端改动

### 新增模块结构

```
ai/app/asr/
├── __init__.py
├── router.py              # 路由定义
├── service.py             # 编排：下载 → 转写 → 对齐 → 标点
├── transcribe.py          # faster-whisper 封装
├── diarize.py             # pyannote.audio 说话人分离封装
├── aligner.py             # 时间戳对齐 + speaker 标注
├── punctuation.py         # 标点恢复
├── models.py              # Pydantic 请求/响应模型
└── task_manager.py        # 异步任务管理
```

### API 端点

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/asr/transcribe` | 同步转写，完整流程 |
| POST | `/api/asr/transcribe/async` | 提交异步转写任务 |
| GET | `/api/asr/transcribe/{task_id}` | 查询任务状态和结果 |

### 同步流程代码示意

```python
async def transcribe(audio_url: str, language: str, speaker_detection: bool):
    # 1. 下载音频
    audio_path = await download_audio(audio_url)
    try:
        # 2. 转写 (faster-whisper)
        segments = await transcribe_audio(audio_path, language)
        
        if speaker_detection:
            # 3. 说话人分离 (pyannote.audio)
            diarization = await diarize_speakers(audio_path)
            
            # 4. 对齐合并
            segments = align_speakers(segments, diarization)
        
        # 5. 标点恢复
        segments = restore_punctuation(segments, language)
        
        # 6. 格式化
        return format_output(segments, language)
    finally:
        audio_path.unlink(missing_ok=True)
```

## 核心技术选型

| 层 | 方案 | 原因 |
|----|------|------|
| **转写引擎** | **WhisperX** | faster-whisper + wav2vec2 对齐 + pyannote 说话人分离 + 标点恢复，一站式集成 |
| **说话人分离** | **WhisperX 内置 (pyannote.audio)** | 自动与转写结果对齐，不需要手写合并逻辑 |
| **标点恢复** | **WhisperX 内置** | 支持中英文标点，与转写流程一体 |
| **音频处理** | ffmpeg (subprocess) | 格式转换最成熟，系统级工具 |
| **HTTP 下载** | httpx (ai 已有) | 异步流式下载，不阻塞 |
| **异步任务** | asyncio + 内存 TaskManager | 轻量，ai 重启后任务丢失可接受 |
| **Java 插件** | `java.net.http.HttpClient` | 零依赖，JDK 11+ 自带 |

## 依赖变更

### ai requirements.txt 新增

```
whisperx>=3.2.0               # 一站式转写：ASR + 对齐 + 说话人分离 + 标点
torch>=2.0.0                  # PyTorch
torchaudio>=2.0.0             # PyTorch 音频处理
```

WhisperX 内部依赖会带上来：
- `faster-whisper`（转写引擎）
- `pyannote.audio`（说话人分离）
- `punct`（标点恢复）

### 系统依赖

```
ffmpeg                        # 音频格式转换（可能已有）
```

### HuggingFace Token

WhisperX 的说话人分离功能依赖 pyannote.audio，需要 HuggingFace 登录：

```bash
huggingface-cli login --token YOUR_TOKEN
```

配置到环境变量：

```yaml
# ai .env 或环境变量
HF_TOKEN=hf_xxxxxxxxxxxx
```

## 硬件资源要求

### 模型存储

| 模型 | 磁盘 | 显存 (GPU) | 说明 |
|------|------|-----------|------|
| WhisperX small (默认) | ~2.5 GB | ~2.5 GB | 转写 + 对齐 + 说话人分离 + 标点，全功能 |
| WhisperX base (轻量) | ~1.5 GB | ~1.5 GB | 快速模式，精度略降 |
| WhisperX large-v3 (高精度) | ~6 GB | ~6 GB | 最高精度，显存不足时自动 fallback 到 CPU |
| **额外: 标点模型** | ~0.5 GB | ~0.5 GB | 中文 + 英文双模型 |

### 部署配置推荐

| 配置 | CPU | 内存 | GPU | 显存 | 磁盘 | 转写速度 | 适用场景 |
|------|-----|------|-----|------|------|---------|---------|
| **最低配置** | 4 核 | 8 GB | 无 | - | 10 GB | 0.3-0.5x 实时 | 开发测试，短音频 |
| **推荐配置** | 8 核 | 16 GB | NVIDIA T4/RTX 3060 | 8 GB | 20 GB | 3-5x 实时 | 日常使用，中小团队 |
| **生产配置** | 16 核 | 32 GB | NVIDIA A10/RTX 4090 | 24 GB | 50 GB | 8-15x 实时 | 高并发，长音频 |
| **高性能** | 32 核 | 64 GB | NVIDIA A100 | 40 GB | 100 GB | 20-30x 实时 | 大规模生产部署 |

### 各场景资源占用明细

#### 场景 A：全功能（转写 + 说话人分离 + 标点）

```
内存: ~6 GB (模型加载) + ~2 GB (音频缓存) = ~8 GB
显存: ~3 GB (WhisperX small + pyannote)
磁盘: ~3 GB (模型文件)
首次加载: ~30-60 秒（从磁盘加载模型到 GPU）
```

#### 场景 B：仅转写（speaker_detection=false）

```
内存: ~3 GB (模型加载) + ~1 GB (音频缓存) = ~4 GB
显存: ~2 GB (WhisperX small)
磁盘: ~2.5 GB (WhisperX 模型)
首次加载: ~10-20 秒
```

#### 场景 C：纯 CPU 运行（无 GPU）

```
内存: ~8 GB (模型加载) + ~2 GB (音频缓存) = ~10 GB
显存: 无
磁盘: ~3 GB (模型文件)
转写速度: 0.3-0.5x 实时（1 分钟音频需 2-3 分钟转写）
说话人分离: 0.2-0.3x 实时（CPU 上较慢）
```

### 并发能力估算

| 配置 | 并发数 | 单次转写耗时 (10min 音频) |
|------|--------|------------------------|
| 无 GPU, 8GB RAM | 1-2 (排队) | 20-30 min |
| T4/RTX3060, 8GB VRAM | 1-2 | 2-3 min |
| A10/RTX4090, 24GB VRAM | 3-5 | 1-2 min |
| A100, 40GB VRAM | 8-10 | 30-60 sec |

> **注意**：WhisperX 的说话人分离步骤（pyannote.audio）在 GPU 上约耗时音频时长的 0.1-0.2 倍，在 CPU 上约 0.5-1 倍。如果对响应时间敏感，建议始终使用 GPU。

### 磁盘空间估算

| 文件 | 大小 | 说明 |
|------|------|------|
| WhisperX small 模型 | ~2.5 GB | 默认模型 |
| pyannote 模型 | ~0.4 GB | 说话人分离 |
| 标点模型 | ~0.5 GB | 中英文 |
| 音频缓存 (临时) | ~0.5 GB | 下载的音频文件，转写后自动清理 |
| **总计** | **~4 GB** | |

### 模型配置建议

```python
# WhisperX 配置示例
model = whisperx.load_model(
    "small",                # 模型大小: tiny/base/small/medium/large-v3
    device="cuda",          # "cuda" 或 "cpu"
    compute_type="float16", # float16 / int8_float16 / int8 (越量化越省显存)
    language="zh",          # 指定语言可减少模型加载量
)

# 量化级别对显存的影响（small 模型）:
#   float16  → ~2.5 GB (推荐，平衡精度和显存)
#   int8     → ~1.5 GB (显存不足时使用)
#   int8_float16 → ~1.8 GB (混合量化)
```

如果不启用说话人识别（`speaker_detection=false`），只需 WhisperX 模型，资源减半。

## 实现步骤

| 步骤 | 内容 | 预估 |
|------|------|------|
| 1 | ai 安装依赖：`pip install whisperx torch torchaudio` + ffmpeg | 0.5h |
| 2 | 配置 HuggingFace Token，下载模型验证 | 0.5h |
| 3 | ai ASR 模块：router + service + task_manager | 2h |
| 4 | 在 ai `main.py` 中注册 ASR 路由 | 0.5h |
| 5 | 生成 audio-transcription 插件代码 | 0.5h |
| 6 | DB 迁移追加种子数据 + 更新 deploy_market.py | 0.5h |
| 7 | 构建、上架、安装、测试 | 1h |

## 备选方案对比

### 说话人分离方案

| 方案 | 优点 | 缺点 |
|------|------|------|
| **pyannote.audio（推荐）** | 开源免费，准确率高，HuggingFace 生态 | 需 HF Token，首次需下载模型 |
| **阿里云 ASR 说话人分离** | 调用简单，中文优化好 | 按量付费，音频需上传云端 |
| **Azure Speech 说话人分离** | 准确率高，支持 8 通道 | 按量付费 |

### 标点恢复方案

本项目采用中英文双模型策略：

| 方案 | 语言 | 优点 | 缺点 |
|------|------|------|------|
| **bert-base-chinese-punctuation** | 中文 | 准确率高，支持，。？！、 | ~400MB 模型 |
| **whisper-punctuator** | 英文 | 专为 ASR 设计，轻量 | 中文支持差 |
| **中英组合（选用）** | 混合 | 按 Unicode 判断语言分段，分别处理 | 边界处可能不流畅 |
| **正则+规则** | 通用 | 零依赖 | 效果差，无法处理复杂句式 |

## 注意事项

- 说话人分离不是 100% 准确，重叠说话、背景噪音会影响效果
- 短音频（<10s）说话人分离意义不大，自动跳过
- 说话人数量不需要预设，pyannote 自动聚类
- 转写 + 说话人分离的总耗时 ≈ 音频时长的 0.5-2 倍（取决于 GPU/CPU）
- 标点恢复在 GPU 上更快，但 CPU 也可接受（通常 <100ms/段）
- 音频来源：用户上传文件（通过 S3 存储服务提供 URL）、IM 语音消息链接、会议录制文件

> **Python 插件系统设计详见独立文档**：[Python插件宿主设计.md](../Python插件宿主设计.md)
