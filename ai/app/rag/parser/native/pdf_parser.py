"""PDF解析器

核心能力：
- 按Y坐标位置排序提取所有元素（文本、表格、图片）
- 保持文档原始阅读顺序
- 提取标题层级，构建章节结构
- 输出标准化Markdown内容

大文档处理：
- normal: 内存直接处理（文档较小）
- streaming: 流式处理+临时文件（文档较大，防止内存溢出）
"""

import os
import re
import gc
import json
import tempfile
import base64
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


class PDFParser(BaseParser):
    """PDF解析器 - 支持大文档流式处理"""

    @property
    def supported_types(self) -> List[DocumentType]:
        return [DocumentType.PDF]

    def __init__(self, config: Optional[ChunkConfig] = None):
        self.formula_handler = FormulaImageHandler()
        self.storage_client = StorageClient()
        self.config = config or ChunkConfig()

    def parse(
        self,
        file_path: str,
        metadata: Dict[str, Any] = None,
        progress_callback: Optional[Callable[[int, int, str], None]] = None,
    ) -> StructuredDoc:
        """解析PDF文档

        根据文档大小自动选择处理策略：
        - normal: 内存直接处理（<200页）
        - streaming: 流式处理+临时文件（>200页）

        Args:
            file_path: PDF文件路径
            metadata: 基础元数据
            progress_callback: 进度回调函数(current, total, message)
        """
        # 优先使用metadata中的document_name（原始文件名），避免使用临时文件UUID名
        document_name = metadata.get("document_name", os.path.basename(file_path)) if metadata else os.path.basename(file_path)
        doc_id = metadata.get("document_id", document_name) if metadata else document_name

        try:
            import fitz
            doc = fitz.open(file_path)
            total_pages = len(doc)

            # 判断处理策略
            use_streaming = self.config.needs_streaming(total_pages=total_pages)
            strategy = "streaming" if use_streaming else "normal"
            logger.info(f"[PDFParser] 文档策略: {strategy}, 总页数: {total_pages}")

            if use_streaming:
                result = self._parse_streaming(
                    doc, file_path, metadata, total_pages, progress_callback
                )
            else:
                result = self._parse_normal(
                    doc, file_path, metadata, total_pages, progress_callback
                )

            doc.close()
            return result

        except Exception as e:
            logger.error(f"[PDFParser] 解析失败: {e}")
            return self._create_fallback_result(file_path, metadata, str(e))

    def _parse_normal(
        self,
        doc,
        file_path: str,
        metadata: Dict[str, Any],
        total_pages: int,
        progress_callback: Optional[Callable] = None,
    ) -> StructuredDoc:
        """普通处理 - 内存直接处理"""
        if progress_callback:
            progress_callback(0, total_pages, "开始解析PDF")

        all_page_elements = self._extract_all_pages(
            doc, 0, total_pages, metadata, progress_callback
        )

        if progress_callback:
            progress_callback(total_pages, total_pages, "解析完成，开始构建结构")

        return self._build_structured_doc(
            all_page_elements, file_path, metadata, total_pages
        )

    def parse_range(
        self,
        file_path: str,
        metadata: Dict[str, Any] = None,
        page_start: int = 0,
        page_end: int = -1,
        progress_callback: Optional[Callable[[int, int, str], None]] = None,
    ) -> StructuredDoc:
        """按页范围解析PDF文档（流式支持）

        核心改进：不经过 _merge_temp_files 全量合并，直接在指定页码范围
        内提取元素并构建 StructuredDoc，避免全量数据驻留内存。

        Args:
            file_path: PDF文件路径
            metadata: 基础元数据
            page_start: 起始页码（0-based）
            page_end: 结束页码（-1表示到文档末尾）
            progress_callback: 进度回调

        Returns:
            该页码范围对应的 StructuredDoc
        """
        document_name = metadata.get("document_name", os.path.basename(file_path)) if metadata else os.path.basename(file_path)
        doc_id = metadata.get("document_id", document_name) if metadata else document_name

        try:
            import fitz
            doc = fitz.open(file_path)
            total_pages = len(doc)
            actual_end = min(page_end, total_pages) if page_end > 0 else total_pages
            actual_start = max(0, min(page_start, total_pages - 1))

            if progress_callback:
                progress_callback(0, actual_end - actual_start, f"解析第{actual_start + 1}-{actual_end}页")

            # 只提取指定页码范围
            page_elements = self._extract_all_pages(doc, actual_start, actual_end, metadata, progress_callback)
            page_elements.sort(key=lambda x: (x["page"], x["y0"]))

            if progress_callback:
                progress_callback(actual_end - actual_start, actual_end - actual_start, "构建结构")

            # 构建该范围的StructuredDoc（复用_build_structured_doc）
            result = self._build_structured_doc(
                page_elements, file_path, metadata, actual_end - actual_start
            )

            doc.close()
            return result

        except Exception as e:
            logger.error(f"[PDFParser] parse_range({page_start}-{page_end}) 失败: {e}")
            return self._create_fallback_result(file_path, metadata, str(e))

    def _parse_streaming(
        self,
        doc,
        file_path: str,
        metadata: Dict[str, Any],
        total_pages: int,
        progress_callback: Optional[Callable] = None,
    ) -> StructuredDoc:
        """流式处理 - 分批处理+临时文件，防止内存溢出"""
        batch_size = self.config.large_document.batch_size
        temp_dir = self.config.large_document.temp_dir
        os.makedirs(temp_dir, exist_ok=True)

        temp_files = []
        gc_counter = 0

        for batch_start in range(0, total_pages, batch_size):
            batch_end = min(batch_start + batch_size, total_pages)
            batch_num = batch_start // batch_size + 1
            total_batches = (total_pages - 1) // batch_size + 1

            if progress_callback:
                progress_callback(
                    batch_start, total_pages,
                    f"处理批次 {batch_num}/{total_batches}"
                )

            # 提取批次元素
            batch_elements = self._extract_all_pages(doc, batch_start, batch_end, metadata)

            # 批次内按位置排序
            batch_elements.sort(key=lambda x: (x["page"], x["y0"]))

            # 写入临时文件
            temp_file = os.path.join(temp_dir, f"batch_{batch_start}.json")
            with open(temp_file, 'w', encoding='utf-8') as f:
                json.dump(batch_elements, f, ensure_ascii=False)
            temp_files.append(temp_file)

            logger.info(f"[PDFParser] 批次 {batch_num} 完成, 元素数={len(batch_elements)}")

            # 内存释放
            del batch_elements
            gc_counter += 1

            # 每N个批次触发GC
            if self.config.memory_control.enable_monitoring and gc_counter >= self.config.memory_control.gc_interval_batches:
                gc.collect()
                gc_counter = 0

        if progress_callback:
            progress_callback(total_pages, total_pages, "批次处理完成，开始合并")

        # 从临时文件合并结果
        all_page_elements = self._merge_temp_files(temp_files)

        # 清理临时文件
        for temp_file in temp_files:
            try:
                os.remove(temp_file)
            except Exception:
                pass

        return self._build_structured_doc(
            all_page_elements, file_path, metadata, total_pages
        )

    def _extract_all_pages(
        self,
        doc,
        start_page: int,
        end_page: int,
        metadata: Dict[str, Any],
        progress_callback: Optional[Callable] = None,
    ) -> List[Dict]:
        """提取指定页码范围的元素"""
        all_page_elements = []
        page_table_regions = {}
        document_id_int = metadata.get("document_id_int", 0) if metadata else 0

        import fitz

        for page_num in range(start_page, end_page):
            page = doc[page_num]
            page_rect = page.rect
            page_height = page_rect.height
            page_width = page_rect.width

            # 1. 检测表格
            try:
                table_finder = page.find_tables()
                if table_finder and table_finder.tables:
                    regions = []
                    for table in table_finder.tables:
                        bbox = table.bbox
                        y0 = bbox[1]
                        regions.append(bbox)

                        extracted = table.extract()
                        if extracted and len(extracted) > 1:
                            if self._is_code_block_with_line_numbers(extracted):
                                code_content = self._extract_code_from_table(extracted)
                                if code_content:
                                    all_page_elements.append({
                                        "page": page_num,
                                        "y0": y0,
                                        "type": "code",
                                        "content": code_content,
                                        "bbox": bbox,
                                    })
                            else:
                                all_page_elements.append({
                                    "page": page_num,
                                    "y0": y0,
                                    "type": "table",
                                    "content": extracted,
                                    "bbox": bbox,
                                })
                    page_table_regions[page_num] = regions
            except Exception as e:
                logger.warning(f"[PDFParser] 表格检测失败 page={page_num+1}: {e}")

            # 2. 检测图片（延迟上传）
            try:
                image_list = page.get_images(full=True)
                if image_list:
                    for idx, img_info in enumerate(image_list):
                        xref = img_info[0]
                        try:
                            base_image = doc.extract_image(xref)
                            image_data = base_image["image"]
                            ext = base_image.get("ext", "png")
                            image_id = f"image-p{page_num}-{idx}"

                            img_rects = page.get_image_rects(xref)
                            y0 = img_rects[0].y0 if img_rects else page_height * 0.5

                            # 图片占位符，延迟上传
                            # 将bytes转为base64字符串，支持JSON序列化
                            image_data_base64 = base64.b64encode(image_data).decode('utf-8')
                            all_page_elements.append({
                                "page": page_num,
                                "y0": y0,
                                "type": "image_placeholder",
                                "content": f"images/p{page_num}_{idx}.{ext}",
                                "image_id": image_id,
                                "image_data_base64": image_data_base64,
                                "ext": ext,
                                "document_id_int": document_id_int,
                            })
                        except Exception as img_e:
                            logger.warning(f"[PDFParser] 图片提取失败 page={page_num+1}: {img_e}")
            except Exception as e:
                logger.warning(f"[PDFParser] 图片检测失败 page={page_num+1}: {e}")

            # 3. 提取文本块（排除表格区域）
            table_regions = page_table_regions.get(page_num, [])
            blocks = page.get_text("dict", flags=fitz.TEXT_PRESERVE_WHITESPACE)["blocks"]

            for block in blocks:
                if "lines" in block:
                    block_bbox = block.get("bbox", (0, 0, 0, 0))
                    block_y0 = block_bbox[1]
                    block_y1 = block_bbox[3]
                    block_x0 = block_bbox[0]
                    block_x1 = block_bbox[2]

                    # 检查是否在表格区域内
                    in_table_region = False
                    for table_bbox in table_regions:
                        t_x0, t_y0, t_x1, t_y1 = table_bbox
                        if (block_x0 >= t_x0 - 5 and block_x1 <= t_x1 + 5 and
                            block_y0 >= t_y0 - 5 and block_y1 <= t_y1 + 5):
                            in_table_region = True
                            break

                    if in_table_region:
                        continue

                    # 提取block文本
                    block_text = ""
                    for line in block["lines"]:
                        for span in line["spans"]:
                            block_text += span.get("text", "")
                    block_text = block_text.strip()

                    if not block_text:
                        continue

                    # 过滤页眉页脚
                    header_threshold = page_height * 0.08
                    footer_threshold = page_height * 0.92
                    is_in_header_footer = block_y0 < header_threshold or block_y1 > footer_threshold

                    if is_in_header_footer:
                        if re.match(r'^[\d\s\-]+$', block_text) and len(block_text) <= 10:
                            continue
                        if re.match(r'^[\-\s]*第?\s*[\d]+\s*页?[\-\s]*$', block_text, re.IGNORECASE):
                            continue
                        block_center_x = (block_x0 + block_x1) / 2
                        page_center_x = page_width / 2
                        is_centered = abs(block_center_x - page_center_x) < page_width * 0.2
                        if is_centered and len(block_text) <= 5 and re.match(r'^[\d\-]+$', block_text):
                            continue

                    cleaned_text = self._clean_page_number_text(block_text)
                    if not cleaned_text:
                        continue

                    # 检测是否为plaintext/代码内容
                    is_plaintext = self._detect_plaintext_block(cleaned_text, block)
                    if is_plaintext:
                        # 去除行号并转换为代码块格式
                        code_content = self._convert_to_code_block(cleaned_text)
                        all_page_elements.append({
                            "page": page_num,
                            "y0": block_y0,
                            "type": "code",
                            "content": code_content,
                        })
                    else:
                        all_page_elements.append({
                            "page": page_num,
                            "y0": block_y0,
                            "type": "text",
                            "content": cleaned_text,
                        })

        return all_page_elements

    def _merge_temp_files(self, temp_files: List[str]) -> List[Dict]:
        """从临时文件合并元素"""
        all_elements = []
        for temp_file in temp_files:
            try:
                with open(temp_file, 'r', encoding='utf-8') as f:
                    batch_elements = json.load(f)
                    all_elements.extend(batch_elements)
            except Exception as e:
                logger.warning(f"[PDFParser] 读取临时文件失败: {temp_file}, {e}")

        # 最终按页面和Y坐标排序
        all_elements.sort(key=lambda x: (x["page"], x["y0"]))
        return all_elements

    def _build_structured_doc(
        self,
        all_page_elements: List[Dict],
        file_path: str,
        metadata: Dict[str, Any],
        total_pages: int,
    ) -> StructuredDoc:
        """构建结构化文档对象"""
        # 优先使用metadata中的document_name（原始文件名），避免使用临时文件UUID名
        document_name = metadata.get("document_name", os.path.basename(file_path))
        doc_id = metadata.get("document_id", document_name) if metadata else document_name
        document_id_int = metadata.get("document_id_int", 0) if metadata else 0

        headings: List[HeadingNode] = []
        sections: List[SectionIndex] = []
        tables: List[TableIndex] = []
        images: List[ImageIndex] = []
        equations: List[EquationIndex] = []

        # 处理图片占位符，上传图片
        processed_elements = []
        for elem in all_page_elements:
            if elem["type"] == "image_placeholder":
                image_path = None
                doc_id_int_elem = elem.get("document_id_int", document_id_int)
                if doc_id_int_elem > 0:
                    try:
                        content_type = self._detect_image_type_by_ext(elem.get("ext", "png"))
                        filename = os.path.basename(elem["content"])
                        # 从base64解码回bytes
                        image_data_bytes = base64.b64decode(elem["image_data_base64"])
                        access_url = self.storage_client.upload_image(
                            document_id=doc_id_int_elem,
                            image_id=elem["image_id"],
                            filename=filename,
                            content=image_data_bytes,
                            content_type=content_type,
                        )
                        if access_url:
                            image_path = access_url
                    except Exception as e:
                        logger.warning(f"[PDFParser] 图片上传失败: {e}")

                if image_path:
                    processed_elements.append({
                        "page": elem["page"],
                        "y0": elem["y0"],
                        "type": "image",
                        "content": image_path,
                        "image_id": elem["image_id"],
                    })
                    images.append(ImageIndex(
                        image_id=elem["image_id"],
                        start_offset=elem["page"] * 1000 + len(images) * 100,
                        end_offset=elem["page"] * 1000 + len(images) * 100 + 50,
                        page_number=elem["page"] + 1,
                        section_id=None,
                        caption=None,
                        image_path=image_path,
                    ))
                elem["image_data_base64"] = None  # 释放内存
            else:
                processed_elements.append(elem)

        # 按排序顺序构建完整文本内容，同时记录页码偏移映射
        content_parts = []
        page_offset_map = []  # (page_number, start_offset, end_offset)
        current_offset = 0

        for elem in processed_elements:
            part_content = ""
            if elem["type"] == "text":
                part_content = elem["content"]
            elif elem["type"] == "code":
                part_content = elem["content"]
            elif elem["type"] == "table":
                table_md = self._build_table_markdown(elem["content"])
                if table_md:
                    part_content = table_md
            elif elem["type"] == "image":
                part_content = f"\n![图片]({elem['content']})\n"

            if part_content:
                content_parts.append(part_content)
                # 记录页码和偏移范围（page是0-based，转为1-based）
                page_number = elem["page"] + 1
                start_offset = current_offset
                end_offset = current_offset + len(part_content)
                page_offset_map.append((page_number, start_offset, end_offset))
                current_offset = end_offset + 1  # +1 for newline separator

        full_text = "\n".join(content_parts)

        # 检测标题（传入页码映射）
        collected_headings = self._detect_headings(full_text, page_offset_map)
        logger.info(f"[PDFParser] 检测到 {len(collected_headings)} 个标题")

        # FAQ风格调整
        collected_headings = self._adjust_faq_headings(collected_headings)

        # 构建标题层级
        clean_doc_name = os.path.splitext(document_name)[0]
        root_heading = HeadingNode(
            level=0, title=clean_doc_name, raw_title=clean_doc_name, position=0,
        )
        headings.append(root_heading)

        heading_nodes = []
        level_stack = {0: root_heading}

        for level, text, position, page_number in collected_headings:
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

        # 构建章节内容
        full_content, section_positions = self._build_sections(
            full_text, collected_headings
        )

        # 构建SectionIndex（处理所有层级标题），包含页码信息
        heading_position_map = {}
        for i, (level, text, start_pos, end_pos, page_number) in enumerate(section_positions):
            if i < len(heading_nodes):
                heading_position_map[heading_nodes[i].title] = (heading_nodes[i], start_pos, end_pos, page_number)

        section_id_counter = 0
        # 核心改进：处理所有层级标题作为章节，不只是level==1
        for heading in heading_nodes:
            pos_info = heading_position_map.get(heading.title)
            if pos_info:
                _, start_pos, end_pos, page_number = pos_info
                # 找到下一个同层级或更高层级标题的位置作为结束位置
                next_end_pos = len(full_content)
                current_idx = heading_nodes.index(heading)
                for other_heading in heading_nodes[current_idx + 1:]:
                    # 同层级或更高层级的标题是下一个章节的开始
                    if other_heading.level <= heading.level:
                        other_pos = heading_position_map.get(other_heading.title)
                        if other_pos and other_pos[1] > start_pos:
                            next_end_pos = other_pos[1]
                            break

                if next_end_pos > start_pos:
                    sections.append(SectionIndex(
                        section_id=f"section-{section_id_counter}",
                        heading=heading,
                        start_offset=start_pos,
                        end_offset=next_end_pos,
                        page_number=page_number,
                    ))
                    section_id_counter += 1

        if not sections and full_content:
            # 使用第一个页码作为默认页码
            default_page = page_offset_map[0][0] if page_offset_map else 1
            sections.append(SectionIndex(
                section_id="section-0", heading=root_heading,
                start_offset=0, end_offset=len(full_content),
                page_number=default_page,
            ))

        # 构建TableIndex
        table_id_counter = 0
        for elem in processed_elements:
            if elem["type"] == "table":
                try:
                    table_data = elem["content"]
                    safe_table_data = [
                        [str(cell) if cell is not None else "" for cell in row]
                        for row in table_data
                    ]
                    if safe_table_data and len(safe_table_data) > 1:
                        tables.append(TableIndex(
                            table_id=f"table-{table_id_counter}",
                            table_type="embedded",
                            header=" | ".join(safe_table_data[0]) if safe_table_data[0] else "",
                            start_offset=elem["page"] * 1000 + table_id_counter * 50,
                            end_offset=elem["page"] * 1000 + table_id_counter * 50 + 100,
                            page_numbers=[elem["page"] + 1],
                            section_id=None,
                            row_count=len(safe_table_data) - 1,
                            table_index=table_id_counter,
                            rows_data=safe_table_data,
                        ))
                        table_id_counter += 1
                except Exception as table_e:
                    logger.warning(f"[PDFParser] 表格索引构建失败: {table_e}")

        logger.info(f"[PDFParser] 解析完成: headings={len(heading_nodes)}, sections={len(sections)}, tables={len(tables)}, images={len(images)}")

        return StructuredDoc(
            document_type=DocumentType.PDF,
            parse_status=ParseStatus.SUCCESS,
            headings=headings,
            sections=sections,
            tables=tables,
            images=images,
            equations=equations,
            metadata={
                "document_id": doc_id,
                "document_name": document_name,
                "total_pages": total_pages,
                **(metadata or {})
            },
            file_path=file_path,
            full_content=full_content,
        )

    def _offset_to_page(self, offset: int, page_offset_map: List[Tuple[int, int, int]]) -> Optional[int]:
        """根据字符偏移量找到对应的页码"""
        for page_number, start_offset, end_offset in page_offset_map:
            if start_offset <= offset <= end_offset:
                return page_number
        # 如果超出范围，返回最后一个页码
        if page_offset_map:
            return page_offset_map[-1][0]
        return None

    def _detect_headings(self, full_text: str, page_offset_map: List[Tuple[int, int, int]] = None) -> List[Tuple[int, str, int, Optional[int]]]:
        """检测标题，返回 (level, text, offset, page_number)"""
        collected_headings = []
        lines = full_text.split('\n')
        offset = 0

        for line in lines:
            line = line.strip()
            if not line:
                offset += 1
                continue

            level = self._detect_heading_by_pattern(line)
            if level > 0:
                # 查找对应的页码
                page_number = self._offset_to_page(offset, page_offset_map) if page_offset_map else None
                collected_headings.append((level, line, offset, page_number))

            offset += len(line) + 1

        return collected_headings

    def _adjust_faq_headings(self, headings: List[Tuple[int, str, int, Optional[int]]]) -> List[Tuple[int, str, int, Optional[int]]]:
        """FAQ风格标题调整"""
        has_plain_titles = any(
            not re.match(r'^\d+[\s.．:：]+', h[1]) and h[0] == 1
            for h in headings
        )
        if not has_plain_titles:
            return headings

        adjusted = []
        for level, text, pos, page_number in headings:
            if re.match(r'^\d+[\s.．:：]+', text) and level == 1:
                adjusted.append((2, text, pos, page_number))
            else:
                adjusted.append((level, text, pos, page_number))
        return adjusted

    def _build_sections(
        self,
        full_text: str,
        collected_headings: List[Tuple[int, str, int, Optional[int]]],
    ) -> Tuple[str, List[Tuple[int, str, int, int, Optional[int]]]]:
        """构建章节内容，返回 (full_content, section_positions)
        section_positions: (level, text, start_pos, end_pos, page_number)

        注意：使用 list + join 替代 += 避免大字符串 O(n²) 拷贝
        """
        content_parts = []
        section_positions = []
        content_accumulated_offset = 0

        if collected_headings:
            first_pos = collected_headings[0][2]
            if first_pos > 0:
                pre_text = full_text[:first_pos].strip()
                if pre_text:
                    content_parts.append(pre_text)
                    content_parts.append("\n\n")
                    content_accumulated_offset += len(pre_text) + 2
        else:
            if full_text.strip():
                content_parts.append(full_text.strip())
                content_parts.append("\n\n")

        for i, (level, text, position, page_number) in enumerate(collected_headings):
            heading_start_pos = content_accumulated_offset
            heading_prefix = "#" * level
            heading_md = f"{heading_prefix} {text}\n\n"
            content_parts.append(heading_md)
            content_accumulated_offset += len(heading_md)

            if i < len(collected_headings) - 1:
                next_position = collected_headings[i + 1][2]
                section_text = full_text[position + len(text):next_position].strip()
            else:
                section_text = full_text[position + len(text):].strip()

            if section_text:
                content_parts.append(section_text)
                content_parts.append("\n\n")
                content_accumulated_offset += len(section_text) + 2

            # 包含页码信息
            section_positions.append((level, text, heading_start_pos, content_accumulated_offset, page_number))

        full_content = "".join(content_parts)
        return full_content, section_positions

    def _create_fallback_result(
        self,
        file_path: str,
        metadata: Dict[str, Any],
        error_msg: str,
    ) -> StructuredDoc:
        """创建降级结果"""
        # 优先使用metadata中的document_name（原始文件名）
        document_name = metadata.get("document_name", os.path.basename(file_path)) if metadata else os.path.basename(file_path)
        clean_doc_name = os.path.splitext(document_name)[0]
        doc_id = metadata.get("document_id", document_name) if metadata else document_name

        headings = [HeadingNode(
            level=0, title=clean_doc_name, raw_title=clean_doc_name, position=0,
        )]
        sections = [SectionIndex(
            section_id="section-0",
            heading=headings[0],
            start_offset=0,
            end_offset=0,
        )]

        return StructuredDoc(
            document_type=DocumentType.PDF,
            parse_status=ParseStatus.FALLBACK,
            headings=headings,
            sections=sections,
            tables=[],
            images=[],
            equations=[],
            metadata={
                "document_id": doc_id,
                "document_name": document_name,
                "total_pages": 0,
                "error": error_msg,
                **(metadata or {})
            },
            file_path=file_path,
            full_content=f"文档解析失败: {error_msg}",
        )

    def _detect_image_type_by_ext(self, ext: str) -> str:
        """根据扩展名检测图片类型"""
        type_map = {
            "png": "image/png",
            "jpeg": "image/jpeg",
            "jpg": "image/jpeg",
            "gif": "image/gif",
            "bmp": "image/bmp",
        }
        return type_map.get(ext.lower(), "image/png")

    def _detect_heading_by_pattern(self, text: str) -> int:
        """检测标题级别

        核心改进：
        - 单级编号（如 "1. 安装前必读"）识别为一级标题
        - 多级编号（如 "1.1 前言概要"）识别为二级标题
        - 符合技术文档6.2要求：目录层级自动转换

        排除规则：
        - 排除树结构（├── └── │）
        - 排除代码注释（# 开头）
        - 排除配置项（KEY=VALUE）
        - 排除路径/文件名格式
        - 排除Shell命令（vi, bash, cd, tar等）
        """
        # 清理零宽字符（如 U+200B）
        text_clean = text.replace('​', '').strip()

        if len(text_clean) > 100:
            return 0

        # ========== 排除规则（优先判断） ==========

        # 排除树结构目录项（如 "2 ├── delivery-client__v5.0.3.tar.gz"）
        if re.search(r'[├└│]', text_clean):
            return 0

        # 排除表格行（以 | 开头或包含多个 |）
        if text_clean.startswith('|') or re.search(r'\|\s*\|', text_clean):
            return 0

        # 排除子弹点列表项（以 •, -, *, ○, ●, ▪, ▫ 等开头，后面可能有空格也可能直接是文字）
        if re.match(r'^[•\-\*\○\●\▪\▫\•\·]', text_clean):
            return 0

        # 排除emoji开头的行（扩展emoji范围，包含Enclosed Ideographic Supplement等）
        # U+1F200-U+1F9FF 覆盖大部分emoji和图标字符
        if re.match(r'^[\U0001F200-\U0001F9FF\U00002600-\U000027BF]', text_clean):
            return 0

        # 排除不完整的句子（以逗号/引号开头，通常是从表格或上下文中截取的片段）
        if re.match(r'^[，。、；：""''【】「」『』（\(]', text_clean):
            return 0

        # 排除片段内容（以"据"、"等"、"及"等开头，通常是截取的片段）
        if re.match(r'^据\s*[，。、；]', text_clean):
            return 0

        # 排除代码注释（以 # 或 // 开头的整行，或数字后紧跟 # 或 //）
        if re.match(r'^[#//]+\s*', text_clean):
            return 0

        # 常见Shell命令列表（排除）
        shell_commands = [
            'vi', 'vim', 'nano', 'cat', 'bash', 'sh', 'source', 'cd', 'ls', 'mkdir',
            'rm', 'cp', 'mv', 'chmod', 'chown', 'tar', 'gzip', 'gunzip', 'wget', 'curl',
            'apt', 'yum', 'dnf', 'pip', 'npm', 'docker', 'kubectl', 'git', 'grep', 'find',
            'echo', 'export', 'env', 'set', 'unset', 'alias', 'unalias', 'history',
            'ps', 'top', 'kill', 'pkill', 'systemctl', 'service', 'journalctl', 'netstat',
            'ss', 'ifconfig', 'ip', 'ping', 'traceroute', 'ssh', 'scp', 'rsync', 'mount',
            'umount', 'fdisk', 'df', 'du', 'free', 'vmstat', 'iostat', 'sar', 'lsof',
            'strace', 'gdb', 'python', 'python3', 'java', 'node', 'nginx', 'apache',
            'mysql', 'mongo', 'redis', 'postgres', 'sqlite', 'screen', 'tmux', 'nohup',
        ]

        # 数据库/编程命令关键词（排除）
        db_code_keywords = [
            'db.', 'mongo', 'mysql', 'redis-cli', 'psql', 'sqlite3',
            'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'CREATE', 'DROP', 'ALTER',
            'function', 'const', 'let', 'var', 'if', 'else', 'for', 'while', 'return',
            'import', 'export', 'require', 'define', 'class', 'interface', 'type',
            '//', '/*', '*/', '#!',
        ]

        # 排除数据库/代码行
        for keyword in db_code_keywords:
            if keyword in text_clean:
                return 0

        # 提取数字后的内容部分，用于进一步判断
        post_number_match = re.match(r'^\d+[\s.．:：]+\s*(.+)$', text_clean)
        if post_number_match:
            post_number_content = post_number_match.group(1).strip()

            # 排除代码注释（如 "1 # 解压安装包", "1 //创建时间索引"）
            if post_number_content.startswith('#') or post_number_content.startswith('//'):
                return 0

            # 排除配置项（如 "2 ENV_IP=172.30.1.15"）
            if re.match(r'^[A-Za-z_][A-Za-z0-9_]*\s*=', post_number_content):
                return 0

            # 排除Shell命令（如 "1 vi gdu.ini", "2 bash deploy_gdu.sh"）
            first_word = post_number_content.split()[0] if post_number_content.split() else ''
            if first_word.lower() in shell_commands:
                return 0

            # 排除路径格式（以 / 结尾，如 "1 delivery-client_v5.0.3/"）
            if post_number_content.endswith('/'):
                return 0

            # 排除文件路径格式（如 "1 delivery-client_v5.0.3/")
            if re.match(r'^[\w\-_]+\s*/', post_number_content):
                return 0

            # 排除纯路径/文件名（含扩展名）
            if re.match(r'^[\w\-_.]+\.(tar\.gz|bin|md|sh|ini|json|yaml|yml|py)', post_number_content):
                return 0

            # 排除空内容或只有特殊字符
            if not post_number_content or re.match(r'^[\s\-_.]+$', post_number_content):
                return 0

        # ========== 标题识别规则 ==========

        # 多级编号（1.1, 1.1.1）→ 层级等于编号级数
        # 1.1 → 二级标题(level=2), 1.1.1 → 三级标题(level=3)
        pattern1 = r'^(\d+(?:\.\d+)+)[\s、.．:：]+\s*.+'
        match = re.match(pattern1, text_clean)
        if match:
            # 验证编号后的内容不是排除项
            post_content = text_clean[match.end(1):].strip()
            if post_content and not re.match(r'^[\w\-_.]+\.(tar\.gz|bin|md|sh|ini)', post_content):
                first_word = post_content.split()[0] if post_content.split() else ''
                if first_word.lower() not in shell_commands:
                    level = len(match.group(1).split('.'))  # 1.1 → 2级, 1.1.1 → 3级
                    return min(level, 6)

        # 单级编号（如 "1. 安装前必读"）→ 一级标题
        pattern2 = r'^(\d+)[\s、.．:：]+\s*.+'
        match = re.match(pattern2, text_clean)
        if match:
            # 验证编号后的内容
            post_content = text_clean[match.end(1):].strip()
            if post_content and len(post_content) > 3:
                first_word = post_content.split()[0] if post_content.split() else ''
                # 确保不是代码/配置/命令格式
                if not post_content.startswith('#') and \
                   not re.match(r'^[A-Za-z_][A-Za-z0-9_]*\s*=', post_content) and \
                   first_word.lower() not in shell_commands and \
                   not re.match(r'^[\w\-_]+\s*/', post_content) and \
                   not re.match(r'^[\w\-_.]+\.(tar\.gz|bin|md|sh|ini)', post_content):
                    return 1  # 单级编号识别为一级标题

        # 中文章节模式（支持中文数字和阿拉伯数字）
        # 第1章 引言, 第一章 引言
        if re.match(r'^第[一二三四五六七八九十百\d]+[章节条款篇部]\s+.+', text_clean):
            return 1

        # 中文数字模式
        if re.match(r'^[一二三四五六七八九十]+[、.．:：]\s*.+', text_clean):
            return 1

        # 括号编号模式
        if re.match(r'^[（\(][一二三四五六七八九十\d]+[）\)]\s*.+', text_clean):
            return 2

        # FAQ风格标题
        if 5 <= len(text_clean) <= 35:
            if not text_clean.startswith('#'):
                if re.search(r'[一-鿿]', text_clean):
                    if not re.search(r'[。！？，、；：\.,!?;:]$', text_clean):
                        if not re.match(r'.+[：:]\s*$', text_clean):
                            if not re.match(r'^[\d\s.．:：\(\)（）\-_/\\@]+$', text_clean):
                                if not re.match(r'^https?://', text_clean, re.IGNORECASE):
                                    if not re.match(r'^[\w\-]+\.[\w\-]+|^\d{1,3}\.\d{1,3}\.\d{1,3}', text_clean):
                                        faq_keywords = r'(地址|配置|接入|设置|怎么|如何|操作|步骤|说明|方法|指南|访问)$'
                                        product_prefix = r'^(大疆)'
                                        if re.search(faq_keywords, text_clean) or re.match(product_prefix, text_clean):
                                            return 1

        return 0

    def _clean_page_number_text(self, text: str) -> str:
        """清理页码和行号"""
        text_stripped = text.strip()

        if not text_stripped:
            return ""

        if re.match(r'^\d+(\s+\d+)+$', text_stripped):
            return ""

        if re.match(r'^[\d\s\-]+$', text_stripped) and len(text_stripped) <= 10:
            return ""

        if re.match(r'^[第Page\s]*[\d]+\s*[页page]*$', text_stripped, re.IGNORECASE):
            return ""

        if re.match(r'^[\-\s]*[\d]+\s*[\-\s]*$', text_stripped) and len(text_stripped) <= 10:
            return ""

        if re.match(r'^[\-\s—]+?\d+[\-\s—]+?$', text_stripped):
            return ""

        if re.match(r'^\d{1,3}$', text_stripped):
            return ""

        text_stripped = self._strip_line_number_prefix(text_stripped)
        return text_stripped

    def _strip_line_number_prefix(self, text: str) -> str:
        """去除行号前缀

        支持多种行号格式：
        - "1  code" (数字+空格)
        - "1. code" (数字+点+空格)
        - "1: code" (数字+冒号+空格)
        - "  1  code" (前置空格)
        - "001  code" (带前导零)
        """
        # 匹配行号格式：可能有前导空格，数字，分隔符(. : - 空格)，后跟内容
        pattern = r'^\s*\d+[\s.:\-]+\s*'
        result = re.sub(pattern, '', text)
        return result.strip()

    def _is_code_block_with_line_numbers(self, table_data: List[List[str]]) -> bool:
        """检测是否是代码块或plaintext

        检测特征：
        1. 单列且多数行以行号开头
        2. 首列为纯数字（行号列）
        3. 两列格式（行号+代码）
        """
        if not table_data or len(table_data) < 2:
            return False

        # 单列内容，检查是否带行号
        if all(len(row) == 1 for row in table_data if row):
            first_col_values = [str(row[0]).strip() if row[0] is not None else "" for row in table_data if row]
            # 检查行号格式：数字+分隔符+内容
            line_number_count = sum(1 for val in first_col_values if re.match(r'^\d+[\s.:\-]+\s*.+', val))
            if len(first_col_values) >= 2 and line_number_count / len(first_col_values) >= 0.6:
                return True

        # 首列为纯数字（行号列）
        first_column_values = [str(row[0]).strip() if row and row[0] is not None else "" for row in table_data if row]

        if len(first_column_values) >= 3:
            numeric_count = sum(1 for val in first_column_values if re.match(r'^\d+$', val))
            if numeric_count / len(first_column_values) >= 0.7:
                return True

        # 两列格式：行号 + 代码
        if all(len(row) == 2 for row in table_data if row):
            first_col_all_numeric = all(
                re.match(r'^\d{1,4}$', str(row[0]).strip() if row[0] is not None else "")
                for row in table_data if row
            )
            if first_col_all_numeric:
                return True

        return False

    def _extract_code_from_table(self, table_data: List[List[str]]) -> str:
        """从代码块表格提取代码内容

        处理逻辑：
        1. 首列为行号 -> 取后续列作为代码
        2. 单列且带行号 -> 去除行号前缀
        3. 输出为 ```code``` 格式
        """
        if not table_data:
            return ""

        code_lines = []

        for row in table_data:
            if not row:
                continue

            # 两列或多列：首列可能是行号
            if len(row) >= 2:
                first_cell = str(row[0]).strip() if row[0] is not None else ""

                # 判断首列是否为行号
                is_line_number = re.match(r'^\d+$', first_cell) or re.match(r'^\d+[\s.:\-]+$', first_cell)

                if is_line_number:
                    # 首列是行号，取后续列作为代码
                    code_content = " ".join(
                        str(cell).strip() if cell is not None else ""
                        for cell in row[1:]
                    )
                else:
                    # 首列不是行号，可能整个都是代码（带行号前缀）
                    full_content = " ".join(
                        str(cell).strip() if cell is not None else ""
                        for cell in row
                    )
                    code_content = self._strip_line_number_prefix(full_content)

                if code_content:
                    code_lines.append(code_content)

            elif len(row) == 1:
                # 单列：可能带行号前缀
                cell = str(row[0]).strip() if row[0] is not None else ""
                # 去除行号前缀
                cell = self._strip_line_number_prefix(cell)
                # 跳过纯数字（行号本身）
                if cell and not re.match(r'^\d+$', cell):
                    code_lines.append(cell)

        if code_lines:
            # 输出为 markdown code block 格式
            return "\n```\n" + "\n".join(code_lines) + "\n```\n"

        return ""

    def _detect_plaintext_block(self, text: str, block: Dict) -> bool:
        """检测文本块是否为plaintext/代码内容

        检测特征：
        1. 字体为代码字体（monospace等）
        2. 内容包含代码特征（花括号、分号等）
        3. 内容包含配置/日志特征
        4. 多行且带行号前缀
        """
        if not text:
            return False

        # 检查字体（从block的spans中获取）
        if "lines" in block:
            for line in block["lines"]:
                for span in line.get("spans", []):
                    font_name = span.get("font", "").lower()
                    if font_name:
                        # 代码字体检测
                        code_fonts = ['consolas', 'courier', 'monospace', 'mono', 'code', 'fixed', 'terminal']
                        if any(cf in font_name for cf in code_fonts):
                            return True

        # 代码/配置特征检测
        code_patterns = [
            r'[{}\[\]();]',  # 代码括号和分号
            r'^\s*(def|class|function|import|return|if|else|for|while|var|let|const)\s',  # 关键字
            r'=\s*["\'][^"\']*["\']',  # 字符串赋值
            r'^\s*\w+\.\w+',  # 对象调用
            r'[A-Za-z_][A-Za-z0-9_]*\s*=',  # 变量赋值
            r'^\s*#\s*\w+',  # 注释
            r'^\s*//',  # JS注释
            r'^\s*\*\s*\w+',  # 指针或注释
            r'\b(ERROR|INFO|DEBUG|WARN)\b',  # 日志级别
            r'^\d{4}-\d{2}-\d{2}',  # 日志时间戳
            r'^\s*\d+[\s.:\-]+\s*\w+',  # 带行号的内容
        ]

        for pattern in code_patterns:
            if re.search(pattern, text, re.MULTILINE | re.IGNORECASE):
                # 确保不是普通段落文本
                if not re.match(r'^(第|章节|[一二三四五六七八九十]+|注|说明)', text):
                    return True

        # 多行内容且多数行以行号开头
        lines = text.split('\n')
        if len(lines) >= 3:
            line_number_lines = sum(1 for line in lines if re.match(r'^\s*\d+[\s.:\-]+', line.strip()))
            if line_number_lines / len(lines) >= 0.5:
                return True

        return False

    def _convert_to_code_block(self, text: str) -> str:
        """将plaintext转换为代码块格式

        处理逻辑：
        1. 去除每行的行号前缀
        2. 包装为 ```code``` 格式
        """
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

    def _build_table_markdown(self, table_data: List[List[str]]) -> str:
        """构建Markdown表格"""
        if not table_data:
            return ""

        safe_table_data = [
            [str(cell) if cell is not None else "" for cell in row]
            for row in table_data
        ]

        lines = []
        header = " | ".join(safe_table_data[0])
        separator = " | ".join("---" for _ in safe_table_data[0])
        lines.append(f"| {header} |")
        lines.append(f"| {separator} |")

        for row in safe_table_data[1:]:
            row_text = " | ".join(row)
            lines.append(f"| {row_text} |")

        return "\n".join(lines)


__all__ = ["PDFParser"]