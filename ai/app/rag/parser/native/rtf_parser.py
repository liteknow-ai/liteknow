"""RTF解析器

核心：
- 解析RTF富文本格式
- 提取纯文本内容
- 使用striprtf库或正则降级处理
"""

import os
import re
from typing import List, Dict, Any, Optional, Callable

from ...chunk.models import (
    StructuredDoc, DocumentType, ParseStatus,
    HeadingNode, SectionIndex, TableIndex
)
from .base_parser import BaseParser
from loguru import logger


class RTFParser(BaseParser):
    """RTF解析器

    核心：
    - 使用striprtf库解析RTF格式
    - 降级使用正则提取纯文本
    """

    @property
    def supported_types(self) -> List[DocumentType]:
        return [DocumentType.RTF]

    def parse(self, file_path: str, metadata: Dict[str, Any] = None, progress_callback: Optional[Callable[[int, int, str], None]] = None) -> StructuredDoc:
        """解析RTF文档

        Args:
            file_path: RTF文件路径
            metadata: 基础元数据

        Returns:
            StructuredDoc 结构化文档索引
        """
        document_name = os.path.basename(file_path)
        doc_id = metadata.get("document_id", document_name) if metadata else document_name

        headings: List[HeadingNode] = []
        sections: List[SectionIndex] = []
        tables: List[TableIndex] = []
        full_content = ""

        try:
            # 尝试使用striprtf库解析
            full_content = self._parse_with_striprtf(file_path)

            if not full_content:
                # 降级：使用正则提取
                full_content = self._parse_with_regex(file_path)

            # 创建虚拟根标题
            root_heading = HeadingNode(
                level=1,
                title=document_name,
                raw_title=document_name,
                position=0,
            )
            headings.append(root_heading)

            # RTF无结构化章节，创建单一章节
            section = SectionIndex(
                section_id="section-0",
                heading=root_heading,
                start_offset=0,
                end_offset=len(full_content),
            )
            sections.append(section)

            parse_status = ParseStatus.SUCCESS

            logger.info(f"[RTFParser] 解析成功: {document_name}, 文本长度={len(full_content)}")

        except Exception as e:
            logger.error(f"[RTFParser] 解析失败: {e}")
            parse_status = ParseStatus.FALLBACK
            full_content = ""

            # 确保有根标题
            if not headings:
                root_heading = HeadingNode(
                    level=1,
                    title=document_name,
                    raw_title=document_name,
                    position=0,
                )
                headings.append(root_heading)

        return StructuredDoc(
            document_type=DocumentType.RTF,
            parse_status=parse_status,
            headings=headings,
            sections=sections,
            tables=tables,
            images=[],
            equations=[],
            metadata={
                "document_id": doc_id,
                "document_name": document_name,
                **(metadata or {})
            },
            file_path=file_path,
            full_content=full_content,
        )

    def _parse_with_striprtf(self, file_path: str) -> str:
        """使用striprtf库解析RTF

        Args:
            file_path: RTF文件路径

        Returns:
            解析后的纯文本
        """
        try:
            from striprtf.striprtf import rtf_to_text

            with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
                rtf_content = f.read()

            text = rtf_to_text(rtf_content)
            text = self._clean_text(text)

            logger.info(f"[RTFParser] striprtf解析成功")
            return text

        except ImportError:
            logger.warning("[RTFParser] striprtf库未安装，使用正则降级解析")
            return ""
        except Exception as e:
            logger.warning(f"[RTFParser] striprtf解析失败: {e}, 使用正则降级解析")
            return ""

    def _parse_with_regex(self, file_path: str) -> str:
        """使用正则提取RTF纯文本（降级方案）

        Args:
            file_path: RTF文件路径

        Returns:
            提取的纯文本
        """
        try:
            with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
                rtf_content = f.read()

            # 移除RTF控制字
            text = re.sub(r'\\[a-z]+\d*\s*', '', rtf_content)
            # 移除花括号
            text = re.sub(r'[{}]', '', text)
            # 处理转义反斜杠
            text = re.sub(r'\\\\', '\\', text)
            # 处理转义引号
            text = re.sub(r"\\'", "'", text)
            # 移除剩余的控制字符
            text = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]', '', text)

            text = self._clean_text(text)

            logger.info(f"[RTFParser] 正则降级解析成功")
            return text

        except Exception as e:
            logger.error(f"[RTFParser] 正则解析失败: {e}")
            return ""

    def _clean_text(self, text: str) -> str:
        """清理文本内容

        - 去除多余连续空行
        - 去除行首行尾空白
        - 截断过长文本

        Args:
            text: 原始文本

        Returns:
            清理后的文本
        """
        # 去除行尾空白
        text = re.sub(r"[ \t]+\n", "\n", text)
        # 去除多余连续空行（最多保留2个换行）
        text = re.sub(r"\n{3,}", "\n\n", text)
        # 去除首尾空白
        text = text.strip()
        return text


__all__ = ["RTFParser"]