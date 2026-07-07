"""表格合并工具

处理表格合并、表头继承、行数据拼接
"""
from typing import List, Dict, Any, Optional
from loguru import logger


class TableMergeHandler:
    """表格合并处理器

    核心能力：
    1. 表头继承（续表复用首页表头）
    2. 行数据拼接（多页数据行合并）
    3. 合并单元格还原
    4. Markdown表格生成
    """

    def merge_tables(
        self,
        tables: List[Dict],
        config: Dict[str, Any] = None,
    ) -> List[Dict]:
        """合并表格列表

        Args:
            tables: 表格索引列表
            config: 合并配置

        Returns:
            合并后的表格列表
        """
        merged_tables = []

        for table in tables:
            if table.get('is_cross_page'):
                merged = self._merge_cross_page_table(table)
                merged_tables.append(merged)
            else:
                merged_tables.append(table)

        return merged_tables

    def inherit_header(
        self,
        continuation_table: Dict,
        main_table_header: List[str],
    ) -> List[str]:
        """继承表头

        续表自动复用首页表头，避免无表头问题
        """
        if not continuation_table.get('header'):
            return main_table_header
        return continuation_table.get('header', [])

    def build_markdown_table(
        self,
        rows_data: List[List[str]],
        header: List[str] = None,
    ) -> str:
        """构建Markdown表格

        Args:
            rows_data: 行数据（含表头行）
            header: 可选表头（如需覆盖）

        Returns:
            Markdown格式表格字符串
        """
        if not rows_data:
            return ""

        lines = []

        # 使用传入表头或第一行作为表头
        actual_header = header if header else rows_data[0]

        # 表头行
        header_text = " | ".join(str(cell) for cell in actual_header)
        separator = " | ".join("---" for _ in actual_header)
        lines.append(f"| {header_text} |")
        lines.append(f"| {separator} |")

        # 数据行（跳过表头行如果使用rows_data第一行）
        start_idx = 1 if not header and len(rows_data) > 0 else 0
        for row in rows_data[start_idx:]:
            row_text = " | ".join(str(cell) if cell else "" for cell in row)
            lines.append(f"| {row_text} |")

        return "\n".join(lines)

    def split_large_table(
        self,
        rows_data: List[List[str]],
        max_rows: int,
        overlap_rows: int = 2,
    ) -> List[List[List[str]]]:
        """分割大表格

        Args:
            rows_data: 行数据（含表头）
            max_rows: 单块最大行数
            overlap_rows: 行重叠数

        Returns:
            分割后的行数据列表
        """
        if len(rows_data) <= max_rows:
            return [rows_data]

        header = rows_data[0]
        data_rows = rows_data[1:]

        chunks = []
        current_rows = []

        for row in data_rows:
            if len(current_rows) >= max_rows - 1:  # 减去表头行
                # 输出当前块
                chunks.append([header] + current_rows)

                # 保留重叠行
                overlap = current_rows[-overlap_rows:] if len(current_rows) > overlap_rows else current_rows
                current_rows = overlap.copy()

            current_rows.append(row)

        # 最后一块
        if current_rows:
            chunks.append([header] + current_rows)

        return chunks

    def _merge_cross_page_table(self, table: Dict) -> Dict:
        """合并跨页表格"""
        merged = table.copy()

        # 如果有续表数据，合并行
        if table.get('continuation_rows'):
            merged['rows_data'] = table.get('rows_data', []) + table.get('continuation_rows', [])
            merged['row_count'] = len(merged['rows_data'])

        return merged


__all__ = ["TableMergeHandler"]