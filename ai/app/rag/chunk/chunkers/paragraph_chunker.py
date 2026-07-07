"""段落兜底分块器"""

from typing import List
from loguru import logger

from ..models import StructuredDoc, Chunk, ChunkMetadata, HeadingNode
from .base_chunker import BaseChunker
from ..config.chunk_config import ChunkConfig


class ParagraphChunker(BaseChunker):
    """段落兜底分块器

    优先级：一级兜底（priority=4）

    适用场景：
    - 无层级纯文本
    - 排版杂乱文档
    - 结构化解析降级

    核心规则：
    - 按自然段落、换行切割
    - 不做复杂语义解析
    - 保障流程稳定
    """

    @property
    def name(self) -> str:
        return "paragraph"

    @property
    def priority(self) -> int:
        return 4

    def should_apply(self, structured_doc: StructuredDoc) -> bool:
        """无结构化信息的文档"""
        return (
            len(structured_doc.sections) == 0 or
            structured_doc.parse_status.value in ["fallback", "failed"]
        )

    def chunk(
        self,
        structured_doc: StructuredDoc,
        config: ChunkConfig,
    ) -> List[Chunk]:
        """段落分块"""
        chunks = []
        chunk_index = 0

        # 确保有根标题
        root_title = "文档"
        if structured_doc.headings:
            root_title = structured_doc.headings[0].title

        # 按段落分割
        content = structured_doc.full_content or ""
        paragraphs = self._split_paragraphs(content)

        current_content = ""
        chunk_paragraphs = []

        for para in paragraphs:
            para = para.strip()
            if not para:
                continue

            # 检查最小分块限制
            if len(para) < config.min_valid_chunk and not current_content:
                # 跳过过小的段落
                continue

            if len(current_content + "\n\n" + para) > config.max_chunk_size:
                if current_content:
                    chunk = self._make_paragraph_chunk(
                        current_content,
                        structured_doc,
                        root_title,
                        chunk_index,
                    )
                    chunks.append(chunk)
                    chunk_index += 1

                    # 重叠处理
                    overlap_text = current_content[-config.overlap_size:] if len(current_content) > config.overlap_size else current_content
                    current_content = overlap_text + "\n\n" + para
                else:
                    # 单段落过长，截断
                    current_content = para[:config.max_chunk_size]
            else:
                current_content = current_content + "\n\n" + para if current_content else para

            chunk_paragraphs.append(para)

        # 输出最后一块
        if current_content and len(current_content) >= config.min_valid_chunk:
            chunk = self._make_paragraph_chunk(
                current_content,
                structured_doc,
                root_title,
                chunk_index,
            )
            chunks.append(chunk)

        # 如果没有分块，创建一个默认分块
        if not chunks and content:
            chunk = self._make_paragraph_chunk(
                content[:config.fallback_chunk_size],
                structured_doc,
                root_title,
                0,
            )
            chunks.append(chunk)

        logger.info(f"[ParagraphChunker] 生成 {len(chunks)} 个段落分块")
        return chunks

    def _split_paragraphs(self, content: str) -> List[str]:
        """分割段落"""
        # 按双换行分割
        paragraphs = content.split("\n\n")
        if len(paragraphs) == 1:
            # 按单换行分割
            paragraphs = content.split("\n")
        return [p.strip() for p in paragraphs if p.strip()]

    def _make_paragraph_chunk(
        self,
        content: str,
        doc: StructuredDoc,
        root_title: str,
        chunk_index: int,
    ) -> Chunk:
        """生成段落分块"""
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


__all__ = ["ParagraphChunker"]