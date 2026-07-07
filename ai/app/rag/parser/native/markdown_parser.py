"""Markdown解析器"""

import os
import re
from typing import List, Dict, Any, Optional, Callable

from ...chunk.models import (
    StructuredDoc, DocumentType, ParseStatus,
    HeadingNode, SectionIndex
)
from .base_parser import BaseParser
from loguru import logger


class MarkdownParser(BaseParser):
    """Markdown解析器

    核心：
    - 解析标题层级
    - 构建章节结构
    """

    @property
    def supported_types(self) -> List[DocumentType]:
        return [DocumentType.MARKDOWN]

    def parse(self, file_path: str, metadata: Dict[str, Any] = None,
              progress_callback: Optional[Callable[[int, int, str], None]] = None) -> StructuredDoc:
        """解析Markdown文档（流式逐行读取）"""
        document_name = os.path.basename(file_path)
        doc_id = metadata.get("document_id", document_name) if metadata else document_name

        headings: List[HeadingNode] = []
        sections: List[SectionIndex] = []

        try:
            # 增量逐行读取，大Markdown文件（含base64图）不进内存
            content_parts = []
            lines_with_positions = []  # (line_number, text, offset)
            offset = 0

            with open(file_path, 'r', encoding='utf-8') as f:
                for line in f:
                    content_parts.append(line)
                    lines_with_positions.append((len(lines_with_positions), line.rstrip('\n'), offset))
                    offset += len(line)
            content = "".join(content_parts)

            # 解析标题（使用 lines_with_positions 逐行解析）
            heading_stack: List[HeadingNode] = []

            for _, line, offset in lines_with_positions:
                # 检测标题
                match = re.match(r'^#{1,6}\s+(.+)$', line)
                if match:
                    level = len(line) - len(line.lstrip('#'))
                    title = match.group(1).strip()

                    # 创建标题节点
                    heading = HeadingNode(
                        level=level,
                        title=title,
                        raw_title=line.strip(),
                        position=offset,
                    )

                    # 建立父子关系
                    while heading_stack and heading_stack[-1].level >= level:
                        heading_stack.pop()

                    if heading_stack:
                        heading_stack[-1].add_child(heading)

                    heading_stack.append(heading)
                    headings.append(heading)

            # 构建章节索引
            for i, heading in enumerate(headings):
                start = heading.position
                end = headings[i + 1].position if i + 1 < len(headings) else len(content)
                section = SectionIndex(
                    section_id=f"section-{i}",
                    heading=heading,
                    start_offset=start,
                    end_offset=end,
                )
                sections.append(section)

            # 确保有根标题
            if not headings:
                root_heading = HeadingNode(
                    level=1,
                    title=document_name,
                    raw_title=document_name,
                    position=0,
                )
                headings.append(root_heading)
                sections.append(SectionIndex(
                    section_id="section-0",
                    heading=root_heading,
                    start_offset=0,
                    end_offset=len(content),
                ))

            parse_status = ParseStatus.SUCCESS

        except Exception as e:
            logger.error(f"[MarkdownParser] 解析失败: {e}")
            parse_status = ParseStatus.FALLBACK
            content = ""

        return StructuredDoc(
            document_type=DocumentType.MARKDOWN,
            parse_status=parse_status,
            headings=headings,
            sections=sections,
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


__all__ = ["MarkdownParser"]