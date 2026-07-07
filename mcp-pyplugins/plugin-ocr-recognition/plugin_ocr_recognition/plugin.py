"""OcrRecognitionPlugin — entry point for mcp-pyhost discovery."""

from mcp_pyplugin_base import BasePlugin


class OcrRecognitionPlugin(BasePlugin):
    """OCR 识别插件 — 基于 PaddleOCR，支持文字识别/版面分析/表格识别/PDF。

    插件元数据和配置结构定义在 plugin.json 中。
    工具通过 MCP 协议暴露（定义在 mcp-pyhost mcp_server.py 的 _get_ocr_tools()）。
    """

    async def on_activate(self, config: dict | None = None):
        """预加载 PaddleOCR 模型到 GPU。"""
        from .ocr_engine import get_engine

        use_gpu = (config or {}).get("use_gpu", True)
        lang = (config or {}).get("lang", "ch")

        get_engine(use_gpu=use_gpu, lang=lang)

    async def on_deactivate(self):
        """释放 GPU 显存。"""
        from .ocr_engine import unload_engine

        unload_engine()
