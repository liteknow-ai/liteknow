# 语音转写引擎抽象：FunASR + WhisperX 双引擎支持

## Context

当前录音转写插件硬编码使用 WhisperX，中文转写效果不理想（噪声大、同音字错、标点差）。引入阿里 FunASR 引擎作为默认引擎（Paraformer 中文模型 + CAM++ 说话人识别 + ct-punc 标点）。通过上层抽象支持两个引擎的配置切换，默认使用 FunASR。

## 设计：引擎抽象层

```
plugin.py
  │
  ├── get_config_schema() → engine/device/whisperx_model_size 等配置定义
  ├── on_activate(config) → create_engine(engine_type) → engine.initialize(config)
  │                           │
  │                    service.set_engine(engine)     ← 注入到 service 层
  │
service.py → transcribe()
  │
  ├── download_audio()
  ├── _convert_to_wav()
  └── engine.transcribe(wav_path, language, speaker_detection)
           │
    ┌──────┴──────┐
    │             │
WhisperXEngine  FunASREngine
    │             │
  transcribe     AutoModel.generate()
  diarize        (内置 VAD/标点/说话人)
  punctuate
```

### Engine 接口 (`engines/base.py`)

```python
@dataclass
class EngineSegment:
    start: float
    end: float
    text: str
    speaker: str | None = None

@dataclass
class EngineResult:
    segments: list[EngineSegment]
    full_text: str
    language: str
    duration_seconds: float = 0.0

class TranscriptionEngine(ABC):
    async def initialize(self, config: dict)    # 加载模型
    async def transcribe(self, audio_path, language, speaker_detection) -> EngineResult
    async def cleanup(self)                      # 释放资源
```

### 工厂 (`engines/__init__.py`)

```python
def create_engine(engine_type: str) -> TranscriptionEngine:
    if engine_type == "whisperx": return WhisperXEngine()
    if engine_type == "funasr":   return FunASREngine()
    raise ValueError(...)
```

## 变更清单

### 新增文件

| 文件 | 说明 |
|------|------|
| `engines/__init__.py` | 导出 `create_engine()`, `TranscriptionEngine`, `EngineResult`, `EngineSegment` |
| `engines/base.py` | `TranscriptionEngine` ABC + `EngineSegment`/`EngineResult` 数据类 |
| `engines/whisperx_engine.py` | `WhisperXEngine` — 包装现有 transcribe/diarize/punctuation 模块 |
| `engines/funasr_engine.py` | `FunASREngine` — 调用 funasr.AutoModel |

### 修改文件

| 文件 | 变更 |
|------|------|
| `plugin.py` | 新增 `get_config_schema()` → 引擎选择 + 参数；`on_activate()` 创建引擎并注入 service；`on_deactivate()` 清理引擎 |
| `service.py` | 新增模块级 `_engine` + `set_engine()`；`transcribe()` 改为委托 `engine.transcribe()`；移除设备 env var 逻辑 |
| `tests/test_service.py` | 更新 mock 路径，适配 engine 注入模式 |
| `tests/conftest.py` | 新增 `FakeEngine` fixture（替代原有 mock 链） |
| `pyproject.toml` | 新增 `funasr` 依赖 |

### 不修改文件

`models.py`、`routes.py`、`task_manager.py`、`aligner.py`、`transcribe.py`、`diarize.py`、`punctuation.py`、`mcp_server.py`

## 详细变更

### 1. `engines/base.py` — 接口定义

```python
from dataclasses import dataclass, field
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Optional


@dataclass
class EngineSegment:
    start: float
    end: float
    text: str
    speaker: Optional[str] = None


@dataclass
class EngineResult:
    segments: list[EngineSegment]
    full_text: str
    language: str
    duration_seconds: float = 0.0


class TranscriptionEngine(ABC):
    @abstractmethod
    async def initialize(self, config: dict) -> None:
        """加载模型，分配资源。在插件激活时调用。"""
        ...

    @abstractmethod
    async def transcribe(
        self,
        audio_path: Path,
        language: str,
        speaker_detection: bool,
    ) -> EngineResult:
        """转写音频文件，返回分段结果。"""
        ...

    @abstractmethod
    async def cleanup(self) -> None:
        """释放资源。在插件停用时调用。"""
        ...
```

### 2. `engines/whisperx_engine.py`

包装现有的 `transcribe.py` / `diarize.py` / `punctuation.py` / `aligner.py`：

```python
class WhisperXEngine(TranscriptionEngine):
    def __init__(self):
        self._device = "cpu"
        self._language = None

    async def initialize(self, config: dict):
        self._device = config.get("device", "cuda" if os.path.exists("/usr/local/cuda") else "cpu")
        model_size = config.get("whisperx_model_size", "small")
        compute_type = config.get("compute_type", "float16" if self._device == "cuda" else "int8")
        language = config.get("language")
        from ..transcribe import get_model
        get_model(model_size=model_size, device=self._device,
                  compute_type=compute_type, language=language)

    async def transcribe(self, audio_path, language, speaker_detection):
        from ..transcribe import transcribe_audio
        from ..diarize import diarize_speakers
        from ..punctuation import restore_punctuation
        from ..aligner import align_speakers

        raw_segments, full_text, detected_lang = await transcribe_audio(
            audio_path, language, device=self._device)
        duration = _estimate_duration(audio_path)
        diarization = await diarize_speakers(audio_path, device=self._device) \
            if speaker_detection and duration >= 10.0 else []
        if diarization:
            raw_segments = align_speakers(raw_segments, diarization)
        else:
            for s in raw_segments:
                s["speaker"] = None
        lang = detected_lang if language == "auto" else language
        raw_segments = restore_punctuation(raw_segments, lang)
        segments = [EngineSegment(...) for s in raw_segments]
        return EngineResult(segments=segments, full_text=full_text, language=lang, duration_seconds=round(duration, 1))

    async def cleanup(self):
        from ..transcribe import unload_model
        unload_model()
```

`_estimate_duration()` 提取为共享工具函数，从 WAV 文件大小估算时长。

### 3. `engines/funasr_engine.py`

```python
class FunASREngine(TranscriptionEngine):
    def __init__(self):
        self._model = None
        self._device = "cpu"

    async def initialize(self, config: dict):
        self._device = config.get("device", "cpu")
        model_name = config.get("funasr_model", "paraformer-zh")
        use_spk = config.get("funasr_speaker_diarization", True)

        from funasr import AutoModel
        self._model = AutoModel(
            model=model_name,
            vad_model="fsmn-vad",
            punc_model="ct-punc",
            spk_model="cam++" if use_spk else None,
            spk_mode="punc_segment",
            device=self._device,
        )

    async def transcribe(self, audio_path, language, speaker_detection):
        result = self._model.generate(
            input=str(audio_path),
            batch_size_s=300,
            sentence_timestamp=True,
        )[0]

        # FunASR output has sentence_info with speaker + timestamp
        raw_text = result.get("text", "")
        sentence_info = result.get("sentence_info", [])

        # Clean SenseVoice tags if present
        try:
            from funasr.utils.postprocess_utils import rich_transcription_postprocess
            raw_text = rich_transcription_postprocess(raw_text)
        except ImportError:
            pass

        segments = []
        for seg in sentence_info:
            segments.append(EngineSegment(
                start=seg.get("start", 0) / 1000,   # ms → s
                end=seg.get("end", 0) / 1000,
                text=seg.get("text", "").strip(),
                speaker=f"说话人{seg.get('spk', 0)}" if speaker_detection and "spk" in seg else None,
            ))

        if not segments:
            segments.append(EngineSegment(start=0, end=0, text=raw_text.strip()))

        full_text = "".join(s.text for s in segments)
        duration = _estimate_duration(audio_path)
        detected_lang = "zh"  # FunASR paraformer-zh is Chinese-specific

        return EngineResult(segments=segments, full_text=full_text, language=detected_lang, duration_seconds=round(duration, 1))

    async def cleanup(self):
        import torch, gc
        self._model = None
        torch.cuda.empty_cache()
        gc.collect()
```

### 4. `plugin.py`

```python
class AudioTranscriptionPlugin(BasePlugin):
    def get_config_schema(self) -> list[ConfigFieldDef]:
        return [
            ConfigFieldDef(key="engine", label="转写引擎", type="select",
                           required=True, default_value="funasr",
                           options=[
                               {"label": "FunASR (阿里语音识别)", "value": "funasr"},
                               {"label": "WhisperX (本地GPU)", "value": "whisperx"},
                           ]),
            ConfigFieldDef(key="device", label="计算设备", type="select",
                           default_value="cpu",
                           options=[
                               {"label": "CPU", "value": "cpu"},
                               {"label": "CUDA (GPU)", "value": "cuda"},
                           ]),
            ConfigFieldDef(key="whisperx_model_size", label="WhisperX 模型大小", type="select",
                           default_value="small",
                           options=[...]),
            ConfigFieldDef(key="funasr_model", label="FunASR 模型", type="select",
                           default_value="paraformer-zh",
                           options=[...]),
        ]

    async def on_activate(self, config: dict | None = None):
        config = config or {}
        engine_type = config.get("engine", "funasr")
        engine = create_engine(engine_type)
        await engine.initialize(config)
        set_transcribe_engine(engine)

    async def on_deactivate(self):
        engine = get_transcribe_engine()
        await engine.cleanup()
        set_transcribe_engine(None)
```

### 5. `service.py` — 重构

```python
_engine: TranscriptionEngine | None = None

def set_transcribe_engine(engine: TranscriptionEngine | None):
    global _engine
    _engine = engine

def get_transcribe_engine() -> TranscriptionEngine:
    if _engine is None:
        raise RuntimeError("Transcription engine not initialized")
    return _engine

async def transcribe(audio_url, language="auto", speaker_detection=True, response_format="json"):
    engine = get_transcribe_engine()
    tmp_dir = Path(tempfile.mkdtemp(prefix="asr_"))
    try:
        source_ext = _infer_ext_from_url(audio_url) or ".mp3"
        source_path = tmp_dir / f"audio{source_ext}"
        await download_audio(audio_url, source_path)
        wav_path = _convert_to_wav(source_path)

        result = await engine.transcribe(wav_path, language, speaker_detection)

        segments = [Segment(
            start=s.start, end=s.end, text=s.text, speaker=s.speaker
        ) for s in result.segments]

        if response_format == "srt":
            final_text = _format_as_srt(segments)
        elif response_format == "text":
            final_text = "\n".join(s.text for s in segments)
        else:
            final_text = result.full_text

        return TranscribeResponse(
            text=final_text,
            segments=segments if response_format == "json" else [],
            speakers=_collect_speakers_from_segments(segments),
            language=result.language,
            duration_seconds=result.duration_seconds,
        )
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
```

### 6. `pyproject.toml` — 新增依赖

```toml
[project]
dependencies = [
    "funasr>=1.0.0",
    # ... 原有依赖
]
```

初始化时 `funasr` 自动下载 `paraformer-zh` + `fsmn-vad` + `ct-punc` + `cam++` 模型。

## 验证

1. **单元测试**：`pytest tests/` — 通过 mock 测试 WhisperXEngine + FunASREngine 接口
2. **引擎切换**：插件配置 `engine: "funasr"` → 激活时加载 FunASR；配置 `engine: "whisperx"` → 加载 WhisperX
3. **默认引擎**：不传 config 时默认使用 FunASR，设备 CPU
4. **转写质量**：用同一段中文录音分别测试两个引擎，FunASR 中文效果应明显优于 WhisperX-small
5. **回退**：FunASR 安装失败（无网络/无模型），应能切回 WhisperX；WhisperX 无 GPU 时自动使用 CPU int8
