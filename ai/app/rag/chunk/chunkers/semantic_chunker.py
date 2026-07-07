"""语义智能分块器 - 二级精细兜底"""

import re
from typing import List
from loguru import logger

from ..models import StructuredDoc, Chunk, ChunkMetadata
from .base_chunker import BaseChunker
from ..config.chunk_config import ChunkConfig


class SemanticChunker(BaseChunker):
    """语义智能分块器

    优先级：二级精细兜底（priority=5）

    适用场景：
    - 需要优化语义连贯性
    - 规避生硬截断

    核心规则：
    - 以句子、段落语义边界切割
    - 平衡长度与语义完整性
    """

    @property
    def name(self) -> str:
        return "semantic"

    @property
    def priority(self) -> int:
        return 5

    def should_apply(self, structured_doc: StructuredDoc) -> bool:
        """总是可以作为最终兜底"""
        return True

    def chunk(
        self,
        structured_doc: StructuredDoc,
        config: ChunkConfig,
    ) -> List[Chunk]:
        """语义分块"""
        chunks = []
        chunk_index = 0

        content = structured_doc.full_content or ""
        if not content:
            return chunks

        # 语义分割
        sentences = self._split_sentences(content)

        current_content = ""
        root_title = structured_doc.metadata.get("document_name", "文档")

        for sentence in sentences:
            sentence = sentence.strip()
            if not sentence:
                continue

            if len(current_content + sentence) > config.max_chunk_size:
                if current_content:
                    # 在语义边界处切割
                    chunk = self._make_semantic_chunk(
                        current_content,
                        structured_doc,
                        root_title,
                        chunk_index,
                    )
                    chunks.append(chunk)
                    chunk_index += 1

                    # 语义重叠
                    overlap_sentences = self._get_overlap_sentences(current_content, config.overlap_size)
                    current_content = overlap_sentences + sentence
                else:
                    # 单句过长
                    current_content = sentence[:config.max_chunk_size]
            else:
                current_content += sentence

        # 最后一块
        if current_content:
            chunk = self._make_semantic_chunk(
                current_content,
                structured_doc,
                root_title,
                chunk_index,
            )
            chunks.append(chunk)

        logger.info(f"[SemanticChunker] 生成 {len(chunks)} 个语义分块")
        return chunks

    def _split_sentences(self, content: str) -> List[str]:
        """按句子分割"""
        # 中文句子分割
        pattern = r'([^。！？\n]+[。！？\n])'
        matches = re.findall(pattern, content)

        if matches:
            return matches

        # 英文句子分割
        pattern = r'([^.!?\n]+[.!?\n])'
        matches = re.findall(pattern, content)

        if matches:
            return matches

        # 按换行分割
        return content.split('\n')

    def _get_overlap_sentences(self, content: str, overlap_size: int) -> str:
        """获取重叠内容"""
        if len(content) <= overlap_size:
            return content

        # 从最近的语义边界开始重叠
        overlap = content[-overlap_size:]

        # 寻找句子边界
        for i, char in enumerate(overlap):
            if char in '。！？.!?\n':
                return overlap[i+1:]

        return overlap

    def _make_semantic_chunk(
        self,
        content: str,
        doc: StructuredDoc,
        root_title: str,
        chunk_index: int,
    ) -> Chunk:
        """生成语义分块"""
        doc_name = doc.metadata.get("document_name", "unknown")
        doc_id = doc.metadata.get("document_id", doc_name)

        metadata = ChunkMetadata(
            document_id=doc_id,
            document_name=doc_name,
            knowledge_base_id=doc.metadata.get("knowledge_base_id", ""),
            chunk_index=chunk_index,
            title=root_title,
            title_level=1,
            title_path=f"{doc_name} > {root_title}",
            parent_titles=doc_name,
            content_type="text",
            content_length=len(content),
        )

        return Chunk(
            content=content,
            chunk_index=chunk_index,
            metadata=metadata,
        )


__all__ = ["SemanticChunker"]