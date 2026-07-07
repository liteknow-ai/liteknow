"""外部解析器工厂

支持多解析器插件化：MinerU、Docling、内置解析器

选择逻辑：
1. 配置指定 parser_type: mineru/docling/native/auto
2. auto模式：根据文档特征智能选择
3. 解析失败自动降级到 native

统一输出：所有解析器最终输出 StructuredDoc
"""
from typing import Optional, Dict, Any
from loguru import logger

from ...chunk.models import DocumentType, StructuredDoc
from ...chunk.config.chunk_config import ParserConfig
from ..native.base_parser import BaseParser
from ..native.parser_factory import ParserFactory


class ExternalParserFactory:
    """外部解析器工厂

    支持 MinerU/Docling/Native 三种解析器
    """

    # 解析器名称映射
    PARSER_NAMES = {
        "native": "内置解析器（Native）",
        "mineru": "MinerU高精度解析器",
        "docling": "Docling企业级解析器",
    }

    def __init__(self, config: Optional[ParserConfig] = None):
        # 如果没有传入配置，从 settings.yaml 加载
        if config is None:
            config = ParserConfig.from_settings()
        self.config = config
        self.native_factory = ParserFactory()

        # 打印解析器配置
        logger.info(f"[ParserFactory] 配置解析器类型: {self.config.type}")
        if self.config.type == "auto":
            logger.info("[ParserFactory] auto模式将根据文档类型自动选择最佳解析器")

        # 检测外部解析器是否可用
        self._mineru_available = self._check_mineru_available()
        self._docling_available = self._check_docling_available()

        # 打印解析器可用性状态
        self._log_parser_availability()

    def _log_parser_availability(self):
        """打印解析器可用性状态"""
        status_lines = [
            f"[ParserFactory] 解析器可用性检测:",
            f"  ├─ Native (内置): ✓ 可用",
            f"  ├─ MinerU: {'✓ 可用' if self._mineru_available else '✗ 不可用'}",
            f"  └─ Docling: {'✓ 可用' if self._docling_available else '✗ 不可用'}",
        ]
        for line in status_lines:
            logger.info(line)

        if not self._mineru_available and not self._docling_available:
            logger.warning("[ParserFactory] 外部解析器均不可用，将使用内置解析器")

    def _check_mineru_available(self) -> bool:
        """检查 MinerU 是否可用（完整检查）"""
        try:
            # 检查本地安装或服务可用性
            if self.config.mineru_server_url:
                import requests
                resp = requests.get(f"{self.config.mineru_server_url.rstrip('/')}/health", timeout=5)
                return resp.status_code == 200
            else:
                # 检查本地包
                from magic_pdf.integrations.rag.api import inference, RagDocumentReader
                logger.debug("[ParserFactory] MinerU RAG Integration API 检查通过")

                # 检查模型文件是否存在
                import os
                # 从 magic-pdf.json 获取模型目录
                try:
                    import json
                    config_path = os.path.expanduser("~") + "/magic-pdf.json"
                    if os.path.exists(config_path):
                        with open(config_path) as f:
                            mineru_config = json.load(f)
                            model_dir = mineru_config.get("model-dir", "./models")
                    else:
                        model_dir = "./models"

                    # 检查关键模型文件
                    yolo_path = os.path.join(model_dir, "MFD", "YOLO", "yolo_v8_ft.pt")
                    if not os.path.exists(yolo_path):
                        logger.warning(f"[ParserFactory] MinerU模型不存在: {yolo_path}")
                        return False

                    logger.debug(f"[ParserFactory] MinerU模型检查通过: {model_dir}")
                    return True

                except Exception as e:
                    logger.warning(f"[ParserFactory] MinerU模型检查失败: {e}")
                    return False

        except Exception as e:
            logger.warning(f"[ParserFactory] MinerU检查失败: {e}")
            return False

    def _check_docling_available(self) -> bool:
        """检查 Docling 是否可用（完整检查）"""
        try:
            if self.config.docling_server_url:
                import requests
                resp = requests.get(f"{self.config.docling_server_url.rstrip('/')}/health", timeout=5)
                return resp.status_code == 200
            else:
                # 检查本地包
                from docling.document_converter import DocumentConverter
                logger.debug("[ParserFactory] Docling DocumentConverter 检查通过")

                # 检查模型是否已下载
                import os
                cache_dir = os.path.expanduser("~/.cache/huggingface/hub")
                docling_models = os.path.join(cache_dir, "models--docling-project--docling-models")

                if not os.path.exists(docling_models):
                    logger.warning(f"[ParserFactory] Docling模型未下载: {docling_models}")
                    return False

                logger.debug(f"[ParserFactory] Docling模型已下载: {docling_models}")
                return True

        except Exception as e:
            logger.warning(f"[ParserFactory] Docling检查失败: {e}")
            return False

    def get_parser(
        self,
        parser_type: str,
        doc_type: DocumentType,
        config: Optional[ParserConfig] = None,
    ) -> BaseParser:
        """获取解析器

        Args:
            parser_type: native/mineru/docling/auto
            doc_type: 文件格式类型（PDF/WORD等）
            config: 解析器配置

        Returns:
            解析器实例
        """
        config = config or self.config
        effective_type = parser_type or config.type

        # 打印解析器选择决策
        logger.info(f"[ParserFactory] 文档类型: {doc_type.value}, 请求解析器类型: {effective_type}")

        # native模式：直接使用内置解析器
        if effective_type == "native":
            logger.info(f"[ParserFactory] >>> 使用 {self.PARSER_NAMES['native']} <<<")
            return self._get_native_parser(doc_type)

        # mineru模式：使用MinerU解析器
        if effective_type == "mineru":
            if not self._mineru_available:
                logger.warning(f"[ParserFactory] MinerU不可用，降级到 {self.PARSER_NAMES['native']}")
                return self._get_native_parser(doc_type)
            logger.info(f"[ParserFactory] >>> 使用 {self.PARSER_NAMES['mineru']} <<<")
            return self._get_mineru_parser(doc_type, config)

        # docling模式：使用Docling解析器
        if effective_type == "docling":
            if not self._docling_available:
                logger.warning(f"[ParserFactory] Docling不可用，降级到 {self.PARSER_NAMES['native']}")
                return self._get_native_parser(doc_type)
            logger.info(f"[ParserFactory] >>> 使用 {self.PARSER_NAMES['docling']} <<<")
            return self._get_docling_parser(doc_type, config)

        # auto模式：智能选择
        if effective_type == "auto":
            return self._auto_select_parser(doc_type, config)

        # 兜底：native
        logger.warning(f"[ParserFactory] 未知的解析器类型 '{effective_type}'，使用 {self.PARSER_NAMES['native']}")
        return self._get_native_parser(doc_type)

    def _get_native_parser(self, doc_type: DocumentType) -> BaseParser:
        """获取内置解析器"""
        parser = self.native_factory.get_parser(doc_type)
        logger.info(f"[ParserFactory] Native解析器类: {parser.__class__.__name__}")
        return parser

    def _get_mineru_parser(self, doc_type: DocumentType, config: ParserConfig) -> BaseParser:
        """获取 MinerU 解析器"""
        from .mineru_parser import MinerUParser
        mode = "服务模式" if config.mineru_server_url else "SDK模式"
        logger.info(f"[ParserFactory] MinerU {mode}, backend={config.mineru_backend}")
        return MinerUParser(config)

    def _get_docling_parser(self, doc_type: DocumentType, config: ParserConfig) -> BaseParser:
        """获取 Docling 解析器"""
        from .docling_parser import DoclingParser
        mode = "服务模式" if config.docling_server_url else "SDK模式"
        logger.info(f"[ParserFactory] Docling {mode}, pipeline={config.docling_pipeline}")
        return DoclingParser(config)

    def _auto_select_parser(self, doc_type: DocumentType, config: ParserConfig) -> BaseParser:
        """自动选择解析器

        根据文档特征和可用性智能选择
        """
        logger.info(f"[ParserFactory] auto模式智能选择（文档类型: {doc_type.value}）")

        # PDF文档：优先检查外部解析器
        if doc_type == DocumentType.PDF:
            # MinerU擅长：公式、表格、扫描文档
            if self._mineru_available:
                logger.info(f"[ParserFactory] auto选择: {self.PARSER_NAMES['mineru']} (PDF最佳)")
                return self._get_mineru_parser(doc_type, config)

            # Docling擅长：图表、企业文档
            if self._docling_available:
                logger.info(f"[ParserFactory] auto选择: {self.PARSER_NAMES['docling']} (PDF次选)")
                return self._get_docling_parser(doc_type, config)

        # Word/Excel/PPT：Docling更擅长
        if doc_type in [DocumentType.WORD, DocumentType.EXCEL, DocumentType.PPT]:
            if self._docling_available:
                logger.info(f"[ParserFactory] auto选择: {self.PARSER_NAMES['docling']} ({doc_type.value}最佳)")
                return self._get_docling_parser(doc_type, config)

        # 兜底：native
        logger.info(f"[ParserFactory] auto选择: {self.PARSER_NAMES['native']} (兜底)")
        return self._get_native_parser(doc_type)

    def parse_with_fallback(
        self,
        file_path: str,
        doc_type: DocumentType,
        metadata: Dict[str, Any] = None,
        progress_callback: Optional[callable] = None,
    ) -> StructuredDoc:
        """解析文档（支持降级）

        Args:
            file_path: 文件路径
            doc_type: 文件格式类型
            metadata: 元数据
            progress_callback: 进度回调

        Returns:
            StructuredDoc
        """
        parser = self.get_parser(
            parser_type=self.config.type,
            doc_type=doc_type,
            config=self.config,
        )

        parser_name = parser.__class__.__name__
        logger.info(f"[ParserFactory] 开始解析: {parser_name}, 文件: {file_path}")

        try:
            result = parser.parse(file_path, metadata, progress_callback)

            # 如果解析失败且启用了降级
            if result.parse_status != "success" and self.config.enable_fallback:
                logger.warning(f"[ParserFactory] {parser_name} 解析失败，降级到 {self.PARSER_NAMES['native']}")
                native_parser = self._get_native_parser(doc_type)
                result = native_parser.parse(file_path, metadata, progress_callback)
                logger.info(f"[ParserFactory] 降级解析完成: {result.parse_status}")

            return result

        except Exception as e:
            logger.error(f"[ParserFactory] {parser_name} 解析异常: {e}")

            if self.config.enable_fallback:
                logger.info(f"[ParserFactory] 异常降级到 {self.PARSER_NAMES['native']}")
                native_parser = self._get_native_parser(doc_type)
                return native_parser.parse(file_path, metadata, progress_callback)

            raise


__all__ = ["ExternalParserFactory"]