"""AudioTranscriptionPlugin — entry point for mcp-pyhost discovery."""

import logging

from mcp_pyplugin_base import BasePlugin
from .engines import create_engine
from .service import get_transcribe_engine, set_transcribe_engine

logger = logging.getLogger(__name__)


class AudioTranscriptionPlugin(BasePlugin):
    """录音转写插件 — 支持 FunASR / WhisperX 双引擎切换。

    插件元数据和配置结构定义在 plugin.json 中。
    工具通过 MCP 协议暴露（定义在 mcp-pyhost mcp_server.py 的 _get_audio_transcription_tools()）。
    """

    async def on_activate(self, config: dict | None = None):
        """初始化所选引擎并注入到 service 层。"""
        cfg = config or {}
        engine_type = cfg.get("engine", "funasr")

        logger.info("Activating audio-transcription plugin: engine=%s", engine_type)

        engine = create_engine(engine_type)
        await engine.initialize(cfg)
        set_transcribe_engine(engine)

        logger.info("Audio-transcription plugin activated with engine: %s", engine_type)

    async def on_deactivate(self):
        """清理引擎资源。"""
        try:
            engine = get_transcribe_engine()
            await engine.cleanup()
        except RuntimeError:
            pass  # engine was never initialized
        set_transcribe_engine(None)

        logger.info("Audio-transcription plugin deactivated")
