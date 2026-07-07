"""结构化层级分块器 - 通用主策略"""

from typing import List
from loguru import logger

from ..models import (
    StructuredDoc, Chunk, ChunkMetadata, SectionIndex, DocumentType,
    ImageIndex, EquationIndex
)
from .base_chunker import BaseChunker
from ..config.chunk_config import ChunkConfig
from ..markdown_formatter import MarkdownFormatter


class StructuredHierarchyChunker(BaseChunker):
    """结构化层级分块器

    优先级：通用主策略（priority=3）

    适用场景：
    - PDF/Word/Markdown 带层级结构的长文

    核心规则：
    - 先保层级、再控长度
    - 以章节边界为第一切割依据
    - 超长章节在语义断点重叠分片
    - 小章节合并避免碎片化
    """

    @property
    def name(self) -> str:
        return "structured_hierarchy"

    @property
    def priority(self) -> int:
        return 3

    def should_apply(self, structured_doc: StructuredDoc) -> bool:
        """存在标题层级且非PPT"""
        return (
            len(structured_doc.headings) > 0 and
            structured_doc.document_type not in [DocumentType.PPT]
        )

    def chunk(
        self,
        structured_doc: StructuredDoc,
        config: ChunkConfig,
    ) -> List[Chunk]:
        """结构化层级分块

        核心策略：
        1. 提取文档标题
        2. 先生成原始章节分块
        3. 合并连续的小分块（避免碎片化）
        4. 确保每个分块达到最小有效大小（min_chunk_size）
        """
        # 提取文档标题（用于所有分块开头显示）
        document_title = self._extract_document_title(structured_doc)

        raw_chunks = []
        chunk_index = 0

        for section in structured_doc.sections:
            # 提取章节内容
            section_content = self._extract_section_content(
                structured_doc,
                section,
            )

            # 获取章节内表格
            section_tables = structured_doc.get_table_by_section(section.section_id)

            # 获取章节内图片和公式（技术文档6.5节）
            section_images = self._get_section_images(structured_doc, section)
            section_equations = self._get_section_equations(structured_doc, section)

            # 构建Markdown内容（包含文档标题和完整父级目录层级）
            md_content = MarkdownFormatter.format_section_with_full_hierarchy(
                section,
                section_content,
                section_tables,
                section_images,
                section_equations,
                document_title=document_title,
            )

            # 根据大小决定是否分片
            if len(md_content) <= config.max_chunk_size:
                chunk = self._make_section_chunk(
                    md_content,
                    section,
                    structured_doc,
                    chunk_index,
                    document_title=document_title,
                )
                raw_chunks.append(chunk)
                chunk_index += 1
            else:
                # 语义分片
                sub_chunks = self._split_long_section(
                    md_content,
                    section,
                    structured_doc,
                    chunk_index,
                    config,
                    document_title=document_title,
                )
                raw_chunks.extend(sub_chunks)
                chunk_index += len(sub_chunks)

        # 合并连续的小分块（避免碎片化）
        merged_chunks = self._merge_small_chunks(raw_chunks, config, document_title=document_title)

        logger.info(f"[StructuredHierarchyChunker] 原始分块: {len(raw_chunks)}, 合并后: {len(merged_chunks)}")
        return merged_chunks

    def _extract_document_title(self, doc: StructuredDoc) -> str:
        """提取文档标题

        规则（优先级从高到低）：
        1. 从文档文件名提取（最准确的文档来源标识）
        2. 兜底: 从full_content开头提取
        """
        import os

        # 优先使用原始文件名（去扩展名）
        doc_name = doc.metadata.get("document_name", "")
        if doc_name:
            root, _ = os.path.splitext(doc_name)
            return root.strip()

        # 兜底
        if doc.full_content:
            first_line = doc.full_content.split('\n')[0].strip()
            if first_line and len(first_line) <= 100:
                return first_line

        return ""

    def _merge_small_chunks(
        self,
        chunks: List[Chunk],
        config: ChunkConfig,
        document_title: str = "",
    ) -> List[Chunk]:
        """合并连续的小分块

        设计文档要求：
        - 小分块（<min_chunk_size）应合并到相邻分块
        - 优先合并同层级连续小分块
        - 合并后不超过max_chunk_size
        - 合并后开头必须有文档标题和父级目录层级
        - 各章节之间用分隔符明确区分
        """
        if len(chunks) <= 1:
            return chunks

        merged = []
        current_combined = None  # 当前合并中的内容
        current_parts = []  # 当前合并的分块列表

        for chunk in chunks:
            is_small = len(chunk.content) < config.min_chunk_size

            if current_combined is None:
                # 开始新的合并组
                if is_small:
                    # 小分块，开始合并组
                    current_parts = [chunk]
                    current_combined = chunk.content
                else:
                    # 正常大小，直接输出
                    merged.append(chunk)
            else:
                # 已经在合并组中
                # 检查是否可以继续合并
                if len(current_combined) + len(chunk.content) + 10 <= config.max_chunk_size:
                    # 可以合并，用分隔符区分不同章节
                    current_parts.append(chunk)
                    # 添加明确的章节分隔符
                    current_combined = current_combined + "\n\n---\n\n" + chunk.content
                else:
                    # 无法继续合并，输出当前合并组
                    if len(current_combined) >= config.min_valid_chunk or len(current_parts) > 1:
                        merged_chunk = self._create_merged_from_parts(
                            current_parts, current_combined, document_title=document_title
                        )
                        merged.append(merged_chunk)
                    else:
                        # 太小且只有一个，也要输出
                        merged.extend(current_parts)

                    # 开始新的合并组
                    if is_small:
                        current_parts = [chunk]
                        current_combined = chunk.content
                    else:
                        current_parts = []
                        current_combined = None
                        merged.append(chunk)

        # 处理剩余的合并组
        if current_parts:
            if len(current_combined) >= config.min_valid_chunk or len(current_parts) > 1:
                merged_chunk = self._create_merged_from_parts(
                    current_parts, current_combined, document_title=document_title
                )
                merged.append(merged_chunk)
            else:
                merged.extend(current_parts)

        # 重新分配chunk_index
        for i, chunk in enumerate(merged):
            chunk.chunk_index = i
            chunk.metadata.chunk_index = i

        return merged

    def _create_merged_from_parts(
        self,
        parts: List[Chunk],
        combined_content: str,
        document_title: str = "",
    ) -> Chunk:
        """从多个分块创建合并分块

        核心改进：
        1. 合并后的内容开头必须有文档标题（且只出现一次）
        2. 合并后的内容开头必须有父级目录层级（且只出现一次）
        3. 清理各子分块中已有的文档标题和层级标记，避免重复
        4. 各章节之间用分隔符明确区分
        5. 元数据使用最顶层章节的信息
        """
        if not parts:
            return None

        first = parts[0]
        last = parts[-1]

        # 找到层级最高的分块作为主标题（level越小层级越高）
        primary_chunk = min(parts, key=lambda p: p.metadata.title_level)

        # 清理combined_content中已有的标记（避免重复）
        import re
        cleaned_content = combined_content

        # 移除所有已有的文档标题标记块（包括后面的分隔符）
        pattern_doc_title = r'\*\*文档标题：\*\*[^\n]*\n\n---\n\n'
        cleaned_content = re.sub(pattern_doc_title, '', cleaned_content)

        # 移除所有已有的所属目录层级标记块（包括后面的分隔符）
        pattern_hierarchy = r'\*\*所属目录层级：\*\*[^\n]*\n\n---\n\n'
        cleaned_content = re.sub(pattern_hierarchy, '', cleaned_content)

        # 构建新的完整头（文档标题在最前，然后是父级目录层级）
        header_parts = []
        if document_title:
            header_parts.append(f"**文档标题：** {document_title}")
            header_parts.append("")
            header_parts.append("---")
            header_parts.append("")
        if first.metadata.parent_titles:
            header_parts.append(f"**所属目录层级：** {first.metadata.parent_titles}")
            header_parts.append("")
            header_parts.append("---")
            header_parts.append("")

        # 合并内容：新头 + 清理后的内容
        if header_parts:
            merged_content = "\n".join(header_parts) + "\n\n" + cleaned_content.strip()
        else:
            merged_content = cleaned_content.strip()

        # 使用层级最高的分块元数据作为主元数据
        metadata = ChunkMetadata(
            document_id=first.metadata.document_id,
            document_name=first.metadata.document_name,
            document_title=document_title,
            knowledge_base_id=first.metadata.knowledge_base_id,
            chunk_index=first.chunk_index,
            title=primary_chunk.metadata.title,
            title_level=primary_chunk.metadata.title_level,
            title_path=primary_chunk.metadata.title_path,
            parent_titles=primary_chunk.metadata.parent_titles,
            content_type="merged_section",
            content_length=len(merged_content),
            page_number=first.metadata.page_number,
            section_index=first.metadata.section_index,
            start_offset=first.metadata.start_offset,
            end_offset=last.metadata.end_offset,
            has_table=any(p.metadata.has_table for p in parts),
            has_image=any(p.metadata.has_image for p in parts),
            has_equation=any(p.metadata.has_equation for p in parts),
        )

        return Chunk(
            content=merged_content,
            chunk_index=first.chunk_index,
            metadata=metadata,
        )

    def _extract_section_content(
        self,
        doc: StructuredDoc,
        section: SectionIndex,
    ) -> str:
        """提取章节内容（去除已有的标题，避免重复）"""
        if doc.full_content:
            start = section.start_offset
            end = min(section.end_offset, len(doc.full_content))
            content = doc.full_content[start:end].strip()

            # 去除内容中已有的标题行（避免与formatter添加的标题重复）
            heading_prefix = "#" * section.heading.level
            expected_heading = f"{heading_prefix} {section.heading.title}"

            # 如果内容以标题开头，去除它
            lines = content.split("\n")
            if lines and lines[0].strip() == expected_heading.strip():
                content = "\n".join(lines[1:]).strip()

            return content
        return ""

    def _make_section_chunk(
        self,
        content: str,
        section: SectionIndex,
        doc: StructuredDoc,
        chunk_index: int,
        document_title: str = "",
    ) -> Chunk:
        """生成章节分块"""
        doc_name = doc.metadata.get("document_name", "unknown")
        doc_id = doc.metadata.get("document_id", doc_name)

        # 获取标题链
        title_path = section.heading.get_title_path()
        parent_titles = section.heading.get_parent_titles()

        metadata = ChunkMetadata(
            document_id=doc_id,
            document_name=doc_name,
            document_title=document_title,
            knowledge_base_id=doc.metadata.get("knowledge_base_id", ""),
            chunk_index=chunk_index,
            title=section.heading.title,
            title_level=section.heading.level,
            title_path=title_path,
            parent_titles=parent_titles,
            content_type="section",
            content_length=len(content),
            page_number=section.page_number,
            section_index=section.section_id,
            start_offset=section.start_offset,
            end_offset=section.end_offset,
            has_table=section.has_table,
            has_image=section.has_image,
            has_equation=section.has_equation,
        )

        return Chunk(
            content=content,
            chunk_index=chunk_index,
            metadata=metadata,
        )

    def _split_long_section(
        self,
        content: str,
        section: SectionIndex,
        doc: StructuredDoc,
        start_index: int,
        config: ChunkConfig,
        document_title: str = "",
    ) -> List[Chunk]:
        """超长章节语义分片

        核心改进：每个子分块都保留文档标题和完整父级目录层级
        """
        chunks = []
        chunk_index = start_index

        # 1. 构建文档标题头
        doc_title_header = ""
        if document_title:
            doc_title_header = f"**文档标题：** {document_title}\n\n---\n\n"

        # 2. 获取父级目录层级（用于每个子分块）
        title_chain = section.heading.get_title_chain()
        parent_titles = []
        for h in title_chain[:-1]:
            title = h.title
            if '.docx' not in title and '.doc' not in title and '.pdf' not in title:
                parent_titles.append(title)

        # 3. 构建层级头（每个子分块都要添加）
        hierarchy_header = ""
        if parent_titles:
            hierarchy_header = f"**所属目录层级：** {' > '.join(parent_titles)}\n\n---\n\n"

        # 4. 添加标题头
        heading_prefix = "#" * section.heading.level
        header = f"{heading_prefix} {section.heading.title}\n\n"

        # 5. 按段落分割（排除已添加的层级和标题）
        full_header = doc_title_header + hierarchy_header + header
        paragraphs = content.replace(full_header, "").replace(header, "").split("\n\n")
        current_content = full_header
        overlap_para = ""

        for para in paragraphs:
            para = para.strip()
            if not para:
                continue

            # 检查添加后是否超限
            if len(current_content + "\n\n" + para) > config.max_chunk_size:
                if len(current_content) > len(full_header):
                    # 输出当前块
                    chunk = self._make_section_chunk(
                        current_content,
                        section,
                        doc,
                        chunk_index,
                        document_title=document_title,
                    )
                    chunks.append(chunk)
                    chunk_index += 1

                    # 重叠处理：新块重新添加完整层级头
                    current_content = full_header
                    if overlap_para:
                        current_content += overlap_para + "\n\n"
                else:
                    # 单段落过长，强制截断
                    truncated = para[:config.max_chunk_size - len(full_header) - 100]
                    current_content += truncated + "\n\n"

            overlap_para = para[:config.overlap_size]
            current_content += para + "\n\n"

        # 输出最后一块
        if len(current_content) > len(full_header):
            chunk = self._make_section_chunk(
                current_content,
                section,
                doc,
                chunk_index,
                document_title=document_title,
            )
            chunks.append(chunk)

        return chunks

    def _get_section_images(
        self,
        doc: StructuredDoc,
        section: SectionIndex,
    ) -> List[ImageIndex]:
        """获取章节内图片（技术文档6.5.1节）"""
        return [
            img for img in doc.images
            if img.section_id == section.section_id
        ]

    def _get_section_equations(
        self,
        doc: StructuredDoc,
        section: SectionIndex,
    ) -> List[EquationIndex]:
        """获取章节内公式（技术文档6.5.2节）"""
        return [
            eq for eq in doc.equations
            if section.start_offset <= eq.start_offset <= section.end_offset
        ]


__all__ = ["StructuredHierarchyChunker"]