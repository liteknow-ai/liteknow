"""PPT解析器

核心：
- 逐页解析幻灯片
- 单页为独立语义单元
- 提取页面表格、图片
- 支持.ppt格式（通过LibreOffice转换）
"""

import os
import subprocess
import tempfile
import shutil
from typing import List, Dict, Any, Optional, Callable

from ...chunk.models import (
    StructuredDoc, DocumentType, ParseStatus,
    HeadingNode, SectionIndex, TableIndex
)
from .base_parser import BaseParser
from loguru import logger


class PPTParser(BaseParser):
    """PPT解析器

    核心：
    - 逐页解析幻灯片
    - 单页为独立语义单元
    - 提取页面表格、图片
    - 支持.ppt格式（LibreOffice自动转换为.pptx）
    """

    @property
    def supported_types(self) -> List[DocumentType]:
        return [DocumentType.PPT]

    def _convert_ppt_to_pptx(self, ppt_path: str) -> Optional[str]:
        """将.ppt格式转换为.pptx格式

        使用LibreOffice headless模式进行转换

        Args:
            ppt_path: .ppt文件路径

        Returns:
            转换后的.pptx文件路径，失败返回None
        """
        output_dir = tempfile.mkdtemp(prefix="ppt_convert_")

        try:
            soffice_paths = [
                "soffice",
                "libreoffice",
                "/usr/bin/soffice",
                "/usr/bin/libreoffice",
                "/Applications/LibreOffice.app/Contents/MacOS/soffice",
                "C:\\Program Files\\LibreOffice\\program\\soffice.exe",
                "C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe",
            ]

            soffice_cmd = None
            for path in soffice_paths:
                try:
                    result = subprocess.run(
                        [path, "--version"],
                        capture_output=True,
                        text=True,
                        timeout=5,
                    )
                    if result.returncode == 0:
                        soffice_cmd = path
                        break
                except (FileNotFoundError, subprocess.TimeoutExpired):
                    continue

            if not soffice_cmd:
                logger.warning("[PPTParser] LibreOffice未安装，无法转换.ppt格式")
                return None

            result = subprocess.run(
                [
                    soffice_cmd,
                    "--headless",
                    "--convert-to", "pptx",
                    "--outdir", output_dir,
                    ppt_path,
                ],
                capture_output=True,
                text=True,
                timeout=60,
            )

            if result.returncode != 0:
                logger.error(f"[PPTParser] LibreOffice转换失败: {result.stderr}")
                return None

            ppt_name = os.path.splitext(os.path.basename(ppt_path))[0]
            pptx_path = os.path.join(output_dir, f"{ppt_name}.pptx")

            if os.path.exists(pptx_path):
                logger.info(f"[PPTParser] .ppt转换成功: {ppt_path} -> {pptx_path}")
                return pptx_path
            else:
                logger.error(f"[PPTParser] 转换后文件不存在: {pptx_path}")
                return None

        except subprocess.TimeoutExpired:
            logger.error("[PPTParser] LibreOffice转换超时")
            return None
        except Exception as e:
            logger.error(f"[PPTParser] .ppt转换异常: {e}")
            return None

    def parse(self, file_path: str, metadata: Dict[str, Any] = None, progress_callback: Optional[Callable[[int, int, str], None]] = None) -> StructuredDoc:
        """解析PPT文档

        注意：
        - 支持 .pptx 格式直接解析
        - 支持 .ppt 格式通过LibreOffice转换为.pptx后解析
        """
        document_name = os.path.basename(file_path)
        doc_id = metadata.get("document_id", document_name) if metadata else document_name

        # 检测文件格式
        ext = os.path.splitext(file_path)[1].lower()
        actual_file_path = file_path
        converted_pptx_path = None

        if ext == '.ppt':
            logger.info(f"[PPTParser] 检测到.ppt格式，尝试转换为.pptx: {file_path}")
            converted_pptx_path = self._convert_ppt_to_pptx(file_path)
            if converted_pptx_path:
                actual_file_path = converted_pptx_path
                ext = '.pptx'
            else:
                root_heading = HeadingNode(
                    level=1,
                    title=document_name,
                    raw_title=document_name,
                    position=0,
                )
                return StructuredDoc(
                    document_type=DocumentType.PPT,
                    parse_status=ParseStatus.FAILED,
                    headings=[root_heading],
                    sections=[],
                    tables=[],
                    images=[],
                    equations=[],
                    metadata={
                        "document_id": doc_id,
                        "document_name": document_name,
                        "error": ".ppt格式转换失败，请安装LibreOffice或将文件转换为.pptx格式后上传",
                        "conversion_help": "LibreOffice安装: https://www.libreoffice.org/download/",
                        **(metadata or {})
                    },
                    file_path=file_path,
                    full_content="",
                )

        headings: List[HeadingNode] = []
        sections: List[SectionIndex] = []
        tables: List[TableIndex] = []
        full_content = ""

        try:
            from pptx import Presentation

            prs = Presentation(actual_file_path)
            total_pages = len(prs.slides)
            offset = 0

            for slide_idx, slide in enumerate(prs.slides):
                page_title = f"第{slide_idx + 1}页"
                page_content_parts = []

                # 提取页面标题
                if slide.shapes.title:
                    page_title = slide.shapes.title.text.strip()

                # 创建页面标题节点
                heading = HeadingNode(
                    level=1,
                    title=page_title,
                    raw_title=page_title,
                    position=offset,
                    page_number=slide_idx + 1,
                )
                headings.append(heading)

                # 提取页面所有文本
                for shape in slide.shapes:
                    if hasattr(shape, "text") and shape.text.strip():
                        page_content_parts.append(shape.text.strip())

                    # 提取表格
                    if shape.has_table:
                        table_data = self._extract_ppt_table(shape.table)
                        if table_data:
                            md_table = self._build_table_markdown(table_data)
                            page_content_parts.append(md_table)

                            table_idx = len(tables)
                            table_index = TableIndex(
                                table_id=f"table-{table_idx}",
                                table_type="embedded",
                                header=" | ".join(table_data[0]),
                                start_offset=offset,
                                end_offset=offset + len(md_table),
                                page_numbers=[slide_idx + 1],
                                section_id=f"slide-{slide_idx}",
                                row_count=len(table_data) - 1,
                                table_index=table_idx,
                                rows_data=table_data,
                            )
                            tables.append(table_index)

                # 构建页面内容
                page_content = "\n".join(page_content_parts)
                full_content += f"## {page_title}\n\n{page_content}\n\n"

                # 创建章节索引（每页一个章节）
                section = SectionIndex(
                    section_id=f"slide-{slide_idx}",
                    heading=heading,
                    start_offset=offset,
                    end_offset=offset + len(page_content),
                    page_number=slide_idx + 1,
                    has_table=len([t for t in tables if t.section_id == f"slide-{slide_idx}"]) > 0,
                )
                sections.append(section)

                offset += len(page_content) + 10

            parse_status = ParseStatus.SUCCESS

        except Exception as e:
            logger.error(f"[PPTParser] 解析失败: {e}")
            parse_status = ParseStatus.FALLBACK

        # 清理转换后的临时文件
        if converted_pptx_path and os.path.exists(converted_pptx_path):
            try:
                temp_dir = os.path.dirname(converted_pptx_path)
                shutil.rmtree(temp_dir, ignore_errors=True)
                logger.info(f"[PPTParser] 清理临时转换文件: {temp_dir}")
            except Exception as e:
                logger.warning(f"[PPTParser] 清理临时文件失败: {e}")

        return StructuredDoc(
            document_type=DocumentType.PPT,
            parse_status=parse_status,
            headings=headings,
            sections=sections,
            tables=tables,
            images=[],
            equations=[],
            metadata={
                "document_id": doc_id,
                "document_name": document_name,
                "total_pages": len(headings),
                "ppt_total_page": len(headings),  # PPT专属：总页数
                **(metadata or {})
            },
            file_path=file_path,
            full_content=full_content,
        )

    def _extract_ppt_table(self, table) -> List[List[str]]:
        """提取PPT表格"""
        rows = []
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells]
            rows.append(cells)
        return rows if rows else []

    def _build_table_markdown(self, table_data: List[List[str]]) -> str:
        """构建Markdown表格"""
        if not table_data:
            return ""

        lines = []
        header = " | ".join(table_data[0])
        separator = " | ".join("---" for _ in table_data[0])
        lines.append(f"| {header} |")
        lines.append(f"| {separator} |")

        for row in table_data[1:]:
            row_text = " | ".join(cell if cell else "" for cell in row)
            lines.append(f"| {row_text} |")

        return "\n".join(lines)


__all__ = ["PPTParser"]