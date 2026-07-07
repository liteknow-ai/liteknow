"""内置解析器模块（自研）

支持文档格式：
- PDF: pdf_parser.py（PyMuPDF + 流式处理）
- Word: word_parser.py（python-docx + XML迭代）
- Excel: excel_parser.py（openpyxl）
- PPT: ppt_parser.py（python-pptx）
- Markdown: markdown_parser.py
- JSON: json_parser.py
- Text: text_parser.py
- RTF: rtf_parser.py
- Image: image_parser.py
"""
from .base_parser import BaseParser
from .parser_factory import ParserFactory
from .pdf_parser import PDFParser
from .word_parser import WordParser
from .excel_parser import ExcelParser
from .markdown_parser import MarkdownParser
from .ppt_parser import PPTParser
from .json_parser import JSONParser
from .text_parser import TextParser
from .rtf_parser import RTFParser
from .image_parser import ImageParser

__all__ = [
    "BaseParser",
    "ParserFactory",
    "PDFParser",
    "WordParser",
    "ExcelParser",
    "MarkdownParser",
    "PPTParser",
    "JSONParser",
    "TextParser",
    "RTFParser",
    "ImageParser",
]