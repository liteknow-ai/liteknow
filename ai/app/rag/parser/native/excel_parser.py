"""Excel/CSV解析器"""

import os
import pandas as pd
from typing import List, Dict, Any, Optional, Callable

from ...chunk.models import (
    StructuredDoc, DocumentType, ParseStatus,
    HeadingNode, SectionIndex, TableIndex
)
from .base_parser import BaseParser
from loguru import logger


class ExcelParser(BaseParser):
    """Excel/CSV解析器

    核心：
    - 解析Sheet结构
    - 自动检测表头位置
    - 生成表格索引
    - 以Sheet为虚拟章节
    """

    @property
    def supported_types(self) -> List[DocumentType]:
        return [DocumentType.EXCEL, DocumentType.CSV]

    def parse(self, file_path: str, metadata: Dict[str, Any] = None, progress_callback: Optional[Callable[[int, int, str], None]] = None) -> StructuredDoc:
        """解析Excel/CSV文件"""
        ext = os.path.splitext(file_path)[1].lower()
        document_name = os.path.basename(file_path)
        doc_id = metadata.get("document_id", document_name) if metadata else document_name

        tables: List[TableIndex] = []
        sections: List[SectionIndex] = []
        headings: List[HeadingNode] = []
        full_content = ""

        try:
            if ext == '.csv':
                # CSV作为单Sheet处理，尝试检测表头
                df = self._read_with_header_detection(file_path, is_csv=True)
                table, content = self._process_single_table(df, 0, "Sheet1", 0)
                tables.append(table)
                full_content = content

                # CSV无标题层级，创建虚拟标题
                root_heading = HeadingNode(
                    level=1,
                    title=document_name,
                    raw_title=document_name,
                    position=0,
                )
                headings.append(root_heading)

                section = SectionIndex(
                    section_id="sheet-0",
                    heading=root_heading,
                    start_offset=0,
                    end_offset=len(content),
                    has_table=True,
                )
                sections.append(section)

            else:
                # Excel多Sheet处理
                xls = pd.ExcelFile(file_path)
                offset = 0

                for sheet_idx, sheet_name in enumerate(xls.sheet_names):
                    # 尝试检测表头位置
                    df = self._read_with_header_detection(file_path, sheet_name=sheet_name)

                    # Sheet作为一级标题
                    heading = HeadingNode(
                        level=1,
                        title=sheet_name,
                        raw_title=sheet_name,
                        position=offset,
                    )
                    headings.append(heading)

                    # 处理表格
                    table, content = self._process_single_table(df, sheet_idx, sheet_name, offset)
                    tables.append(table)
                    full_content += content + "\n\n"

                    # 创建章节索引
                    section = SectionIndex(
                        section_id=f"sheet-{sheet_idx}",
                        heading=heading,
                        start_offset=offset,
                        end_offset=offset + len(content),
                        has_table=True,
                    )
                    sections.append(section)

                    offset += len(content) + 10

                xls.close()

            parse_status = ParseStatus.SUCCESS

        except Exception as e:
            logger.error(f"[ExcelParser] 解析失败: {e}")
            parse_status = ParseStatus.FALLBACK

        return StructuredDoc(
            document_type=DocumentType.EXCEL if ext != '.csv' else DocumentType.CSV,
            parse_status=parse_status,
            headings=headings,
            sections=sections,
            tables=tables,
            images=[],
            equations=[],
            metadata={
                "document_id": doc_id,
                "document_name": document_name,
                "total_sheets": len(tables),
                "is_csv": ext == '.csv',
                **(metadata or {})
            },
            file_path=file_path,
            full_content=full_content,
            is_csv=(ext == '.csv'),
        )

    def _read_with_header_detection(
        self,
        file_path: str,
        sheet_name: str = None,
        is_csv: bool = False,
        max_header_search: int = 10,
    ) -> pd.DataFrame:
        """智能检测表头位置并读取Excel/CSV

        检测逻辑：
        1. 默认第一行为表头
        2. 如果列名包含大量 "Unnamed"，尝试向下寻找真正的表头
        3. 表头特征：非空、不全是数字、有语义含义
        """
        # 第一次读取（默认表头在第0行）
        if is_csv:
            df = pd.read_csv(file_path)
        else:
            df = pd.read_excel(file_path, sheet_name=sheet_name)

        # 检查是否有大量 Unnamed 列
        unnamed_count = sum(1 for col in df.columns if str(col).startswith('Unnamed'))
        total_cols = len(df.columns)

        # 如果超过一半是 Unnamed，尝试寻找真正的表头
        if unnamed_count > total_cols * 0.5:
            logger.info(f"[ExcelParser] 检测到{unnamed_count}个Unnamed列，尝试寻找表头")

            # 不使用表头模式读取，获取原始数据
            if is_csv:
                raw_df = pd.read_csv(file_path, header=None)
            else:
                raw_df = pd.read_excel(file_path, sheet_name=sheet_name, header=None)

            # 寻找表头行
            header_row_idx = self._find_header_row(raw_df, max_header_search)

            if header_row_idx > 0:
                logger.info(f"[ExcelParser] 找到表头在第{header_row_idx}行")

                # 重新读取，指定表头行
                if is_csv:
                    df = pd.read_csv(file_path, header=header_row_idx)
                else:
                    df = pd.read_excel(file_path, sheet_name=sheet_name, header=header_row_idx)

                # 清理可能的空列
                df = df.dropna(axis=1, how='all')

        # 清理列名中的特殊字符
        df.columns = [self._clean_column_name(col) for col in df.columns]

        return df

    def _find_header_row(self, raw_df: pd.DataFrame, max_search: int) -> int:
        """寻找表头行

        表头特征：
        - 所有单元格非空或大部分非空
        - 内容不是纯数字（表头通常是文字描述）
        - 没有重复值
        """
        for idx in range(min(max_search, len(raw_df))):
            row = raw_df.iloc[idx]

            # 检查非空率
            non_null_ratio = row.notna().sum() / len(row)
            if non_null_ratio < 0.8:
                continue

            # 检查是否为纯数字（表头应该是文字）
            numeric_count = 0
            for val in row:
                if pd.notna(val):
                    try:
                        float(str(val).strip())
                        numeric_count += 1
                    except (ValueError, TypeError):
                        pass

            numeric_ratio = numeric_count / row.notna().sum()
            if numeric_ratio > 0.7:  # 超过70%是数字，不是表头
                continue

            # 检查是否有重复值（表头不应该重复）
            unique_ratio = len(set(row.dropna())) / row.notna().sum()
            if unique_ratio < 0.9:  # 有大量重复，可能不是表头
                continue

            # 找到表头行
            return idx

        # 未找到，使用默认第0行
        return 0

    def _clean_column_name(self, col) -> str:
        """清理列名"""
        col_str = str(col).strip()

        # 如果是 Unnamed，转换为空字符串或序号
        if col_str.startswith('Unnamed'):
            return ""

        return col_str

    def _process_single_table(
        self,
        df,
        table_idx: int,
        sheet_name: str,
        offset: int,
    ) -> tuple:
        """处理单个表格"""
        # 过滤空列
        df = df.dropna(axis=1, how='all')

        # 构建表头（处理空列名）
        headers = []
        for i, col in enumerate(df.columns):
            if str(col).strip():
                headers.append(str(col))
            else:
                headers.append(f"列{i+1}")

        header = " | ".join(headers)

        # 构建行数据
        rows_data = []
        rows_data.append(headers)  # 表头行

        for _, row in df.iterrows():
            # 过滤全空行
            if row.isna().all():
                continue
            row_data = [str(v) if pd.notna(v) else "" for v in row]
            rows_data.append(row_data)

        # 构建Markdown内容
        md_lines = []
        md_lines.append(f"| {header} |")
        md_lines.append(f"| {' | '.join('---' for _ in headers)} |")

        for row_data in rows_data[1:]:  # 跳过表头行
            row_text = " | ".join(row_data)
            md_lines.append(f"| {row_text} |")

        content = "\n".join(md_lines)

        table = TableIndex(
            table_id=f"table-{table_idx}",
            table_type="standalone",
            header=header,
            start_offset=offset,
            end_offset=offset + len(content),
            page_numbers=[0],
            section_id=f"sheet-{table_idx}",
            row_count=len(rows_data) - 1,  # 减去表头行
            sheet_name=sheet_name,
            table_index=table_idx,
            rows_data=rows_data,
            is_cross_page=False,
        )

        return table, content


__all__ = ["ExcelParser"]