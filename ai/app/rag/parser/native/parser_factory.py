"""解析器工厂"""

from typing import Dict, Type, List, Optional

from ...chunk.models import DocumentType
from ...chunk.config.chunk_config import ChunkConfig
from .base_parser import BaseParser


class ParserFactory:
    """解析器工厂

    根据文档类型返回对应解析器实例
    支持传入ChunkConfig以启用大文档处理优化
    """

    _parsers: Dict[DocumentType, Type[BaseParser]] = {}
    _instances: Dict[DocumentType, BaseParser] = {}
    _config: Optional[ChunkConfig] = None

    def __init__(self, config: Optional[ChunkConfig] = None):
        self._config = config
        # 延迟导入避免循环依赖
        self._register_parsers()

    def _register_parsers(self):
        """注册所有解析器"""
        from .excel_parser import ExcelParser
        from .word_parser import WordParser
        from .pdf_parser import PDFParser
        from .markdown_parser import MarkdownParser
        from .ppt_parser import PPTParser
        from .text_parser import TextParser
        from .json_parser import JSONParser
        from .rtf_parser import RTFParser
        from .image_parser import ImageParser

        self._parsers = {
            DocumentType.EXCEL: ExcelParser,
            DocumentType.CSV: ExcelParser,
            DocumentType.WORD: WordParser,
            DocumentType.PDF: PDFParser,
            DocumentType.MARKDOWN: MarkdownParser,
            DocumentType.PPT: PPTParser,
            DocumentType.TEXT: TextParser,
            DocumentType.JSON: JSONParser,
            DocumentType.RTF: RTFParser,
            DocumentType.IMAGE: ImageParser,
        }

    def get_parser(self, doc_type: DocumentType) -> BaseParser:
        """获取解析器实例（单例）

        如果解析器支持ChunkConfig参数，则传入配置
        """
        if doc_type not in self._instances:
            parser_class = self._parsers.get(doc_type)
            if parser_class:
                # 尝试传入config参数（如果解析器支持）
                try:
                    if self._config:
                        self._instances[doc_type] = parser_class(config=self._config)
                    else:
                        self._instances[doc_type] = parser_class()
                except TypeError:
                    # 解析器不支持config参数，使用默认构造
                    self._instances[doc_type] = parser_class()
            else:
                # 默认使用文本解析器
                from .text_parser import TextParser
                self._instances[doc_type] = TextParser()

        return self._instances[doc_type]

    def get_supported_types(self) -> List[DocumentType]:
        """获取所有支持的文档类型"""
        return list(self._parsers.keys())


__all__ = ["ParserFactory"]