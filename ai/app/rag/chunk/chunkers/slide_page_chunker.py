"""PPT页面隔离分块器"""

from typing import List
from loguru import logger

from ..models import StructuredDoc, Chunk, ChunkMetadata, DocumentType
from .base_chunker import BaseChunker
from ..config.chunk_config import ChunkConfig


class SlidePageChunker(BaseChunker):
    """PPT页面隔离分块器

    优先级：次高（priority=2）

    适用场景：PPT文档独占

    核心规则：
    - 单页幻灯片为最小语义单元
    - 禁止跨页合并、禁止跨页切割
    - 单页内容整体打包
    """

    @property
    def name(self) -> str:
        return "slide_page"

    @property
    def priority(self) -> int:
        return 2

    def should_apply(self, structured_doc: StructuredDoc) -> bool:
        """PPT文档独占"""
        return structured_doc.document_type == DocumentType.PPT

    def chunk(
        self,
        structured_doc: StructuredDoc,
        config: ChunkConfig,
    ) -> List[Chunk]:
        """PPT页面分块"""
        chunks = []
        chunk_index = 0
        total_pages = len(structured_doc.sections)

        for section in structured_doc.sections:
            # 每个section代表一页幻灯片
            # 提取页面内容
            page_content = self._extract_page_content(structured_doc, section)

            # 超长页面内部分片
            if len(page_content) <= config.max_chunk_size:
                chunk = self._make_slide_chunk(
                    page_content,
                    section,
                    structured_doc,
                    chunk_index,
                    total_pages,
                )
                chunks.append(chunk)
                chunk_index += 1
            else:
                # 页内分片（不拆分页面结构）
                sub_chunks = self._split_slide_content(
                    page_content,
                    section,
                    structured_doc,
                    chunk_index,
                    total_pages,
                    config,
                )
                chunks.extend(sub_chunks)
                chunk_index += len(sub_chunks)

        logger.info(f"[SlidePageChunker] 生成 {len(chunks)} 页幻灯片分块")
        return chunks

    def _extract_page_content(
        self,
        doc: StructuredDoc,
        section,
    ) -> str:
        """提取页面内容"""
        # 从full_content中提取对应section的内容
        if doc.full_content and section.start_offset < len(doc.full_content):
            end = min(section.end_offset, len(doc.full_content))
            content = doc.full_content[section.start_offset:end]
            return content.strip()

        # 基于heading构建基础内容
        heading_prefix = "#" * section.heading.level
        return f"{heading_prefix} {section.heading.title}"

    def _make_slide_chunk(
        self,
        content: str,
        section,
        doc: StructuredDoc,
        chunk_index: int,
        total_pages: int,
    ) -> Chunk:
        """生成幻灯片分块"""
        doc_name = doc.metadata.get("document_name", "unknown")
        doc_id = doc.metadata.get("document_id", doc_name)
        page_no = section.page_number or chunk_index + 1

        # 构建标题路径
        title_path = f"{doc_name} > 第{page_no}页"
        if section.heading.title and section.heading.title != f"第{page_no}页":
            title_path = f"{doc_name} > {section.heading.title}"

        metadata = ChunkMetadata(
            document_id=doc_id,
            document_name=doc_name,
            knowledge_base_id=doc.metadata.get("knowledge_base_id", ""),
            chunk_index=chunk_index,
            title=section.heading.title,
            title_level=1,
            title_path=title_path,
            parent_titles=doc_name,
            content_type="slide",
            content_length=len(content),
            ppt_page_no=page_no,
            slide_title=section.heading.title,
            ppt_total_page=total_pages,
            page_number=page_no,
            section_index=section.section_id,
            has_table=section.has_table,
            has_image=section.has_image,
        )

        return Chunk(
            content=content,
            chunk_index=chunk_index,
            metadata=metadata,
        )

    def _split_slide_content(
        self,
        content: str,
        section,
        doc: StructuredDoc,
        start_index: int,
        total_pages: int,
        config: ChunkConfig,
    ) -> List[Chunk]:
        """页内内容分片"""
        chunks = []
        chunk_index = start_index

        # 添加页面标题头
        heading_prefix = "#" * section.heading.level
        header = f"{heading_prefix} {section.heading.title}\n\n"

        # 按段落分割
        paragraphs = content.split("\n\n")
        current_content = header
        overlap_para = ""

        for para in paragraphs:
            para = para.strip()
            if not para:
                continue

            if len(current_content + para) > config.max_chunk_size:
                if current_content.strip() != header.strip():
                    chunk = self._make_slide_chunk(
                        current_content,
                        section,
                        doc,
                        chunk_index,
                        total_pages,
                    )
                    chunks.append(chunk)
                    chunk_index += 1

                    # 重叠段落
                    current_content = header + overlap_para + "\n\n" if overlap_para else header
                else:
                    # 单段落过长，强制截断
                    current_content += para[:config.max_chunk_size - len(header)]

            overlap_para = para[:200]  # 保留前200字符作为重叠
            current_content += para + "\n\n"

        # 最后一块
        if current_content.strip() != header.strip():
            chunk = self._make_slide_chunk(
                current_content,
                section,
                doc,
                chunk_index,
                total_pages,
            )
            chunks.append(chunk)

        return chunks


__all__ = ["SlidePageChunker"]