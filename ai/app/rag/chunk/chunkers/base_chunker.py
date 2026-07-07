"""分块器基类"""

from abc import ABC, abstractmethod
from typing import List

from ..models import StructuredDoc, Chunk
from ..config.chunk_config import ChunkConfig


class BaseChunker(ABC):
    """分块器基类

    所有分块器统一实现此接口
    """

    @property
    @abstractmethod
    def name(self) -> str:
        """分块器名称"""
        pass

    @property
    @abstractmethod
    def priority(self) -> int:
        """优先级（数值越小优先级越高）"""
        pass

    @abstractmethod
    def should_apply(self, structured_doc: StructuredDoc) -> bool:
        """判断是否应该应用此分块器"""
        pass

    @abstractmethod
    def chunk(
        self,
        structured_doc: StructuredDoc,
        config: ChunkConfig,
    ) -> List[Chunk]:
        """执行分块"""
        pass


__all__ = ["BaseChunker"]