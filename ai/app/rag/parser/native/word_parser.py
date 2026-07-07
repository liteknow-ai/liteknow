"""Word解析器

核心：
- 解析标题树、章节段落
- 按文档顺序提取内嵌表格（表格插入到实际位置）
- 绑定表格与所属章节
- 图片实际提取并上传到存储服务
- 支持.doc格式（通过LibreOffice转换）

大文档处理：
- normal: 内存直接处理（文档较小）
- streaming: 流式处理+临时文件（文档较大，防止内存溢出）
"""

import os
import io
import gc
import subprocess
import tempfile
import shutil
from typing import List, Dict, Any, Optional, Callable, Tuple

from ...chunk.models import (
    StructuredDoc, DocumentType, ParseStatus,
    HeadingNode, SectionIndex, TableIndex, ImageIndex, EquationIndex
)
from .base_parser import BaseParser
from ...chunk.utils.formula_image_handler import FormulaImageHandler
from ...chunk.utils.storage_client import StorageClient
from ...chunk.config.chunk_config import ChunkConfig
from loguru import logger

# 用于XML元素迭代
from docx.oxml.ns import qn


class WordParser(BaseParser):
    """Word解析器 - 支持大文档处理"""

    @property
    def supported_types(self) -> List[DocumentType]:
        return [DocumentType.WORD]

    def __init__(self, config: Optional[ChunkConfig] = None):
        self.formula_handler = FormulaImageHandler()
        self.storage_client = StorageClient()
        self.config = config or ChunkConfig()

    def _convert_doc_to_docx(self, doc_path: str) -> Optional[str]:
        """将.doc格式转换为.docx格式"""
        output_dir = tempfile.mkdtemp(prefix="doc_convert_")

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
                logger.warning("[WordParser] LibreOffice未安装，无法转换.doc格式")
                return None

            result = subprocess.run(
                [
                    soffice_cmd,
                    "--headless",
                    "--convert-to", "docx",
                    "--outdir", output_dir,
                    doc_path,
                ],
                capture_output=True,
                text=True,
                timeout=60,
            )

            if result.returncode != 0:
                logger.error(f"[WordParser] LibreOffice转换失败: {result.stderr}")
                return None

            doc_name = os.path.splitext(os.path.basename(doc_path))[0]
            docx_path = os.path.join(output_dir, f"{doc_name}.docx")

            if os.path.exists(docx_path):
                logger.info(f"[WordParser] .doc转换成功: {doc_path} -> {docx_path}")
                return docx_path
            else:
                logger.error(f"[WordParser] 转换后文件不存在: {docx_path}")
                return None

        except subprocess.TimeoutExpired:
            logger.error("[WordParser] LibreOffice转换超时")
            return None
        except Exception as e:
            logger.error(f"[WordParser] .doc转换异常: {e}")
            return None

    def parse(
        self,
        file_path: str,
        metadata: Dict[str, Any] = None,
        progress_callback: Optional[Callable[[int, int, str], None]] = None,
    ) -> StructuredDoc:
        """解析Word文档

        根据文档大小自动选择处理策略：
        - normal: 内存直接处理（<=500元素）
        - streaming: 流式处理+临时文件（>500元素，防止内存溢出）

        Args:
            file_path: Word文件路径
            metadata: 基础元数据
            progress_callback: 进度回调函数(current, total, message)
        """
        # 优先使用metadata中的document_name（原始文件名），避免使用临时文件UUID名
        document_name = metadata.get("document_name", os.path.basename(file_path))
        doc_id = metadata.get("document_id", document_name) if metadata else document_name
        document_id_int = metadata.get("document_id_int", 0) if metadata else 0

        # 检测文件格式
        ext = os.path.splitext(file_path)[1].lower()
        actual_file_path = file_path
        converted_docx_path = None

        if ext == '.doc':
            if progress_callback:
                progress_callback(0, 100, "转换.doc格式为.docx")

            converted_docx_path = self._convert_doc_to_docx(file_path)
            if converted_docx_path:
                actual_file_path = converted_docx_path
                ext = '.docx'
            else:
                return self._create_conversion_failed_result(file_path, document_name, doc_id, metadata)

        try:
            from docx import Document

            if progress_callback:
                progress_callback(5, 100, "加载Word文档")

            doc = Document(actual_file_path)

            # 根据段落数量判断处理策略
            total_paragraphs = len(doc.paragraphs)
            total_tables = len(doc.tables)
            total_elements = total_paragraphs + total_tables

            use_streaming = self.config.needs_streaming(total_elements=total_elements)
            strategy = "streaming" if use_streaming else "normal"
            logger.info(f"[WordParser] 文档策略: {strategy}, 段落数={total_paragraphs}, 表格数={total_tables}")

            if use_streaming:
                result = self._parse_streaming(
                    doc, file_path, document_name, doc_id, document_id_int, metadata,
                    total_paragraphs, total_tables, progress_callback
                )
            else:
                result = self._parse_normal(
                    doc, file_path, document_name, doc_id, document_id_int, metadata,
                    progress_callback
                )

            # 清理转换后的临时文件
            if converted_docx_path and os.path.exists(converted_docx_path):
                temp_dir = os.path.dirname(converted_docx_path)
                shutil.rmtree(temp_dir, ignore_errors=True)
                logger.info(f"[WordParser] 清理临时转换文件: {temp_dir}")

            return result

        except Exception as e:
            logger.error(f"[WordParser] 解析失败: {e}")
            if progress_callback:
                progress_callback(100, 100, f"解析失败: {str(e)}")
            return self._create_fallback_result(file_path, document_name, doc_id, metadata, str(e))

    
    def _parse_normal(
        self,
        doc,
        file_path: str,
        document_name: str,
        doc_id: str,
        document_id_int: int,
        metadata: Dict[str, Any],
        progress_callback: Optional[Callable] = None,
    ) -> StructuredDoc:
        """普通处理 - 内存直接处理"""
        if progress_callback:
            progress_callback(10, 100, "开始解析文档")

        return self._build_structured_doc(
            doc, file_path, document_name, doc_id, document_id_int, metadata,
            progress_callback
        )

    
    def _parse_streaming(
        self,
        doc,
        file_path: str,
        document_name: str,
        doc_id: str,
        document_id_int: int,
        metadata: Dict[str, Any],
        total_paragraphs: int,
        total_tables: int,
        progress_callback: Optional[Callable] = None,
    ) -> StructuredDoc:
        """流式处理 - 大文档使用临时文件防止内存溢出"""
        batch_size = self.config.large_document.batch_size

        if progress_callback:
            progress_callback(10, 100, f"开始流式处理: {total_paragraphs}段落")

        # 分批处理并写入临时文件
        temp_dir = tempfile.mkdtemp(prefix="word_chunks_")
        temp_files = []
        total_batches = (total_paragraphs - 1) // batch_size + 1

        collected_headings = []
        section_positions = []
        content_accumulated_offset = 0
        image_counter = 0

        root_heading = HeadingNode(
            level=0, title=document_name, raw_title=document_name, position=0,
        )

        for batch_num in range(total_batches):
            batch_start = batch_num * batch_size
            batch_end = min(batch_start + batch_size, total_paragraphs)

            if progress_callback:
                progress_pct = 10 + int((batch_num / total_batches) * 50)
                progress_callback(progress_pct, 100, f"处理批次 {batch_num+1}/{total_batches}")

            batch_paragraphs = list(doc.paragraphs)[batch_start:batch_end]
            batch_data = {
                "paragraphs": [],
                "headings": [],
                "start_offset": content_accumulated_offset,
            }

            for para in batch_paragraphs:
                text = para.text.strip()
                level = self._detect_heading_level(para)

                para_data = {
                    "text": text,
                    "level": level,
                    "offset": content_accumulated_offset,
                }

                if level > 0:
                    heading_start_pos = content_accumulated_offset
                    collected_headings.append((level, text, heading_start_pos))
                    section_positions.append((level, text, heading_start_pos, -1))

                    heading_prefix = "#" * level
                    heading_md = f"{heading_prefix} {text}\n\n"
                    content_accumulated_offset += len(heading_md)
                else:
                    if text:
                        content_accumulated_offset += len(text) + 1

                batch_data["paragraphs"].append(para_data)
                if level > 0:
                    batch_data["headings"].append((level, text, content_accumulated_offset))

            # 写入临时文件
            temp_file = os.path.join(temp_dir, f"batch_{batch_num}.json")
            import json
            with open(temp_file, 'w', encoding='utf-8') as f:
                json.dump(batch_data, f, ensure_ascii=False)
            temp_files.append(temp_file)

            # 内存释放
            del batch_paragraphs
            del batch_data
            if self.config.memory_control.enable_monitoring:
                gc.collect()

        if progress_callback:
            progress_callback(60, 100, "批次处理完成，开始合并")

        # 从临时文件合并并构建结果
        content_parts = []
        for temp_file in temp_files:
            with open(temp_file, 'r', encoding='utf-8') as f:
                batch_data = json.load(f)
                for para_data in batch_data["paragraphs"]:
                    text = para_data["text"]
                    level = para_data["level"]
                    if level > 0:
                        heading_prefix = "#" * level
                        content_parts.append(f"{heading_prefix} {text}\n\n")
                    elif text:
                        content_parts.append(text + "\n")

        # 清理临时文件
        shutil.rmtree(temp_dir, ignore_errors=True)

        return self._finalize_structured_doc(
            doc, file_path, document_name, doc_id, document_id_int, metadata,
            content_parts, collected_headings, section_positions,
            root_heading, total_tables, None, progress_callback
        )

    def _build_structured_doc(
        self,
        doc,
        file_path: str,
        document_name: str,
        doc_id: str,
        document_id_int: int,
        metadata: Dict[str, Any],
        progress_callback: Optional[Callable] = None,
    ) -> StructuredDoc:
        """构建结构化文档 - 按文档元素顺序处理

        核心改进：
        - 使用XML迭代获取段落和表格的正确顺序
        - 表格插入到实际位置而非末尾
        """
        headings: List[HeadingNode] = []
        sections: List[SectionIndex] = []
        tables: List[TableIndex] = []
        images: List[ImageIndex] = []
        equations: List[EquationIndex] = []

        content_accumulated_offset = 0
        collected_headings = []
        section_positions = []
        content_parts = []

        if progress_callback:
            progress_callback(20, 100, "解析文档结构")

        # 根标题 - 使用传入的document_name（原始文件名）
        root_heading = HeadingNode(
            level=0, title=document_name, raw_title=document_name, position=0,
        )
        headings.append(root_heading)

        # 使用XML迭代获取段落和表格的正确顺序
        body = doc.element.body
        para_idx = 0  # 用于追踪doc.paragraphs索引
        table_idx = 0  # 用于追踪doc.tables索引

        for child in body.iterchildren():
            if child.tag == qn('w:p'):
                # 段落元素
                if para_idx < len(doc.paragraphs):
                    para = doc.paragraphs[para_idx]
                    para_idx += 1

                    # 获取段落文本
                    text = para.text.strip()

                    # 检测公式
                    para_formulas = self._extract_paragraph_formulas(para, content_accumulated_offset)
                    equations.extend(para_formulas)

                    # 检测标题级别
                    level = self._detect_heading_level(para)
                    if level > 0:
                        heading_start_pos = content_accumulated_offset
                        collected_headings.append((level, text, heading_start_pos))

                        heading_prefix = "#" * level
                        heading_md = f"{heading_prefix} {text}\n\n"
                        content_parts.append(heading_md)
                        content_accumulated_offset += len(heading_md)

                        section_positions.append((level, text, heading_start_pos, -1))
                    else:
                        if text:
                            # 检测是否为代码块（通过字体和内容检测）
                            is_code = self._detect_code_block(para)
                            if is_code:
                                # 转换为代码块格式（去除行号）
                                code_content = self._convert_to_code_block(text)
                                if code_content:
                                    content_parts.append(code_content)
                                    content_accumulated_offset += len(code_content)
                            else:
                                content_parts.append(text + "\n")
                                content_accumulated_offset += len(text) + 1

            elif child.tag == qn('w:tbl'):
                # 表格元素 - 插入到当前位置
                if table_idx < len(doc.tables):
                    table = doc.tables[table_idx]
                    table_idx += 1

                    table_data = self._extract_table_data(table)
                    if table_data and len(table_data) > 1:
                        md_table = self._build_table_markdown(table_data)

                        table_start = content_accumulated_offset
                        content_parts.append("\n" + md_table + "\n\n")
                        content_accumulated_offset += len(md_table) + 3

                        # 查找表格所属章节
                        table_section_id = self._find_table_section_id(table_start, [])

                        tables.append(TableIndex(
                            table_id=f"table-{len(tables)}",
                            table_type="embedded",
                            header=" | ".join(table_data[0]) if table_data[0] else "",
                            start_offset=table_start,
                            end_offset=content_accumulated_offset,
                            page_numbers=[0],
                            section_id=table_section_id,
                            row_count=len(table_data) - 1,
                            table_index=len(tables),
                            rows_data=table_data,
                        ))

        if progress_callback:
            progress_callback(60, 100, f"解析完成: {len(collected_headings)}标题, {len(tables)}表格")

        return self._finalize_structured_doc(
            doc, file_path, document_name, doc_id, document_id_int, metadata,
            content_parts, collected_headings, section_positions,
            root_heading, len(tables), tables, progress_callback
        )

    def _detect_code_block(self, para) -> bool:
        """检测段落是否为代码块或plaintext

        通过以下特征检测：
        1. 字体为代码字体（Consolas, Courier, monospace等）
        2. 段落包含代码特征（花括号、分号、缩进等）
        3. 内容带行号前缀
        """
        # 检查字体
        for run in para.runs:
            if run.font and run.font.name:
                font_name = run.font.name.lower()
                if any(code_font in font_name for code_font in ['consolas', 'courier', 'monospace', 'mono', 'code', 'fixed', 'terminal']):
                    return True

        # 检查内容特征
        text = para.text.strip()
        if not text:
            return False

        # 代码特征检测
        import re
        code_patterns = [
            r'[{}\[\]();]',  # 代码括号和分号
            r'^\s*(public|private|class|def|function|import|return|if|else|for|while|var|let|const)\s',  # 关键字
            r'=\s*["\'].*["\']',  # 字符串赋值
            r'^\s*\w+\s*\(',  # 函数调用
            r'^\s*\w+\.\w+',  # 对象调用
            r'[A-Za-z_][A-Za-z0-9_]*\s*=',  # 变量赋值
            r'^\s*#\s*\w+',  # 注释
            r'^\s*//',  # JS注释
            r'\b(ERROR|INFO|DEBUG|WARN)\b',  # 日志级别
            r'^\d{4}-\d{2}-\d{2}',  # 日志时间戳
            r'^\s*\d+[\s.:\-]+\s*\w+',  # 带行号的内容
        ]

        for pattern in code_patterns:
            if re.search(pattern, text, re.IGNORECASE):
                # 确保不是普通文本中的引用
                if len(text) < 500 and not re.match(r'^(第|章节|[一二三四五六七八九十]+)', text):
                    # 排除明显的段落文本（有中文逗号、句号结尾）
                    if not re.search(r'[，。！？]$', text):
                        return True

        # 多行内容且带行号
        lines = text.split('\n')
        if len(lines) >= 2:
            line_number_count = sum(1 for line in lines if re.match(r'^\s*\d+[\s.:\-]+', line.strip()))
            if line_number_count / len(lines) >= 0.5:
                return True

        return False

    def _strip_line_number_prefix(self, text: str) -> str:
        """去除行号前缀

        支持多种行号格式：
        - "1  code" (数字+空格)
        - "1. code" (数字+点+空格)
        - "1: code" (数字+冒号+空格)
        - "  1  code" (前置空格)
        - "001  code" (带前导零)
        """
        import re
        # 匹配行号格式：可能有前导空格，数字，分隔符(. : - 空格)，后跟内容
        pattern = r'^\s*\d+[\s.:\-]+\s*'
        result = re.sub(pattern, '', text)
        return result.strip()

    def _convert_to_code_block(self, text: str) -> str:
        """将代码内容转换为markdown代码块格式

        处理逻辑：
        1. 去除每行的行号前缀
        2. 包装为 ```code``` 格式
        """
        import re
        if not text:
            return ""

        lines = text.split('\n')
        cleaned_lines = []

        for line in lines:
            # 去除行号前缀
            cleaned_line = self._strip_line_number_prefix(line)
            if cleaned_line:
                cleaned_lines.append(cleaned_line)

        if cleaned_lines:
            return "\n```\n" + "\n".join(cleaned_lines) + "\n```\n"

        return ""

    def _finalize_structured_doc(
        self,
        doc,
        file_path: str,
        document_name: str,
        doc_id: str,
        document_id_int: int,
        metadata: Dict[str, Any],
        content_parts: List[str],
        collected_headings: List[Tuple[int, str, int]],
        section_positions: List[Tuple[int, str, int, int]],
        root_heading: HeadingNode,
        total_tables: int,
        pre_created_tables: List[TableIndex] = None,
        progress_callback: Optional[Callable] = None,
    ) -> StructuredDoc:
        """完成结构化文档构建"""
        headings: List[HeadingNode] = [root_heading]
        sections: List[SectionIndex] = []
        # 使用已创建的表格列表（如果在迭代中已创建）
        tables: List[TableIndex] = pre_created_tables if pre_created_tables else []
        images: List[ImageIndex] = []
        equations: List[EquationIndex] = []

        # 构建完整内容
        full_content = "".join(content_parts)

        # 更新section结束位置
        content_accumulated_offset = len(full_content)
        for i, (level, text, start, _) in enumerate(section_positions):
            if i < len(section_positions) - 1:
                end = section_positions[i + 1][2]
            else:
                end = content_accumulated_offset
            section_positions[i] = (level, text, start, end)

        # 构建标题层级
        heading_nodes = []
        level_stack = {0: root_heading}

        for level, text, position in collected_headings:
            heading = HeadingNode(level=level, title=text, raw_title=text, position=position)

            parent_level = level - 1
            while parent_level >= 0 and parent_level not in level_stack:
                parent_level -= 1

            if parent_level in level_stack:
                level_stack[parent_level].add_child(heading)

            level_stack[level] = heading
            for l in list(level_stack.keys()):
                if l > level:
                    del level_stack[l]

            heading_nodes.append(heading)

        headings.extend(heading_nodes)

        if progress_callback:
            progress_callback(70, 100, "构建章节索引")

        # 构建SectionIndex
        heading_position_map = {}
        for i, (level, text, start_pos, end_pos) in enumerate(section_positions):
            if i < len(heading_nodes):
                heading_position_map[heading_nodes[i].title] = (heading_nodes[i], start_pos, end_pos)

        section_id_counter = 0
        for heading in heading_nodes:
            if heading.level <= 3:
                pos_info = heading_position_map.get(heading.title)
                if pos_info:
                    _, start_pos, end_pos = pos_info
                    if end_pos > start_pos:
                        sections.append(SectionIndex(
                            section_id=f"section-{section_id_counter}",
                            heading=heading,
                            start_offset=start_pos,
                            end_offset=end_pos,
                        ))
                        section_id_counter += 1

        if not sections and full_content:
            sections.append(SectionIndex(
                section_id="section-0",
                heading=root_heading,
                start_offset=0,
                end_offset=len(full_content),
            ))

        if progress_callback:
            progress_callback(80, 100, "提取图片")

        # 提取图片
        images = self._extract_and_upload_images(
            doc, sections, len(full_content), document_id_int, document_name,
            image_positions={}
        )

        if progress_callback:
            progress_callback(85, 100, f"表格已处理: {len(tables)}个")

        # 更新表格的section_id（基于当前位置）
        for table in tables:
            table.section_id = self._find_table_section_id(table.start_offset, sections)

        # 更新章节的表格标记
        for table in tables:
            if table.section_id:
                for section in sections:
                    if section.section_id == table.section_id:
                        section.has_table = True
                        break

        if progress_callback:
            progress_callback(100, 100, "解析完成")

        logger.info(f"[WordParser] 解析完成: headings={len(heading_nodes)}, sections={len(sections)}, tables={len(tables)}, images={len(images)}")

        return StructuredDoc(
            document_type=DocumentType.WORD,
            parse_status=ParseStatus.SUCCESS,
            headings=headings,
            sections=sections,
            tables=tables,
            images=images,
            equations=equations,
            metadata={
                "document_id": doc_id,
                "document_name": document_name,
                "total_paragraphs": len(doc.paragraphs),
                **(metadata or {})
            },
            file_path=file_path,
            full_content=full_content,
        )

    def _create_conversion_failed_result(
        self,
        file_path: str,
        document_name: str,
        doc_id: str,
        metadata: Dict[str, Any],
    ) -> StructuredDoc:
        """创建转换失败结果"""
        root_heading = HeadingNode(
            level=1, title=document_name, raw_title=document_name, position=0,
        )
        return StructuredDoc(
            document_type=DocumentType.WORD,
            parse_status=ParseStatus.FAILED,
            headings=[root_heading],
            sections=[],
            tables=[],
            images=[],
            equations=[],
            metadata={
                "document_id": doc_id,
                "document_name": document_name,
                "error": ".doc格式转换失败，请安装LibreOffice或将文件转换为.docx格式后上传",
                "conversion_help": "LibreOffice安装: https://www.libreoffice.org/download/",
                **(metadata or {})
            },
            file_path=file_path,
            full_content="",
        )

    def _create_fallback_result(
        self,
        file_path: str,
        document_name: str,
        doc_id: str,
        metadata: Dict[str, Any],
        error_msg: str,
    ) -> StructuredDoc:
        """创建降级结果"""
        root_heading = HeadingNode(
            level=1, title=document_name, raw_title=document_name, position=0,
        )
        sections = [SectionIndex(
            section_id="section-0",
            heading=root_heading,
            start_offset=0,
            end_offset=0,
        )]
        return StructuredDoc(
            document_type=DocumentType.WORD,
            parse_status=ParseStatus.FALLBACK,
            headings=[root_heading],
            sections=sections,
            tables=[],
            images=[],
            equations=[],
            metadata={
                "document_id": doc_id,
                "document_name": document_name,
                "error": error_msg,
                **(metadata or {})
            },
            file_path=file_path,
            full_content=f"文档解析失败: {error_msg}",
        )

    def _detect_heading_level(self, para) -> int:
        """检测段落标题级别"""
        text = para.text.strip()

        # 检查style
        if para.style and para.style.name:
            style_name = para.style.name.lower()

            if 'heading 1' in style_name or 'title' in style_name:
                return 1
            elif 'heading 2' in style_name:
                return 2
            elif 'heading 3' in style_name:
                return 3
            elif 'heading 4' in style_name:
                return 4
            elif 'heading 5' in style_name:
                return 5
            elif 'heading 6' in style_name:
                return 6

        # 编号模式检测
        pattern_level = self._detect_heading_by_pattern(text)
        if pattern_level > 0:
            return pattern_level

        # 基于字体特征检测
        if para.runs:
            font_sizes = []
            has_bold = False

            for run in para.runs:
                if run.font and run.font.size:
                    try:
                        font_sizes.append(run.font.size.pt)
                    except:
                        pass
                if run.font and run.font.bold:
                    has_bold = True

            if font_sizes:
                avg_size = sum(font_sizes) / len(font_sizes)

                if avg_size >= 18:
                    return 1
                elif avg_size >= 16:
                    return 2
                elif avg_size >= 14:
                    return 3
                elif has_bold and avg_size > 12:
                    return 2

        # Markdown格式
        if text.startswith('#'):
            count = len(text) - len(text.lstrip('#'))
            if count <= 6:
                return count

        return 0

    def _detect_heading_by_pattern(self, text: str) -> int:
        """通过文本模式检测标题级别"""
        import re

        if len(text) > 100:
            return 0

        # 数字编号模式
        pattern1 = r'^(\d+(?:\.\d+)*)[\s、.．:：]+\s*.+'
        match = re.match(pattern1, text)
        if match:
            num_parts = match.group(1).split('.')
            level = len(num_parts)
            return min(level, 6)

        # 中文章节模式
        pattern2 = r'^第[一二三四五六七八九十百]+[章节条款篇部]\s+.+'
        if re.match(pattern2, text):
            return 1

        # 中文数字模式
        pattern3 = r'^[一二三四五六七八九十]+[、.．:：]\s*.+'
        if re.match(pattern3, text):
            return 2

        # 括号编号模式
        pattern4 = r'^[（\(][一二三四五六七八九十]+[）\)]\s*.+'
        if re.match(pattern4, text):
            return 3

        # 纯数字开头
        pattern5 = r'^\d+[\s.．:：]+.+'
        if re.match(pattern5, text):
            return 1

        return 0

    def _extract_table_data(self, table) -> List[List[str]]:
        """提取表格数据"""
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

    def _extract_and_upload_images(
        self,
        doc,
        sections: List[SectionIndex],
        offset: int,
        document_id: int,
        document_name: str,
        image_positions: Dict[int, int] = None,
    ) -> List[ImageIndex]:
        """提取文档图片并上传"""
        images = []
        image_idx = 0

        try:
            for rel in doc.part.rels.values():
                if "image" in rel.reltype:
                    image_data = rel.target_part.blob
                    content_type = self._detect_image_type(image_data)
                    ext = self._get_image_extension(content_type)
                    filename = f"image_{image_idx}{ext}"

                    section_id = self._find_image_section(image_idx, sections, offset)

                    actual_position = 0
                    if image_positions and image_idx in image_positions:
                        actual_position = image_positions[image_idx]
                    else:
                        actual_position = image_idx * 100

                    image_path = None
                    if document_id > 0:
                        access_url = self.storage_client.upload_image(
                            document_id=document_id,
                            image_id=f"image-{image_idx}",
                            filename=filename,
                            content=image_data,
                            content_type=content_type,
                        )
                        if access_url:
                            image_path = access_url
                            logger.info(f"[WordParser] 图片上传成功: image_idx={image_idx}")
                    else:
                        image_path = f"images/{document_name}/{filename}"

                    images.append(ImageIndex(
                        image_id=f"image-{image_idx}",
                        start_offset=actual_position,
                        end_offset=actual_position + 50,
                        section_id=section_id,
                        caption=None,
                        image_path=image_path,
                        page_number=0,
                    ))
                    image_idx += 1

        except Exception as e:
            logger.warning(f"[WordParser] 图片提取上传失败: {e}")

        return images

    def _detect_image_type(self, data: bytes) -> str:
        """检测图片MIME类型"""
        if data[:8] == b'\x89PNG\r\n\x1a\n':
            return "image/png"
        if data[:2] == b'\xff\xd8':
            return "image/jpeg"
        if data[:6] == b'GIF87a' or data[:6] == b'GIF89a':
            return "image/gif"
        if data[:2] == b'BM':
            return "image/bmp"
        if data[:4] == b'RIFF' and data[8:12] == b'WEBP':
            return "image/webp"
        return "image/png"

    def _get_image_extension(self, content_type: str) -> str:
        """根据MIME类型获取文件扩展名"""
        type_map = {
            "image/png": ".png",
            "image/jpeg": ".jpg",
            "image/gif": ".gif",
            "image/bmp": ".bmp",
            "image/webp": ".webp",
        }
        return type_map.get(content_type, ".png")

    def _extract_paragraph_formulas(
        self,
        para,
        offset: int,
    ) -> List[EquationIndex]:
        """提取段落公式"""
        equations = []

        try:
            text = para.text.strip()
            formulas = self.formula_handler.extract_formulas(text)

            for idx, formula in enumerate(formulas):
                equations.append(EquationIndex(
                    equation_id=f"equation-{idx}",
                    equation_type=formula.get('type', 'inline'),
                    start_offset=offset + formula.get('position', 0),
                    end_offset=offset + formula.get('position', 0) + len(formula.get('latex', '')),
                    latex_content=formula.get('latex'),
                ))

        except Exception as e:
            logger.warning(f"[WordParser] 公式提取失败: {e}")

        return equations

    def _find_table_section_id(
        self,
        table_offset: int,
        sections: List[SectionIndex],
    ) -> Optional[str]:
        """查找表格所属章节ID"""
        for section in sections:
            if section.start_offset <= table_offset <= section.end_offset:
                return section.section_id

        closest_section = None
        min_distance = float('inf')

        for section in sections:
            distance = table_offset - section.end_offset
            if distance >= 0 and distance < min_distance:
                min_distance = distance
                closest_section = section

        if closest_section and min_distance < 500:
            return closest_section.section_id

        return None

    def _find_image_section(
        self,
        image_idx: int,
        sections: List[SectionIndex],
        offset: int,
    ) -> Optional[str]:
        """查找图片所属章节"""
        estimated_pos = image_idx * 100

        for section in sections:
            if section.start_offset <= estimated_pos <= section.end_offset:
                return section.section_id

        return None


__all__ = ["WordParser"]