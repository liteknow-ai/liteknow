"""表格原子分块器 - 最高优先级"""

import os
from typing import List
from loguru import logger

from ..models import (
    StructuredDoc, Chunk, ChunkMetadata, TableIndex, DocumentType
)
from .base_chunker import BaseChunker
from ..config.chunk_config import ChunkConfig
from ..markdown_formatter import MarkdownFormatter


class TableAtomicChunker(BaseChunker):
    """表格原子分块器

    优先级：最高（priority=1）

    适用场景：
    - Excel/CSV文档
    - Word/PDF内嵌表格
    - 跨页续表

    核心规则：
    - 表格为不可切割的原子语义单元
    - 每块必须携带完整表头
    - 超大表格采用行重叠分片
    - 绑定所属章节标题路径
    """

    @property
    def name(self) -> str:
        return "table_atomic"

    @property
    def priority(self) -> int:
        return 1

    def should_apply(self, structured_doc: StructuredDoc) -> bool:
        """判断是否应该应用此分块器

        技术文档要求：
        - Excel/CSV（纯表格文档）：完全匹配，优先级最高
        - Word/PDF（混合文档）：表格应该被处理，但不阻止章节分块

        策略调整：
        - 对于Excel/CSV类型：完全匹配（表格是主要内容）
        - 对于Word/PDF/PPT类型：如果存在表格，标记为"需要处理表格"，
          但不阻止其他分块器处理章节文本（混合文档需要组合分块）
        """
        # 纯表格文档：Excel/CSV完全匹配
        if structured_doc.document_type in [DocumentType.EXCEL, DocumentType.CSV]:
            return len(structured_doc.tables) > 0

        # 混合文档（Word/PDF/PPT）：有表格时需要处理表格，
        # 但不阻止其他分块器处理章节文本
        # 这里返回True表示"表格需要被处理"，但实际分块时会组合处理
        return len(structured_doc.tables) > 0

    def chunk(
        self,
        structured_doc: StructuredDoc,
        config: ChunkConfig,
    ) -> List[Chunk]:
        """执行表格原子分块"""
        chunks = []
        chunk_index = 0

        for table in structured_doc.tables:
            # 构建表格Markdown内容
            content = MarkdownFormatter.format_table(table)

            if not content:
                continue

            # 绑定章节标题路径
            title_path = structured_doc.build_table_title_path(table)
            section_heading = structured_doc.find_table_section(table)

            # 根据大小决定是否分片
            if len(content) <= config.max_chunk_size:
                # 单块输出
                chunk = self._make_table_chunk(
                    content,
                    table,
                    structured_doc,
                    title_path,
                    section_heading,
                    chunk_index,
                )
                chunks.append(chunk)
                chunk_index += 1
            else:
                # 行重叠分片
                sub_chunks = self._split_table_rows(
                    table,
                    structured_doc,
                    title_path,
                    section_heading,
                    chunk_index,
                    config,
                )
                chunks.extend(sub_chunks)
                chunk_index += len(sub_chunks)

        # 如果只有表格，还需要处理剩余文本内容
        if structured_doc.full_content and len(chunks) == 0:
            # 没有表格但有内容，创建文本分块
            pass

        logger.info(f"[TableAtomicChunker] 生成 {len(chunks)} 个表格分块")
        return chunks

    def _make_table_chunk(
        self,
        content: str,
        table: TableIndex,
        doc: StructuredDoc,
        title_path: str,
        section_heading,
        chunk_index: int,
    ) -> Chunk:
        """生成表格分块"""
        doc_name = doc.metadata.get("document_name", "unknown")
        doc_id = doc.metadata.get("document_id", doc_name)

        # 构建父标题
        parent_titles = ""
        if section_heading:
            parent_titles = section_heading.get_parent_titles()

        metadata = ChunkMetadata(
            document_id=doc_id,
            document_name=doc_name,
            knowledge_base_id=doc.metadata.get("knowledge_base_id", ""),
            chunk_index=chunk_index,
            title=table.sheet_name or table.caption or f"表格{table.table_index + 1}",
            title_level=section_heading.level if section_heading else 1,
            title_path=title_path,
            parent_titles=parent_titles,
            content_type="table",
            is_table_chunk=True,
            content_length=len(content),
            table_name=table.caption,
            sheet_name=table.sheet_name,
            table_index=table.table_index,
            row_count=table.row_count,
            is_cross_page_table=table.is_cross_page,
            page_number=table.page_numbers[0] if table.page_numbers else None,
            page_numbers=table.page_numbers,
            section_index=table.section_id,
            start_offset=table.start_offset,
            end_offset=table.end_offset,
        )

        return Chunk(
            content=content,
            chunk_index=chunk_index,
            metadata=metadata,
        )

    def _split_table_rows(
        self,
        table: TableIndex,
        doc: StructuredDoc,
        title_path: str,
        section_heading,
        start_index: int,
        config: ChunkConfig,
    ) -> List[Chunk]:
        """行重叠分片

        保留表头 + 连续数据行 + 行重叠
        """
        if not table.rows_data or len(table.rows_data) < 2:
            return []

        chunks = []
        chunk_index = start_index
        row_overlap = config.table_row_overlap

        # 表头行
        header_row = table.rows_data[0]
        data_rows = table.rows_data[1:]

        # 按行分片
        current_rows = []
        current_len = self._estimate_table_length(header_row, [])

        for row in data_rows:
            row_len = self._estimate_row_length(row)

            if current_len + row_len > config.max_chunk_size and current_rows:
                # 输出当前块
                chunk_content = self._build_partial_table(header_row, current_rows)
                chunk = self._make_table_chunk(
                    chunk_content,
                    table,
                    doc,
                    title_path,
                    section_heading,
                    chunk_index,
                )
                chunk.metadata.row_count = len(current_rows)
                chunks.append(chunk)
                chunk_index += 1

                # 保留重叠行
                overlap_rows = current_rows[-row_overlap:] if len(current_rows) > row_overlap else current_rows
                current_rows = overlap_rows.copy()
                current_len = self._estimate_table_length(header_row, current_rows)

            current_rows.append(row)
            current_len += row_len

        # 输出最后一块
        if current_rows:
            chunk_content = self._build_partial_table(header_row, current_rows)
            chunk = self._make_table_chunk(
                chunk_content,
                table,
                doc,
                title_path,
                section_heading,
                chunk_index,
            )
            chunk.metadata.row_count = len(current_rows)
            chunks.append(chunk)

        return chunks

    def _build_partial_table(self, header: List[str], rows: List[List[str]]) -> str:
        """构建部分表格Markdown"""
        lines = []
        header_text = " | ".join(str(cell) for cell in header)
        separator = " | ".join("---" for _ in header)
        lines.append(f"| {header_text} |")
        lines.append(f"| {separator} |")

        for row in rows:
            row_text = " | ".join(str(cell) if cell else "" for cell in row)
            lines.append(f"| {row_text} |")

        return "\n".join(lines)

    def _estimate_table_length(self, header: List[str], rows: List[List[str]]) -> int:
        """估算表格长度"""
        length = len(self._build_partial_table(header, rows))
        return length

    def _estimate_row_length(self, row: List[str]) -> int:
        """估算单行长度"""
        return len(" | ".join(str(cell) for cell in row)) + 10


__all__ = ["TableAtomicChunker"]