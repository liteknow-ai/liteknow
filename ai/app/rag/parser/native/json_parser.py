"""JSON解析器 - 增强版

核心能力：
1. 支持嵌套结构展开为独立分块
2. 提取关键字段（产品名、价格、规格等）
3. 数值格式标准化（金额、数量等）
4. 生成可检索的Markdown内容
"""

import os
import json
import re
from typing import List, Dict, Any, Optional, Callable

from ...chunk.models import (
    StructuredDoc, DocumentType, ParseStatus,
    HeadingNode, SectionIndex
)
from .base_parser import BaseParser
from loguru import logger


class JSONParser(BaseParser):
    """JSON解析器 - 支持嵌套结构展开"""

    @property
    def supported_types(self) -> List[DocumentType]:
        return [DocumentType.JSON]

    def parse(self, file_path: str, metadata: Dict[str, Any] = None, progress_callback: Optional[Callable[[int, int, str], None]] = None) -> StructuredDoc:
        """解析JSON文档，支持嵌套结构展开"""
        document_name = os.path.basename(file_path)
        doc_id = metadata.get("document_id", document_name) if metadata else document_name

        headings: List[HeadingNode] = []
        sections: List[SectionIndex] = []
        full_content = ""
        content_accumulated_offset = 0

        try:
            with open(file_path, 'r', encoding='utf-8') as f:
                data = json.load(f)

            # 根标题
            root_heading = HeadingNode(
                level=1,
                title=document_name,
                raw_title=document_name,
                position=0,
            )
            headings.append(root_heading)

            # 添加根标题到内容
            root_md = f"# {document_name}\n\n"
            full_content += root_md
            content_accumulated_offset = len(root_md)

            # 判断JSON类型并解析
            if isinstance(data, list):
                # 数组类型：每个元素作为独立章节
                for idx, item in enumerate(data):
                    section_start = content_accumulated_offset
                    item_md = self._parse_json_item(item, idx)
                    full_content += item_md

                    # 创建章节
                    item_title = self._extract_item_title(item, idx)
                    heading = HeadingNode(
                        level=2,
                        title=item_title,
                        raw_title=item_title,
                        position=section_start,
                    )
                    headings.append(heading)

                    section = SectionIndex(
                        section_id=f"section-{idx}",
                        heading=heading,
                        start_offset=section_start,
                        end_offset=content_accumulated_offset + len(item_md),
                    )
                    sections.append(section)
                    content_accumulated_offset += len(item_md)

            elif isinstance(data, dict):
                # 对象类型：解析各字段
                section_start = content_accumulated_offset

                # 检查是否有顶级字段需要展开
                if self._should_expand_top_level(data):
                    # 每个顶级字段作为子章节
                    for key, value in data.items():
                        key_start = content_accumulated_offset
                        key_md = self._parse_field(key, value, level=2)
                        full_content += key_md

                        heading = HeadingNode(
                            level=2,
                            title=key,
                            raw_title=key,
                            position=key_start,
                        )
                        headings.append(heading)

                        section = SectionIndex(
                            section_id=f"section-{key}",
                            heading=heading,
                            start_offset=key_start,
                            end_offset=content_accumulated_offset + len(key_md),
                        )
                        sections.append(section)
                        content_accumulated_offset += len(key_md)
                else:
                    # 整体作为一个章节
                    data_md = self._dict_to_markdown(data, level=2)
                    full_content += data_md

                    heading = HeadingNode(
                        level=2,
                        title="数据内容",
                        raw_title="数据内容",
                        position=section_start,
                    )
                    headings.append(heading)

                    section = SectionIndex(
                        section_id="section-0",
                        heading=heading,
                        start_offset=section_start,
                        end_offset=content_accumulated_offset + len(data_md),
                    )
                    sections.append(section)
                    content_accumulated_offset += len(data_md)

            parse_status = ParseStatus.SUCCESS

            logger.info(f"[JSONParser] 解析完成: headings={len(headings)}, sections={len(sections)}")

        except Exception as e:
            logger.error(f"[JSONParser] 解析失败: {e}")
            parse_status = ParseStatus.FALLBACK

            # 兜底：简单文本输出
            try:
                with open(file_path, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                full_content = json.dumps(data, indent=2, ensure_ascii=False)
            except:
                full_content = ""

            if not headings:
                root_heading = HeadingNode(
                    level=1,
                    title=document_name,
                    raw_title=document_name,
                    position=0,
                )
                headings.append(root_heading)

        return StructuredDoc(
            document_type=DocumentType.JSON,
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
            full_content=full_content,
        )

    def _parse_json_item(self, item: Any, idx: int) -> str:
        """解析JSON数组中的单个元素"""
        if isinstance(item, dict):
            # 提取关键字段作为标题
            title = self._extract_item_title(item, idx)
            md = f"## {title}\n\n"

            # 解析各个字段
            for key, value in item.items():
                md += self._parse_field(key, value, level=3)

            md += "\n"
            return md
        else:
            # 简单值
            value_str = self._format_value(item)
            return f"## 元素 {idx + 1}\n\n- 值: {value_str}\n\n"

    def _extract_item_title(self, item: Dict, idx: int) -> str:
        """从JSON对象中提取标题"""
        # 优先使用标识字段
        id_fields = ['id', 'product_id', 'code', 'name', 'title', '产品名称', '名称']
        for field in id_fields:
            if field in item:
                return str(item[field])

        # 使用索引作为默认标题
        return f"元素 {idx + 1}"

    def _parse_field(self, key: str, value: Any, level: int = 3) -> str:
        """解析单个字段"""
        prefix = "#" * level

        if isinstance(value, dict):
            # 嵌套对象
            md = f"{prefix} {key}\n\n"
            md += self._dict_to_markdown(value, level + 1)
            return md
        elif isinstance(value, list):
            # 数组
            md = f"{prefix} {key}\n\n"
            for i, v in enumerate(value):
                if isinstance(v, dict):
                    md += self._dict_to_markdown(v, level + 1)
                else:
                    md += f"- {self._format_value(v)}\n"
            md += "\n"
            return md
        else:
            # 简单值
            value_str = self._format_value(value)
            # 特殊字段格式化
            if self._is_price_field(key):
                return f"- **{key}**: {value_str} 元\n"
            elif self._is_user_field(key):
                return f"- **{key}**: {value_str} 用户\n"
            else:
                return f"- **{key}**: {value_str}\n"

    def _dict_to_markdown(self, obj: Dict, level: int = 3) -> str:
        """将字典转为Markdown"""
        md = ""
        for key, value in obj.items():
            md += self._parse_field(key, value, level)
        md += "\n"
        return md

    def _format_value(self, value: Any) -> str:
        """格式化值，支持数值标准化"""
        if value is None:
            return "无"
        elif isinstance(value, bool):
            return "是" if value else "否"
        elif isinstance(value, (int, float)):
            # 数值格式化
            return self._format_number(value)
        elif isinstance(value, str):
            return value
        else:
            return str(value)

    def _format_number(self, num: float) -> str:
        """数值格式化 - 标准化金额等格式"""
        # 大数值（可能是金额）
        if num >= 1000:
            # 添加千位分隔符
            return f"{int(num):,}".replace(",", ",")
        elif num >= 100:
            return str(int(num))
        else:
            # 小数值保留精度
            if num == int(num):
                return str(int(num))
            else:
                return f"{num:.2f}"

    def _is_price_field(self, key: str) -> bool:
        """判断是否为价格字段"""
        price_keywords = [
            'price', 'cost', 'amount', 'fee', '金额', '价格', '费用',
            'price_per_month', 'monthly_price', 'total_price'
        ]
        return any(kw in key.lower() for kw in price_keywords)

    def _is_user_field(self, key: str) -> bool:
        """判断是否为用户数量字段"""
        user_keywords = ['users', 'max_users', 'user_count', '用户数', '用户']
        return any(kw in key.lower() for kw in user_keywords)

    def _should_expand_top_level(self, data: Dict) -> bool:
        """判断是否需要展开顶级字段"""
        # 如果顶级字段较多，且有嵌套结构，则展开
        if len(data) > 3:
            has_nested = any(isinstance(v, (dict, list)) for v in data.values())
            return has_nested
        return False


__all__ = ["JSONParser"]