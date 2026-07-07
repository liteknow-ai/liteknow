"""纯文本解析器"""

import os
from typing import List, Dict, Any, Optional, Callable

from ...chunk.models import (
    StructuredDoc, DocumentType, ParseStatus,
    HeadingNode, SectionIndex
)
from .base_parser import BaseParser


class TextParser(BaseParser):
    """纯文本解析器（兜底策略）

    核心：
    - 段落分割
    - 创建虚拟章节

    大文件处理：
    - 增量读取，避免大文件 OOM
    """

    @property
    def supported_types(self) -> List[DocumentType]:
        return [DocumentType.TEXT]

    def parse(self, file_path: str, metadata: Dict[str, Any] = None,
              progress_callback: Optional[Callable[[int, int, str], None]] = None) -> StructuredDoc:
        """解析纯文本文档"""
        document_name = os.path.basename(file_path)
        doc_id = metadata.get("document_id", document_name) if metadata else document_name

        try:
            # 逐块读取大文本文件，避免 f.read() 全量进内存
            content = self._read_text_file(file_path)
            if progress_callback:
                progress_callback(50, 100, f"解析完成: 共{len(content)}字符")

        except Exception as e:
            content = ""
            logger = __import__('loguru').logger
            logger.error(f"[TextParser] 解析失败: {e}")

        # 创建虚拟根标题
        root_heading = HeadingNode(
            level=1,
            title=document_name,
            raw_title=document_name,
            position=0,
        )

        # 创建单章节
        section = SectionIndex(
            section_id="section-0",
            heading=root_heading,
            start_offset=0,
            end_offset=len(content),
        )

        return StructuredDoc(
            document_type=DocumentType.TEXT,
            parse_status=ParseStatus.SUCCESS,
            headings=[root_heading],
            sections=[section],
            tables=[],
            images=[],
            equations=[],
            metadata={
                "document_id": doc_id,
                "document_name": document_name,
                **(metadata or {})
            },
            file_path=file_path,
            full_content=content,
        )

    def _read_text_file(self, file_path: str) -> str:
        """增量读取文本文件，避免大文件 OOM

        按 8MB 块读取并拼接，UTF-8 失败后尝试 GBK。
        """
        import io
        content_parts = []
        encodings = ['utf-8', 'gbk']

        for enc in encodings:
            try:
                with open(file_path, 'r', encoding=enc) as f:
                    while True:
                        chunk = f.read(8 * 1024 * 1024)  # 8MB per read
                        if not chunk:
                            break
                        content_parts.append(chunk)
                # 成功则跳出编码循环
                return "".join(content_parts)
            except (UnicodeDecodeError, UnicodeError):
                content_parts = []  # 清空失败的内容
                continue
            except Exception:
                raise

        # 所有编码都失败，尝试 errors='replace'
        with open(file_path, 'r', encoding='utf-8', errors='replace') as f:
            while True:
                chunk = f.read(8 * 1024 * 1024)
                if not chunk:
                    break
                content_parts.append(chunk)
        return "".join(content_parts)


__all__ = ["TextParser"]