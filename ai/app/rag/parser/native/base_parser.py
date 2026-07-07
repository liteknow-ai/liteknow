"""解析器基类"""

from abc import ABC, abstractmethod
from typing import List, Dict, Any, Optional, Callable

from ...chunk.models import StructuredDoc, DocumentType


class BaseParser(ABC):
    """解析器基类

    所有解析器统一实现此接口，输出 StructuredDoc

    核心约束：
    - 流式解析，不缓存大文本
    - 仅输出结构索引（位置、层级、表格/图片/公式标记）
    - 原始文本解析后即时释放
    """

    @property
    @abstractmethod
    def supported_types(self) -> List[DocumentType]:
        """支持的文档类型"""
        pass

    @abstractmethod
    def parse(
        self,
        file_path: str,
        metadata: Dict[str, Any] = None,
        progress_callback: Optional[Callable[[int, int, str], None]] = None,
    ) -> StructuredDoc:
        """解析文档，输出结构化索引

        Args:
            file_path: 文档路径
            metadata: 础元数据
            progress_callback: 进度回调函数(current, total, message)

        Returns:
            StructuredDoc 结构化文档索引
        """
        pass

    def is_supported(self, file_path: str) -> bool:
        """检查文件是否支持"""
        import os
        ext = os.path.splitext(file_path)[1].lower()

        type_map = {
            '.pdf': DocumentType.PDF,
            '.docx': DocumentType.WORD,
            '.xlsx': DocumentType.EXCEL,
            '.csv': DocumentType.CSV,
            '.pptx': DocumentType.PPT,
            '.md': DocumentType.MARKDOWN,
            '.txt': DocumentType.TEXT,
            '.json': DocumentType.JSON,
            '.rtf': DocumentType.RTF,
        }

        return type_map.get(ext) in self.supported_types


__all__ = ["BaseParser"]