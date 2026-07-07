"""MinerU 解析器适配器

MinerU核心能力：
- VLM + OCR双引擎，109语言OCR
- 公式 → LaTeX 输出
- 表格 → HTML 输出
- 跨页表格合并
- 多栏布局处理

统一输出 StructuredDoc，与下游分块逻辑兼容
"""
import os
import re
import json
import tempfile
from typing import Dict, Any, Optional, Callable, List
from loguru import logger

from ...chunk.models import (
    DocumentType, ParseStatus, StructuredDoc,
    HeadingNode, SectionIndex, TableIndex, ImageIndex, EquationIndex
)
from ...chunk.config.chunk_config import ParserConfig
from ..native.base_parser import BaseParser


class MinerUParser(BaseParser):
    """MinerU解析器适配器

    使用 MinerU (magic-pdf) 的 RAG Integration API
    输出统一 StructuredDoc，与下游分块逻辑兼容
    """

    @property
    def supported_types(self) -> List[DocumentType]:
        return [DocumentType.PDF, DocumentType.WORD, DocumentType.PPT, DocumentType.IMAGE]

    def __init__(self, config: Optional[ParserConfig] = None):
        if config is None:
            config = ParserConfig.from_settings()
        self.config = config
        self.backend = self.config.mineru_backend
        self.language = self.config.mineru_language
        self.server_url = self.config.mineru_server_url
        self.timeout = self.config.mineru_timeout

    def parse(
        self,
        file_path: str,
        metadata: Dict[str, Any] = None,
        progress_callback: Optional[Callable] = None,
    ) -> StructuredDoc:
        """解析文档

        Args:
            file_path: 文件路径
            metadata: 基础元数据
            progress_callback: 进度回调

        Returns:
            StructuredDoc
        """
        if progress_callback:
            progress_callback(10, 100, "MinerU解析开始")

        try:
            # 调用 MinerU 服务或本地处理
            result = self._call_mineru(file_path, progress_callback)

            # 转换为 StructuredDoc
            structured_doc = self._convert_to_structured_doc(
                result, file_path, metadata, progress_callback
            )

            if progress_callback:
                progress_callback(100, 100, "MinerU解析完成")

            return structured_doc

        except Exception as e:
            logger.error(f"[MinerUParser] 解析失败: {e}")
            if progress_callback:
                progress_callback(100, 100, f"MinerU解析失败: {str(e)}")

            # 返回失败结果
            return self._create_failed_result(file_path, metadata, str(e))

    def _call_mineru(self, file_path: str, progress_callback: Optional[Callable] = None) -> Dict:
        """调用 MinerU 处理

        Args:
            file_path: 文件路径

        Returns:
            MinerU 原始输出
        """
        if progress_callback:
            progress_callback(20, 100, "调用MinerU服务")

        # 优先使用服务模式
        if self.server_url:
            return self._call_mineru_server(file_path, progress_callback)

        # 本地处理模式
        return self._call_mineru_local(file_path, progress_callback)

    def _call_mineru_server(self, file_path: str, progress_callback: Optional[Callable] = None) -> Dict:
        """调用 MinerU 服务"""
        import requests

        if progress_callback:
            progress_callback(30, 100, "上传文件到MinerU服务")

        # 上传文件
        with open(file_path, 'rb') as f:
            files = {'file': f}
            data = {
                'backend': self.backend,
                'language': self.language,
                'output_format': self.config.mineru_output_format,
            }
            response = requests.post(
                f"{self.server_url.rstrip('/')}/parse",
                files=files,
                data=data,
                timeout=self.timeout,
            )

        if response.status_code != 200:
            raise Exception(f"MinerU服务返回错误: {response.status_code}")

        return response.json()

    def _call_mineru_local(self, file_path: str, progress_callback: Optional[Callable] = None) -> Dict:
        """本地调用 MinerU (使用 RAG Integration API)"""
        try:
            from magic_pdf.integrations.rag.api import inference, RagDocumentReader

            logger.info(f"[MinerUParser] 开始解析文档: {file_path}")
            if progress_callback:
                progress_callback(20, 100, "初始化MinerU解析器")

            # 创建临时输出目录
            output_dir = tempfile.mkdtemp(prefix="mineru_output_")
            logger.info(f"[MinerUParser] 临时输出目录: {output_dir}")

            if progress_callback:
                progress_callback(30, 100, "开始MinerU本地解析")

            # 解析方法: auto / ocr / text
            method = "auto" if self.backend == "pipeline" else self.backend

            # 执行解析（最耗时的步骤）
            logger.info(f"[MinerUParser] 执行 inference: method={method}, 正在解析请耐心等待...")
            rag_result = inference(file_path, output_dir, method)
            logger.info("[MinerUParser] inference 解析完成")

            if progress_callback:
                progress_callback(50, 100, "读取解析结果")

            # 使用 RagDocumentReader 读取结果
            logger.info("[MinerUParser] 创建 RagDocumentReader...")
            reader = RagDocumentReader(rag_result)

            # 提取内容
            content = ""
            tables = []
            images = []
            equations = []

            total_pages = len(reader)
            logger.info(f"[MinerUParser] 文档共 {total_pages} 页")

            # 遍历文档页面
            for page_idx, page_reader in enumerate(reader):
                page_num = page_idx + 1
                logger.info(f"[MinerUParser] 处理页面 {page_num}/{total_pages}")

                if progress_callback:
                    progress_callback(50 + int(page_idx * 30 / total_pages), 100, f"处理页面 {page_num}/{total_pages}")

                # 获取页面元素
                element_count = 0
                for element in page_reader:
                    element_count += 1
                    elem_type = getattr(element, 'type', None)

                    if elem_type == 'text':
                        content += getattr(element, 'content', '') + "\n"
                    elif elem_type == 'table':
                        table_html = getattr(element, 'content', '')
                        tables.append({
                            'content': table_html,
                            'bbox': getattr(element, 'bbox', None),
                            'page': page_idx,
                        })
                        content += "\n[TABLE]\n\n"
                        logger.debug(f"[MinerUParser] 页面{page_num}发现表格 #{len(tables)}")
                    elif elem_type == 'image':
                        image_path = getattr(element, 'path', None)
                        images.append({
                            'path': image_path,
                            'bbox': getattr(element, 'bbox', None),
                            'page': page_idx,
                        })
                        content += "\n[IMAGE]\n\n"
                        logger.debug(f"[MinerUParser] 页面{page_num}发现图片 #{len(images)}")
                    elif elem_type == 'equation':
                        latex = getattr(element, 'content', '')
                        equations.append({
                            'latex': latex,
                            'bbox': getattr(element, 'bbox', None),
                            'page': page_idx,
                        })
                        content += f"\n$$${latex}$$$\n"
                        logger.debug(f"[MinerUParser] 页面{page_num}发现公式 #{len(equations)}")

                if element_count > 0:
                    logger.debug(f"[MinerUParser] 页面{page_num}包含{element_count}个元素")

            logger.info(f"[MinerUParser] 文档处理完成: tables={len(tables)}, images={len(images)}, equations={len(equations)}")

            if progress_callback:
                progress_callback(80, 100, "结构提取完成")

            return {
                'content': content,
                'tables': tables,
                'images': images,
                'equations': equations,
                'output_dir': output_dir,
            }

        except ImportError as e:
            raise Exception(f"MinerU模块导入失败: {e}，请检查安装: pip install magic-pdf[full]")
        except Exception as e:
            raise Exception(f"MinerU本地解析失败: {e}")

    def _convert_to_structured_doc(
        self,
        mineru_result: Dict,
        file_path: str,
        metadata: Dict[str, Any],
        progress_callback: Optional[Callable] = None,
    ) -> StructuredDoc:
        """将 MinerU 输出转换为 StructuredDoc"""
        logger.info("[MinerUParser] 开始转换为StructuredDoc...")
        if progress_callback:
            progress_callback(85, 100, "转换为StructuredDoc")

        content = mineru_result.get('content', '')
        logger.info(f"[MinerUParser] 内容长度: {len(content)}字符")

        # 提取标题层级
        logger.info("[MinerUParser] 提取标题层级...")
        headings = self._extract_headings_from_markdown(content)
        logger.info(f"[MinerUParser] 检测到 {len(headings)} 个标题")

        # 构建章节索引
        logger.info("[MinerUParser] 构建章节索引...")
        sections = self._build_sections(headings, content)
        logger.info(f"[MinerUParser] 构建了 {len(sections)} 个章节")

        # 转换表格
        logger.info("[MinerUParser] 转换结构化元素...")
        tables = self._convert_tables(mineru_result.get('tables', []))

        # 转换图片
        images = self._convert_images(mineru_result.get('images', []))

        # 转换公式
        equations = self._convert_equations(mineru_result.get('equations', []))
        logger.info(f"[MinerUParser] 结构化元素: tables={len(tables)}, images={len(images)}, equations={len(equations)}")

        # 检测文档类型
        doc_type = self._detect_doc_type(file_path)
        logger.info(f"[MinerUParser] 文档类型: {doc_type.value}")

        if progress_callback:
            progress_callback(95, 100, "StructuredDoc构建完成")

        logger.info("[MinerUParser] StructuredDoc转换完成")

        return StructuredDoc(
            document_type=doc_type,
            parse_status=ParseStatus.SUCCESS,
            headings=headings,
            sections=sections,
            tables=tables,
            images=images,
            equations=equations,
            metadata={
                'parser': 'mineru',
                'backend': self.backend,
                'language': self.language,
                **(metadata or {}),
            },
            file_path=file_path,
            full_content=content,
        )

    def _extract_headings_from_markdown(self, content: str) -> List[HeadingNode]:
        """从 Markdown 内容提取标题层级

        关键修复：position使用字符偏移量而不是行号
        """
        headings = []

        # 根标题
        root_heading = HeadingNode(
            level=0,
            title="Document",
            raw_title="Document",
            position=0,
        )
        headings.append(root_heading)

        # 提取 Markdown 标题 - 使用正则匹配找到字符位置
        pattern = r'^#+\s+(.+)$'

        for match in re.finditer(pattern, content, re.MULTILINE):
            level = len(match.group(0)) - len(match.group(0).lstrip('#'))
            title = match.group(1).strip()
            position = match.start()  # 使用字符偏移量

            heading = HeadingNode(
                level=level,
                title=title,
                raw_title=title,
                position=position,
            )
            headings.append(heading)

        # 构建层级关系
        self._build_heading_hierarchy(headings)

        return headings

    def _build_heading_hierarchy(self, headings: List[HeadingNode]):
        """构建标题层级关系"""
        level_stack = {0: headings[0]}

        for heading in headings[1:]:
            # 找到父级
            parent_level = heading.level - 1
            while parent_level >= 0 and parent_level not in level_stack:
                parent_level -= 1

            if parent_level in level_stack:
                level_stack[parent_level].children.append(heading)

            # 更新栈
            level_stack[heading.level] = heading
            for l in list(level_stack.keys()):
                if l > heading.level:
                    del level_stack[l]

    def _build_sections(self, headings: List[HeadingNode], content: str) -> List[SectionIndex]:
        """构建章节索引

        关键修复：使用字符偏移量划分章节范围
        """
        sections = []
        content_length = len(content)

        for i, heading in enumerate(headings[1:], 1):
            start_pos = heading.position  # 字符偏移量
            end_pos = content_length

            # 查找下一标题位置（使用字符偏移量）
            if i < len(headings) - 1:
                next_heading_pos = headings[i + 1].position
                if next_heading_pos > start_pos:
                    end_pos = next_heading_pos

            # 验证offset有效性
            if start_pos < end_pos and start_pos < content_length:
                section = SectionIndex(
                    section_id=f"section-{i}",
                    heading=heading,
                    start_offset=start_pos,
                    end_offset=end_pos,
                )
                sections.append(section)

        return sections

    def _convert_tables(self, tables_data: List) -> List[TableIndex]:
        """转换表格数据"""
        tables = []
        for i, table in enumerate(tables_data):
            tables.append(TableIndex(
                table_id=f"table-{i}",
                table_type="embedded",
                header="",  # 可从HTML解析
                start_offset=0,
                end_offset=0,
                page_numbers=[table.get('page', 0) + 1],
                section_id=None,
                row_count=0,
                table_index=i,
                rows_data=None,
            ))
        return tables

    def _convert_images(self, images_data: List) -> List[ImageIndex]:
        """转换图片数据"""
        images = []
        for i, image in enumerate(images_data):
            images.append(ImageIndex(
                image_id=f"image-{i}",
                start_offset=0,
                end_offset=0,
                section_id=None,
                caption=None,
                image_path=image.get('path'),
                page_number=image.get('page', 0) + 1,
            ))
        return images

    def _convert_equations(self, equations_data: List) -> List[EquationIndex]:
        """转换公式数据"""
        equations = []
        for i, eq in enumerate(equations_data):
            equations.append(EquationIndex(
                equation_id=f"equation-{i}",
                equation_type="block",
                start_offset=0,
                end_offset=0,
                latex_content=eq.get('latex'),
            ))
        return equations

    def _detect_doc_type(self, file_path: str) -> DocumentType:
        """检测文件格式类型"""
        ext = os.path.splitext(file_path)[1].lower()
        type_map = {
            '.pdf': DocumentType.PDF,
            '.docx': DocumentType.WORD,
            '.doc': DocumentType.WORD,
            '.pptx': DocumentType.PPT,
            '.ppt': DocumentType.PPT,
            '.png': DocumentType.IMAGE,
            '.jpg': DocumentType.IMAGE,
            '.jpeg': DocumentType.IMAGE,
        }
        return type_map.get(ext, DocumentType.PDF)

    def _create_failed_result(self, file_path: str, metadata: Dict[str, Any], error: str) -> StructuredDoc:
        """创建失败结果"""
        root_heading = HeadingNode(
            level=1,
            title="解析失败",
            raw_title="解析失败",
            position=0,
        )
        return StructuredDoc(
            document_type=self._detect_doc_type(file_path),
            parse_status=ParseStatus.FAILED,
            headings=[root_heading],
            sections=[],
            tables=[],
            images=[],
            equations=[],
            metadata={
                'parser': 'mineru',
                'error': error,
                **(metadata or {}),
            },
            file_path=file_path,
            full_content=f"MinerU解析失败: {error}",
        )


__all__ = ["MinerUParser"]