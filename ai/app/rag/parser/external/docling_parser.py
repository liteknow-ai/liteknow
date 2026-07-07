"""Docling 解析器适配器

Docling核心能力：
- IBM出品，企业级稳定性
- 多格式支持：PDF/DOCX/PPTX/XLSX/HTML/Markdown/LaTeX/音频
- RAG框架原生集成：LangChain/LlamaIndex/Haystack
- 图表理解：柱状图/饼图/折线图转表格
- XBRL/USPTO/JATS格式支持

统一输出 StructuredDoc，与下游分块逻辑兼容
"""
import os
import re
import tempfile
import base64
from typing import Dict, Any, Optional, Callable, List, Tuple
from loguru import logger

from ...chunk.models import (
    DocumentType, ParseStatus, StructuredDoc,
    HeadingNode, SectionIndex, TableIndex, ImageIndex, EquationIndex
)
from ...chunk.config.chunk_config import ParserConfig
from ...chunk.utils.storage_client import StorageClient
from ..native.base_parser import BaseParser


class DoclingParser(BaseParser):
    """Docling解析器适配器

    输出统一 StructuredDoc，与下游分块逻辑兼容

    核心修复：
    1. 从标题文本格式推断真实层级（1. → level 1, 1.1 → level 2）
    2. 正确遍历 iterate_items 的 tuple 结构 (elem, page_number)
    3. 提取并保存图片数据
    4. 绑定页码到章节和图片
    """

    # 模型单例缓存（避免每次调用重新加载）
    _converter_cache: Dict[str, Any] = {}
    _converter_lock = None

    @property
    def supported_types(self) -> List[DocumentType]:
        return [
            DocumentType.PDF,
            DocumentType.WORD,
            DocumentType.EXCEL,
            DocumentType.PPT,
            DocumentType.MARKDOWN,
            DocumentType.TEXT,
            DocumentType.IMAGE,
        ]

    def __init__(self, config: Optional[ParserConfig] = None):
        self.config = config or ParserConfig()
        self.pipeline = self.config.docling_pipeline
        self.ocr_enabled = self.config.docling_ocr
        self.table_structure = self.config.docling_table_structure
        self.server_url = self.config.docling_server_url
        self.timeout = self.config.docling_timeout
        self.storage_client = StorageClient()

    def _get_config_hash(self) -> str:
        return f"{self.pipeline}_{self.ocr_enabled}_{self.table_structure}"

    def _get_converter(self):
        """获取 converter（根据配置缓存）"""
        import threading
        from docling.document_converter import DocumentConverter, FormatOption
        from docling.datamodel.base_models import InputFormat
        from docling.datamodel.pipeline_options import PdfPipelineOptions
        from docling.pipeline.standard_pdf_pipeline import StandardPdfPipeline
        from docling.backend.pypdfium2_backend import PyPdfiumDocumentBackend

        config_hash = self._get_config_hash()

        if DoclingParser._converter_lock is None:
            DoclingParser._converter_lock = threading.Lock()

        with DoclingParser._converter_lock:
            if config_hash not in DoclingParser._converter_cache:
                logger.info(f"[DoclingParser] 初始化 DocumentConverter，OCR={self.ocr_enabled}, Table={self.table_structure}")

                pipeline_options = PdfPipelineOptions()
                pipeline_options.do_ocr = self.ocr_enabled
                pipeline_options.do_table_structure = self.table_structure
                # 启用图片提取
                pipeline_options.generate_page_images = True
                pipeline_options.generate_picture_images = True  # 提取图片数据到 PictureItem

                pdf_format_option = FormatOption(
                    pipeline_cls=StandardPdfPipeline,
                    backend=PyPdfiumDocumentBackend,
                    pipeline_options=pipeline_options,
                )

                converter = DocumentConverter(
                    format_options={
                        InputFormat.PDF: pdf_format_option,
                    },
                )

                DoclingParser._converter_cache[config_hash] = converter
                logger.info("[DoclingParser] DocumentConverter 初始化完成")

        return DoclingParser._converter_cache[config_hash]

    def parse(
        self,
        file_path: str,
        metadata: Dict[str, Any] = None,
        progress_callback: Optional[Callable] = None,
    ) -> StructuredDoc:
        """解析文档"""
        if progress_callback:
            progress_callback(10, 100, "Docling解析开始")

        try:
            result = self._call_docling(file_path, metadata, progress_callback)
            structured_doc = self._convert_to_structured_doc(
                result, file_path, metadata, progress_callback
            )

            if progress_callback:
                progress_callback(100, 100, "Docling解析完成")

            return structured_doc

        except Exception as e:
            logger.error(f"[DoclingParser] 解析失败: {e}")
            if progress_callback:
                progress_callback(100, 100, f"Docling解析失败: {str(e)}")

            return self._create_failed_result(file_path, metadata, str(e))

    def _call_docling(self, file_path: str, metadata: Dict[str, Any], progress_callback: Optional[Callable] = None) -> Dict:
        """调用 Docling 处理"""
        if self.server_url:
            return self._call_docling_server(file_path, progress_callback)
        return self._call_docling_local(file_path, metadata, progress_callback)

    @staticmethod
    def _get_page_count(file_path: str) -> int:
        """快速获取 PDF 页数（不加载整文档），0 表示无法获取"""
        for lib_name in ('fitz',):
            try:
                mod = __import__(lib_name, fromlist=['open'])
                doc = mod.open(file_path)
                count = doc.page_count
                doc.close()
                return count
            except ImportError:
                continue
            except Exception:
                pass
        return 0

    @staticmethod
    def _is_pdf(file_path: str) -> bool:
        return os.path.splitext(file_path)[1].lower() in ('.pdf',)

    def _run_convert_thread(self, converter, file_path, timeout: int, page_range: Tuple[int, int] = None):
        """在 daemon 线程中执行 converter.convert()，支持超时和分页

        Args:
            converter: DocumentConverter
            file_path: 文件路径
            timeout: 超时秒数
            page_range: (from_page, to_page) 1-based inclusive（None=全部）

        Returns:
            DocumentConversionResult

        Raises:
            TimeoutError: 超时
        """
        import threading

        convert_result = []
        convert_error = []

        def _run():
            try:
                kwargs = {'page_range': page_range} if page_range is not None else {}
                convert_result.append(converter.convert(file_path, **kwargs))
            except Exception as e:
                convert_error.append(e)

        thread = threading.Thread(target=_run, daemon=True)
        thread.start()
        thread.join(timeout=timeout)

        if convert_error:
            raise convert_error[0]
        if not convert_result:
            raise TimeoutError(f"Docling解析超时 (>{timeout}秒)")
        return convert_result[0]

    def _extract_elements_from_doc(self, doc, metadata: Dict[str, Any]) -> Dict:
        """从 Docling Document 中提取结构化元素

        Returns:
            dict with keys: content, headings_data, tables_data, images_data, equations_data
        """
        content = doc.export_to_markdown()
        headings_data = []
        tables_data = []
        images_data = []
        equations_data = []

        item_count = 0
        image_count = 0
        for item in doc.iterate_items():
            item_count += 1

            if isinstance(item, tuple) and len(item) >= 2:
                elem = item[0]
                page_number = item[1]
                elem_type = type(elem).__name__

                if elem_type == 'SectionHeaderItem':
                    if hasattr(elem, 'text') and hasattr(elem, 'level'):
                        title_text = elem.text.strip()
                        real_level = self._infer_heading_level(title_text, elem.level)
                        headings_data.append({
                            'title': title_text,
                            'level': real_level,
                            'page_number': page_number + 1 if isinstance(page_number, int) else 1,
                        })

                elif elem_type == 'TableItem':
                    if hasattr(elem, 'export_to_html'):
                        tables_data.append({
                            'content': str(elem.export_to_html(doc=doc)),
                            'page_number': page_number + 1 if isinstance(page_number, int) else 1,
                        })

                elif elem_type == 'PictureItem':
                    image_count += 1
                    image_data = self._extract_picture_data(elem, page_number, image_count, metadata)
                    if image_data:
                        images_data.append(image_data)

                elif hasattr(elem, 'latex'):
                    equations_data.append({
                        'latex': str(elem.latex),
                        'page_number': page_number + 1 if isinstance(page_number, int) else 1,
                    })

        logger.debug(f"[DoclingParser] 元素提取: 共{item_count}个元素，"
                     f"标题{len(headings_data)}个，表格{len(tables_data)}个，"
                     f"图片{len(images_data)}个，公式{len(equations_data)}个")

        return {
            'content': content,
            'headings_data': headings_data,
            'tables_data': tables_data,
            'images_data': images_data,
            'equations_data': equations_data,
        }

    def _call_docling_single(self, file_path: str, converter, metadata: Dict[str, Any],
                             progress_callback: Optional[Callable] = None) -> Dict:
        """整文档转换——一次 converter.convert() 处理全部页"""
        if progress_callback:
            progress_callback(45, 100, "Docling解析中")

        # daemon 线程 + 超时控制
        result = self._run_convert_thread(converter, file_path, self.timeout)

        if progress_callback:
            progress_callback(60, 100, "提取文档结构")

        doc = result.document
        extracted = self._extract_elements_from_doc(doc, metadata)
        logger.info(f"[DoclingParser] 文档解析完成: 内容长度 {len(extracted['content'])} 字符")

        if progress_callback:
            progress_callback(80, 100, "结构提取完成")

        return extracted

    def _call_docling_batched(self, file_path: str, converter, total_pages: int,
                              batch_size: int, metadata: Dict[str, Any],
                              progress_callback: Optional[Callable] = None) -> Dict:
        """分页批量转换——每次处理 batch_size 页，控制峰值内存

        converter.convert(page_range=(from, to)) 原生支持按页范围加载（1-based inclusive）。
        每批处理完立即提取数据、释放批次结果，避免全文档驻留。
        """
        num_batches = (total_pages + batch_size - 1) // batch_size
        logger.info(f"[DoclingParser] 分 {num_batches} 批处理，每批 {batch_size} 页，共 {total_pages} 页")

        accumulated = {
            'content': '',
            'headings_data': [],
            'tables_data': [],
            'images_data': [],
            'equations_data': [],
        }

        import threading

        for batch_idx in range(num_batches):
            start_page = batch_idx * batch_size
            end_page = min(start_page + batch_size, total_pages)
            batch_label = f"批次 {batch_idx + 1}/{num_batches} (页 {start_page + 1}-{end_page})"

            if progress_callback:
                pct = 40 + int((batch_idx + 1) / num_batches * 40)
                progress_callback(pct, 100, batch_label)

            logger.info(f"[DoclingParser] {batch_label}")

            # 心跳——_run_convert_thread 阻塞期间定期更新进度
            heartbeat_event = threading.Event()

            def heartbeat_log():
                elapsed = 0
                while not heartbeat_event.wait(timeout=15):
                    elapsed += 15
                    if progress_callback:
                        pct = 40 + int((batch_idx + 1) / num_batches * 40)
                        progress_callback(pct, 100, f"{batch_label} 解析中 ({elapsed}s)")

            heartbeat_thread = threading.Thread(target=heartbeat_log, daemon=True)
            heartbeat_thread.start()

            try:
                batch_result = self._run_convert_thread(
                    converter, file_path, self.timeout,
                    page_range=(start_page + 1, end_page),
                )
            finally:
                heartbeat_event.set()

            doc = batch_result.document
            extracted = self._extract_elements_from_doc(doc, metadata)

            # 累积内容（分批内容之间用换行拼接）
            if accumulated['content']:
                accumulated['content'] += '\n\n'
            accumulated['content'] += extracted['content']

            # 累积结构化元素
            accumulated['headings_data'].extend(extracted['headings_data'])
            accumulated['tables_data'].extend(extracted['tables_data'])
            accumulated['images_data'].extend(extracted['images_data'])
            accumulated['equations_data'].extend(extracted['equations_data'])

            # 释放批次结果，辅助 GC
            del batch_result, doc, extracted

        logger.info(f"[DoclingParser] 分批处理完成: 共 {total_pages} 页, {num_batches} 批, "
                    f"内容 {len(accumulated['content'])} 字符, "
                    f"标题 {len(accumulated['headings_data'])} 个, "
                    f"表格 {len(accumulated['tables_data'])} 个")

        if progress_callback:
            progress_callback(80, 100, "分批处理完成")

        return accumulated

    def _call_docling_server(self, file_path: str, progress_callback: Optional[Callable] = None) -> Dict:
        """调用 Docling 服务"""
        import requests

        if progress_callback:
            progress_callback(30, 100, "上传文件到Docling服务")

        with open(file_path, 'rb') as f:
            files = {'file': f}
            data = {
                'pipeline': self.pipeline,
                'ocr': str(self.ocr_enabled),
                'table_structure': str(self.table_structure),
            }
            response = requests.post(
                f"{self.server_url}/parse",
                files=files,
                data=data,
                timeout=self.timeout,
            )

        if response.status_code != 200:
            raise Exception(f"Docling服务返回错误: {response.status_code}")

        return response.json()

    def _call_docling_local(self, file_path: str, metadata: Dict[str, Any], progress_callback: Optional[Callable] = None) -> Dict:
        """本地调用 Docling（使用单例 converter）"""
        try:
            logger.info(f"[DoclingParser] 开始解析文档: {file_path}")
            if progress_callback:
                progress_callback(20, 100, "初始化Docling解析器")

            self._setup_huggingface_mirror()
            logger.info("[DoclingParser] HuggingFace镜像配置完成")

            if progress_callback:
                progress_callback(30, 100, "加载Docling模型")

            converter = self._get_converter()
            logger.info("[DoclingParser] DocumentConverter加载完成")

            file_size_mb = os.path.getsize(file_path) / (1024 * 1024)
            logger.info(f"[DoclingParser] 文件大小: {file_size_mb:.1f}MB, 超时限制: {self.timeout}s")
            if file_size_mb > 50:
                logger.warning(f"[DoclingParser] 文件较大({file_size_mb:.1f}MB)，"
                              f"如多次超时可配置 settings.yaml 中 parser.docling.timeout 或使用 native 解析器")

            if progress_callback:
                progress_callback(40, 100, "开始解析文档内容")

            # 判断是否分页分批处理（PDF 始终分批，类似页面分页）
            batch_size = 30
            total_pages = self._get_page_count(file_path) if self._is_pdf(file_path) else 0

            if total_pages > 0:
                logger.info(f"[DoclingParser] 分批处理: 共 {total_pages} 页, 每批 {batch_size} 页")
                if progress_callback:
                    progress_callback(42, 100, f"分批处理 {total_pages} 页 (每批{batch_size}页)")
                return self._call_docling_batched(
                    file_path, converter, total_pages, batch_size, metadata, progress_callback,
                )
            else:
                logger.info(f"[DoclingParser] 整文档处理（非PDF或页数未知）")
                if progress_callback:
                    progress_callback(42, 100, "整文档处理")
                return self._call_docling_single(file_path, converter, metadata, progress_callback)

        except ImportError:
            raise Exception("Docling未安装，请安装: pip install docling")
        except Exception as e:
            error_msg = str(e)
            if 'Hub' in error_msg or 'locate the files' in error_msg or 'huggingface' in error_msg.lower():
                raise Exception(
                    f"Docling模型下载失败（HuggingFace Hub连接问题）。\n"
                    f"解决方案:\n"
                    f"1. 设置镜像: export HF_ENDPOINT=https://hf-mirror.com\n"
                    f"2. 或使用服务模式: settings.yaml 中配置 docling.server_url\n"
                    f"错误详情: {e}"
                )
            raise Exception(f"Docling本地解析失败: {e}")

    def _infer_heading_level(self, title_text: str, docling_level: int) -> int:
        """从标题文本推断真实层级

        Docling 特殊格式分析：
        - "1 . 安装前必读" → 一级 (1个数字)
        - "1 . 1 前置条件" → 二级 (2个数字)
        - "1 . 3 . 1 服务器配置要求" → 三级 (3个数字)

        简单规则：计算标题开头 "数字 + 空格 + 点" 序列中的数字数量
        """
        # Docling 格式：找出开头所有 "数字 + 空格 + 点" 模式
        # 使用 findall 匹配开头的数字序列
        prefix_match = re.match(r'^([\d\s\.]+)', title_text)
        if prefix_match:
            prefix = prefix_match.group(1)
            # 计算其中数字的数量
            numbers = re.findall(r'\d+', prefix)
            if numbers:
                return min(len(numbers), 6)

        # 标准数字编号格式：1.1.1
        standard_pattern = r'^(\d+(?:\.\d+)*)[\s、.．:：]+\s*'
        match = re.match(standard_pattern, title_text)
        if match:
            numbering = match.group(1)
            dot_count = numbering.count('.')
            return min(dot_count + 1, 6)

        # 简单数字格式
        simple_pattern = r'^(\d+)[\s、.．:：]+\s*'
        match = re.match(simple_pattern, title_text)
        if match:
            return 1

        # 中文编号格式
        chinese_match = re.match(r'^[一二三四五六七八九十百]+[、章节部]', title_text)
        if chinese_match:
            return 1

        return docling_level

    def _extract_picture_data(self, elem: Any, page_number: int, image_index: int, metadata: Dict[str, Any]) -> Optional[Dict]:
        """从 PictureItem 提取图片并上传到存储服务"""
        try:
            if not (hasattr(elem, 'image') and elem.image is not None):
                return None

            img = elem.image
            if not (hasattr(img, 'pil_image') and img.pil_image is not None):
                return None

            pil_image = img.pil_image
            # 使用 document_id_int（整数），避免 document_id 是 UUID 字符串
            document_id = metadata.get('document_id_int', 0)
            page_num = page_number + 1 if isinstance(page_number, int) else 1
            image_id = f"img-p{page_num}-{image_index}"

            # 转 PNG bytes
            import io
            buf = io.BytesIO()
            pil_image.save(buf, format='PNG')
            image_bytes = buf.getvalue()

            access_url = None
            if document_id:
                try:
                    access_url = self.storage_client.upload_image(
                        document_id=int(document_id),
                        image_id=image_id,
                        filename=f"{image_id}.png",
                        content=image_bytes,
                        content_type="image/png",
                    )
                except Exception as e:
                    logger.warning(f"[DoclingParser] 图片上传失败: {e}")

            if access_url:
                logger.info(f"[DoclingParser] 图片已上传: page={page_num}, url={access_url}")
            else:
                logger.warning(f"[DoclingParser] 图片未上传到存储服务，跳过: page={page_num}")

            return {
                'url': access_url,
                'page_number': page_num,
                'caption': getattr(elem, 'captions', None),
            }

        except Exception as e:
            logger.warning(f"[DoclingParser] 图片提取/上传失败: {e}")
            return None

    def _setup_huggingface_mirror(self):
        """设置 HuggingFace 镜像"""
        if 'HF_ENDPOINT' in os.environ:
            logger.debug(f"[DoclingParser] HF_ENDPOINT已设置: {os.environ['HF_ENDPOINT']}")
            return

        mirror_url = 'https://hf-mirror.com'
        try:
            import requests
            resp = requests.get('https://huggingface.co', timeout=5)
            if resp.status_code != 200:
                os.environ['HF_ENDPOINT'] = mirror_url
                logger.info(f"[DoclingParser] 设置HuggingFace镜像: {mirror_url}")
        except:
            os.environ['HF_ENDPOINT'] = mirror_url
            logger.info(f"[DoclingParser] 检测到网络问题，设置HuggingFace镜像: {mirror_url}")

    def _convert_to_structured_doc(
        self,
        docling_result: Dict,
        file_path: str,
        metadata: Dict[str, Any],
        progress_callback: Optional[Callable] = None,
    ) -> StructuredDoc:
        """将 Docling 输出转换为 StructuredDoc"""
        logger.info("[DoclingParser] 开始转换为StructuredDoc...")
        if progress_callback:
            progress_callback(85, 100, "转换为StructuredDoc")

        content = docling_result.get('content', '')
        headings_data = docling_result.get('headings_data', [])
        tables_data = docling_result.get('tables_data', [])
        images_data = docling_result.get('images_data', [])
        equations_data = docling_result.get('equations_data', [])

        logger.info(f"[DoclingParser] 内容长度: {len(content)}字符")

        # 将图片占位符替换为实际可访问的图片 URL
        if images_data:
            content = self._replace_image_placeholders(content, images_data)

        # 使用文档名作为根标题
        document_name = metadata.get('document_name', os.path.splitext(os.path.basename(file_path))[0])
        logger.info(f"[DoclingParser] 文档标题: {document_name}")

        # 构建标题层级（使用原始数据而不是从 Markdown 提取）
        logger.info("[DoclingParser] 构建标题层级...")
        headings = self._build_heading_nodes(headings_data, document_name, content)
        logger.info(f"[DoclingParser] 构建了 {len(headings)} 个标题")

        # 构建章节索引（绑定页码）
        logger.info("[DoclingParser] 构建章节索引...")
        sections = self._build_sections_with_pages(headings, content, headings_data)
        logger.info(f"[DoclingParser] 构建了 {len(sections)} 个章节")

        # 转换结构化元素
        logger.info("[DoclingParser] 转换结构化元素...")
        tables = self._convert_tables(tables_data)
        images = self._convert_images(images_data)
        equations = self._convert_equations(equations_data)
        logger.info(f"[DoclingParser] 结构化元素: tables={len(tables)}, images={len(images)}, equations={len(equations)}")

        doc_type = self._detect_doc_type(file_path)
        logger.info(f"[DoclingParser] 文档类型: {doc_type.value}")

        if progress_callback:
            progress_callback(95, 100, "StructuredDoc构建完成")

        logger.info("[DoclingParser] StructuredDoc转换完成")

        return StructuredDoc(
            document_type=doc_type,
            parse_status=ParseStatus.SUCCESS,
            headings=headings,
            sections=sections,
            tables=tables,
            images=images,
            equations=equations,
            metadata={
                'parser': 'docling',
                'pipeline': self.pipeline,
                'document_title': document_name,
                **(metadata or {}),
            },
            file_path=file_path,
            full_content=content,
        )

    def _build_heading_nodes(self, headings_data: List[Dict], document_name: str, content: str) -> List[HeadingNode]:
        """构建标题层级节点"""
        headings = []

        # 根标题（文档名）
        root_heading = HeadingNode(
            level=0,
            title=document_name,
            raw_title=document_name,
            position=0,
        )
        headings.append(root_heading)

        # 从 Markdown 内容中查找标题位置
        position_map = {}
        for h_data in headings_data:
            title = h_data['title']
            # 在 Markdown 中查找标题位置
            # Docling 导出的标题格式可能是 "## 1. xxx"
            patterns = [
                f"^#+\\s+{re.escape(title)}",  # ## 1. xxx
                f"^#+\\s+{re.escape(title.replace(' ', ' . '))}",  # ## 1 . xxx (Docling 格式)
            ]
            for pattern in patterns:
                match = re.search(pattern, content, re.MULTILINE)
                if match:
                    position_map[title] = match.start()
                    break

        # 构建标题节点
        level_stack = {0: root_heading}
        for h_data in headings_data:
            title = h_data['title']
            level = h_data['level']
            position = position_map.get(title, 0)

            heading = HeadingNode(
                level=level,
                title=title,
                raw_title=title,
                position=position,
            )
            headings.append(heading)

            # 构建层级关系
            parent_level = level - 1
            while parent_level >= 0 and parent_level not in level_stack:
                parent_level -= 1
            if parent_level in level_stack:
                level_stack[parent_level].children.append(heading)

            level_stack[level] = heading
            for l in list(level_stack.keys()):
                if l > level:
                    del level_stack[l]

        return headings

    def _build_sections_with_pages(self, headings: List[HeadingNode], content: str, headings_data: List[Dict]) -> List[SectionIndex]:
        """构建章节索引（绑定页码）"""
        sections = []
        content_length = len(content)

        # 创建标题到页码的映射
        page_map = {}
        for h_data in headings_data:
            page_map[h_data['title']] = h_data['page_number']

        for i, heading in enumerate(headings[1:], 1):
            start_pos = heading.position
            end_pos = content_length

            if i < len(headings) - 1:
                next_pos = headings[i + 1].position
                if next_pos > start_pos:
                    end_pos = next_pos

            if start_pos < end_pos and start_pos < content_length:
                # 获取页码
                page_number = page_map.get(heading.title, None)

                sections.append(SectionIndex(
                    section_id=f"section-{i}",
                    heading=heading,
                    start_offset=start_pos,
                    end_offset=end_pos,
                    page_number=page_number,
                ))

        return sections

    def _convert_tables(self, tables_data: List[Dict]) -> List[TableIndex]:
        """转换表格"""
        return [
            TableIndex(
                table_id=f"table-{i}",
                table_type="embedded",
                header="",
                start_offset=0,
                end_offset=0,
                page_numbers=[t.get('page_number', 0)],
                section_id=None,
                row_count=0,
                table_index=i,
                rows_data=None,
            )
            for i, t in enumerate(tables_data)
        ]

    def _convert_images(self, images_data: List[Dict]) -> List[ImageIndex]:
        """转换图片"""
        return [
            ImageIndex(
                image_id=f"image-{i}",
                start_offset=0,
                end_offset=0,
                section_id=None,
                caption=img.get('caption'),
                image_path=img.get('url'),  # 存储服务URL或None
                page_number=img.get('page_number', 0),
            )
            for i, img in enumerate(images_data)
        ]

    @staticmethod
    def _replace_image_placeholders(content: str, images_data: List[Dict]) -> str:
        """将 markdown 中的 <!-- image --> 占位符替换为实际图片 URL

        Docling 的 export_to_markdown() 对无法嵌入的图片输出 <!-- image -->，
        这里在拿到上传后的 URL 后逐一替换。
        """
        import re
        result = content
        for img in images_data:
            url = img.get('url')
            if not url:
                continue
            result = re.sub(r'<!--\s*image\s*-->', f'![Image]({url})', result, count=1)
        return result

    def _convert_equations(self, equations_data: List[Dict]) -> List[EquationIndex]:
        """转换公式"""
        return [
            EquationIndex(
                equation_id=f"equation-{i}",
                equation_type="block",
                start_offset=0,
                end_offset=0,
                latex_content=eq.get('latex'),
            )
            for i, eq in enumerate(equations_data)
        ]

    def _detect_doc_type(self, file_path: str) -> DocumentType:
        """检测文件类型"""
        ext = os.path.splitext(file_path)[1].lower()
        type_map = {
            '.pdf': DocumentType.PDF,
            '.docx': DocumentType.WORD,
            '.doc': DocumentType.WORD,
            '.xlsx': DocumentType.EXCEL,
            '.xls': DocumentType.EXCEL,
            '.pptx': DocumentType.PPT,
            '.ppt': DocumentType.PPT,
            '.md': DocumentType.MARKDOWN,
            '.markdown': DocumentType.MARKDOWN,
            '.txt': DocumentType.TEXT,
            '.png': DocumentType.IMAGE,
            '.jpg': DocumentType.IMAGE,
            '.jpeg': DocumentType.IMAGE,
        }
        return type_map.get(ext, DocumentType.PDF)

    def _create_failed_result(self, file_path: str, metadata: Dict[str, Any], error: str) -> StructuredDoc:
        """创建失败结果"""
        document_name = metadata.get('document_name', os.path.splitext(os.path.basename(file_path))[0])
        return StructuredDoc(
            document_type=self._detect_doc_type(file_path),
            parse_status=ParseStatus.FAILED,
            headings=[HeadingNode(level=0, title=document_name, raw_title=document_name, position=0)],
            sections=[],
            tables=[],
            images=[],
            equations=[],
            metadata={'parser': 'docling', 'error': error, **(metadata or {})},
            file_path=file_path,
            full_content=f"Docling解析失败: {error}",
        )


__all__ = ["DoclingParser"]