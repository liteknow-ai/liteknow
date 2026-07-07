"""分块器工厂 - 策略匹配"""

from typing import List, Type, Optional

from ..models import StructuredDoc, DocumentType
from .base_chunker import BaseChunker
from loguru import logger


class ChunkerFactory:
    """分块器工厂

    策略匹配优先级（强互斥、唯一命中）：
    1. TableAtomicChunker     - 表格原子策略（有表格优先）
    2. SlidePageChunker       - PPT页面隔离策略（PPT独占）
    3. StructuredHierarchyChunker - 结构化层级策略（有层级长文）
    4. ParagraphChunker       - 段落兜底（无结构）
    5. SemanticChunker        - 语义优化（精细兜底）
    """

    _chunkers: List[Type[BaseChunker]] = []
    _instances: List[BaseChunker] = []

    def __init__(self):
        self._register_chunkers()

    def _register_chunkers(self):
        """注册所有分块器"""
        from .table_atomic_chunker import TableAtomicChunker
        from .slide_page_chunker import SlidePageChunker
        from .structured_hierarchy_chunker import StructuredHierarchyChunker
        from .paragraph_chunker import ParagraphChunker
        from .semantic_chunker import SemanticChunker

        self._chunkers = [
            TableAtomicChunker,
            SlidePageChunker,
            StructuredHierarchyChunker,
            ParagraphChunker,
            SemanticChunker,
        ]

        # 初始化并按优先级排序
        self._instances = [chunker() for chunker in self._chunkers]
        self._instances.sort(key=lambda c: c.priority)

    def get_chunker(self, structured_doc: StructuredDoc) -> BaseChunker:
        """根据文档特征自动匹配分块器

        遍历所有分块器，返回第一个匹配的
        """
        for chunker in self._instances:
            if chunker.should_apply(structured_doc):
                logger.info(f"[ChunkerFactory] 匹配策略: {chunker.name}, priority={chunker.priority}")
                return chunker

        # 兜底：返回段落分块器
        return self._instances[-1]

    def get_chunker_by_name(self, name: str) -> BaseChunker:
        """根据名称获取分块器（用于手动指定）"""
        for chunker in self._instances:
            if chunker.name == name:
                return chunker

        raise ValueError(f"未找到分块器: {name}")

    def get_all_chunkers(self) -> List[BaseChunker]:
        """获取所有分块器"""
        return self._instances


__all__ = ["ChunkerFactory"]