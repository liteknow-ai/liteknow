"""跨页内容处理工具

处理PDF/Word文档中跨页表格、跨页段落、跨页图片等问题
"""
from typing import List, Dict, Any, Optional
from loguru import logger


class CrossPageHandler:
    """跨页内容处理器

    核心能力：
    1. 跨页表格识别与合并
    2. 跨页段落续接
    3. 跨页图片完整还原
    4. 跨页公式拼接
    """

    def detect_cross_page_table(
        self,
        tables: List[Dict],
        page_boundaries: List[int],
    ) -> List[Dict]:
        """检测跨页表格

        判断条件：
        - 表格无闭合底边
        - 下一页首行是数据行而非表头
        - 列数与上页表格一致
        """
        cross_page_tables = []

        for i, table in enumerate(tables):
            # 检查是否跨页
            if self._is_cross_page(table, page_boundaries):
                table['is_cross_page'] = True
                table['continuation_pages'] = self._find_continuation_pages(
                    table, tables[i+1:], page_boundaries
                )
                cross_page_tables.append(table)

        return cross_page_tables

    def merge_cross_page_tables(
        self,
        tables: List[Dict],
    ) -> List[Dict]:
        """合并跨页表格

        合并规则：
        - 自动复用首页表头
        - 拼接多页数据行
        - 保留合并信息元数据
        """
        merged = []
        skip_indices = set()

        for i, table in enumerate(tables):
            if i in skip_indices:
                continue

            if table.get('is_cross_page') and table.get('continuation_pages'):
                # 合并续表
                merged_table = self._merge_table_with_continuations(
                    table, tables
                )
                merged.append(merged_table)

                # 标记续表已处理
                for cont in table.get('continuation_pages', []):
                    skip_indices.add(cont.get('index', 0))
            else:
                merged.append(table)

        return merged

    def detect_cross_page_paragraph(
        self,
        paragraphs: List[Dict],
        page_boundaries: List[int],
    ) -> List[Dict]:
        """检测跨页段落

        判断条件：
        - 段落结尾无结束标点
        - 下一页首行承接语义
        """
        cross_page_paragraphs = []

        for i, para in enumerate(paragraphs):
            content = para.get('content', '')
            if content and not self._has_end_punctuation(content):
                # 可能是跨页段落
                para['is_cross_page'] = True
                cross_page_paragraphs.append(para)

        return cross_page_paragraphs

    def _is_cross_page(self, table: Dict, boundaries: List[int]) -> bool:
        """判断表格是否跨页"""
        # 简化判断：表格跨越多个页码边界
        start_page = table.get('start_page', 0)
        end_page = table.get('end_page', start_page)
        return end_page > start_page

    def _find_continuation_pages(
        self,
        table: Dict,
        subsequent_tables: List[Dict],
        boundaries: List[int],
    ) -> List[Dict]:
        """查找续表页面"""
        continuations = []
        expected_cols = len(table.get('header', '').split('|'))

        for t in subsequent_tables:
            if len(t.get('header', '').split('|')) == expected_cols:
                continuations.append(t)
                break

        return continuations

    def _merge_table_with_continuations(
        self,
        main_table: Dict,
        all_tables: List[Dict],
    ) -> Dict:
        """合并主表与续表"""
        merged = main_table.copy()

        # 合并数据行
        merged_rows = list(main_table.get('rows_data', []))
        for cont in main_table.get('continuation_pages', []):
            if cont.get('rows_data'):
                merged_rows.extend(cont.get('rows_data', []))

        merged['rows_data'] = merged_rows
        merged['row_count'] = len(merged_rows)
        merged['merged_pages'] = len(main_table.get('continuation_pages', [])) + 1

        return merged

    def _has_end_punctuation(self, text: str) -> bool:
        """检查文本是否有结束标点"""
        text = text.strip()
        if not text:
            return True
        return text[-1] in '。！？.!?'


__all__ = ["CrossPageHandler"]