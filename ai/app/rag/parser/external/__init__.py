"""外部解析器模块

支持外部解析器：
- MinerU: mineru_parser.py（高精度，公式/表格/扫描文档）
- Docling: docling_parser.py（企业级，多格式/图表）

统一输出 StructuredDoc，与下游分块逻辑兼容
"""
from .mineru_parser import MinerUParser
from .docling_parser import DoclingParser
from .external_parser_factory import ExternalParserFactory

__all__ = [
    "MinerUParser",
    "DoclingParser",
    "ExternalParserFactory",
]