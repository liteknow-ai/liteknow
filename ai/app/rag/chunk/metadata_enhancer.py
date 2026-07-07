"""元数据增强层

核心能力：
1. 全局生成唯一chunk_id
2. 继承标题链、父级标题
3. 表格绑定章节标题
4. 文档标题绑定（所有文档类型）
5. 补全位置信息
6. 内容标准化处理（数值格式、关键信息提取）
7. 校验完整性
8. 流式支持：prepare_context + enhance_one（避免内存累积）
"""

import hashlib
import re
import json
from dataclasses import dataclass, field
from typing import List, Dict, Any, Set, Optional
from loguru import logger

from .models import Chunk, ChunkMetadata, StructuredDoc, generate_chunk_id


@dataclass
class EnhanceContext:
    """元数据增强的预计算上下文（只算一次，流式复用）"""
    document_title: str = ""
    structured_doc: Optional[StructuredDoc] = None
    base_metadata: Dict[str, Any] = field(default_factory=dict)
    index_counter: int = 0


class MetadataEnhancer:
    """元数据增强层（支持批量和流式两种模式）

    流式用法:
        ctx = enhancer.prepare_context(structured_doc, base_metadata)
        for chunk in stream:
            enhanced = enhancer.enhance_one(chunk, ctx)
            if enhanced:
                yield enhanced   # 或直接插入向量库

    批量用法（兼容旧代码）:
        enhanced = enhancer.enhance(chunks, structured_doc, base_metadata)
    """

    # 金额关键词（用于识别和标准化）
    PRICE_KEYWORDS = [
        '价格', '金额', '费用', '成本', 'salary', '薪', '奖金',
        'price', 'cost', 'fee', 'amount', 'budget'
    ]

    # 数量关键词
    COUNT_KEYWORDS = [
        '数量', '用户数', '人数', 'count', 'users', '人数',
        '天数', '小时', '分钟', '天', '个'
    ]

    # ── 流式 API ──────────────────────────────────────────

    def prepare_context(
        self,
        structured_doc: StructuredDoc,
        base_metadata: Dict[str, Any],
    ) -> EnhanceContext:
        """预计算上下文（只调用一次）"""
        document_title = self._extract_document_title(structured_doc, base_metadata)
        logger.info(f"[MetadataEnhancer] 文档标题: {document_title}")
        return EnhanceContext(
            document_title=document_title,
            structured_doc=structured_doc,
            base_metadata=base_metadata,
            index_counter=0,
        )

    def enhance_one(self, chunk: Chunk, ctx: EnhanceContext) -> Optional[Chunk]:
        """流式处理单个 chunk（无内存累积）

        Returns:
            增强后的 chunk，校验失败返回 None
        """
        idx = ctx.index_counter
        ctx.index_counter += 1

        # 确保chunk_index正确
        chunk.chunk_index = idx

        # 合并基础元数据
        self._merge_base_metadata(chunk.metadata, ctx.base_metadata)

        # 绑定文档标题（所有文档类型）
        chunk.metadata.document_title = ctx.document_title

        # 补全标题继承
        self._enhance_title_chain(chunk.metadata, chunk, ctx.structured_doc)

        # 内容标准化处理
        chunk.content = self._normalize_content(chunk.content)

        # 提取关键信息到元数据
        self._extract_key_info(chunk.metadata, chunk.content)

        # 生成唯一chunk_id
        chunk.chunk_id = generate_chunk_id(
            chunk.metadata.document_id,
            chunk.chunk_index,
            chunk.content
        )
        chunk.metadata.chunk_id = chunk.chunk_id

        # 补全内容长度
        chunk.metadata.content_length = len(chunk.content)

        # 校验完整性
        if self._validate_metadata(chunk.metadata):
            return chunk

        logger.warning(f"[MetadataEnhancer] 分块元数据不完整，跳过: index={idx}")
        return None

    # ── 批量 API（兼容旧代码）─────────────────────────────

    def enhance(
        self,
        chunks: List[Chunk],
        structured_doc: StructuredDoc,
        base_metadata: Dict[str, Any],
    ) -> List[Chunk]:
        """批量增强分块元数据（内部调用流式方法）"""
        ctx = self.prepare_context(structured_doc, base_metadata)

        enhanced_chunks = []
        for chunk in chunks:
            enhanced = self.enhance_one(chunk, ctx)
            if enhanced is not None:
                enhanced_chunks.append(enhanced)

        return enhanced_chunks

    def _extract_document_title(
        self,
        doc: StructuredDoc,
        base_metadata: Dict[str, Any],
    ) -> str:
        """提取文档标题

        规则（优先级从高到低）：
        1. 从文档名提取（去扩展名）- 这是最准确的来源
        2. 从 base_metadata 中的 document_name
        3. 兜底: 空字符串
        """
        import os

        # 优先使用原始文件名（去扩展名）
        doc_name = base_metadata.get("document_name", "")
        if doc_name:
            root, _ = os.path.splitext(doc_name)
            # 清理临时文件UUID后缀（如 "abc123.docx" 中的UUID）
            # 如果文件名过长且包含UUID格式，尝试从原始名称提取
            if len(root) > 40:
                # 可能是UUID文件名，尝试从第一个有意义的heading获取文档标题
                # 但通常此时document_name就是原始文件名
                pass
            return root.strip()

        # 兜底：从full_content开头提取
        if doc.full_content:
            first_line = doc.full_content.split('\n')[0].strip()
            if first_line and len(first_line) <= 100:
                return first_line

        return ""

    def _normalize_content(self, content: str) -> str:
        """内容标准化处理

        处理内容：
        1. 金额单位明确化
        2. 注意：不再对普通数字添加千位分隔符，避免破坏URL、ID等

        安全规则：
        - 不处理URL中的数字（如 /api/storage/documents/123456/）
        - 不处理UUID中的数字
        - 不处理文件路径中的数字
        """
        # 金额单位标准化：识别金额并添加单位
        content = self._normalize_currency(content)

        return content

    def _normalize_numbers(self, content: str) -> str:
        """数值格式标准化（已禁用）

        注意：该方法已禁用，因为：
        1. 会破坏URL中的document_id
        2. 会破坏UUID中的数字部分
        3. 会破坏文件路径中的数字

        保留方法供特殊场景使用，但默认不调用
        """
        return content

    def _normalize_currency(self, content: str) -> str:
        """金额单位标准化"""
        # 识别金额模式并确保有单位
        # 如: "价格: 20000" -> "价格: 20,000元"

        for kw in self.PRICE_KEYWORDS:
            # 匹配: 价格: 20000 或 价格20000
            pattern = rf'{kw}[：:\s]*(\d+[,\d]*)'
            matches = re.findall(pattern, content)
            for match in matches:
                # 检查是否已有单位
                full_pattern = rf'{kw}[：:\s]*{match}[^\d]*'
                full_match = re.search(full_pattern, content)
                if full_match:
                    context = full_match.group(0)
                    if '元' not in context and 'CNY' not in context and '¥' not in context:
                        # 添加单位
                        new_context = context.rstrip() + '元'
                        content = content.replace(full_match.group(0), new_context, 1)

        return content

    def _extract_key_info(self, metadata: ChunkMetadata, content: str) -> None:
        """提取关键信息到元数据

        提取内容：
        1. 金额信息
        2. 数量信息
        3. 时间信息
        4. 关键实体（人名、产品名等）

        注意：向量数据库不支持dict类型的metadata值，
        因此将提取的信息转换为JSON字符串存储
        """
        extra_info = {}

        # 提取金额
        prices = self._extract_prices(content)
        if prices:
            extra_info['prices'] = prices

        # 提取数量
        counts = self._extract_counts(content)
        if counts:
            extra_info['counts'] = counts

        # 如果有提取的信息，转换为JSON字符串存储
        # 向量数据库(Chroma)只支持str, int, float, bool, list, None类型的metadata值
        if extra_info:
            metadata.metadata_extra = extra_info  # 保留原始数据结构
            # 同时生成一个JSON字符串版本用于向量数据库存储
            metadata.metadata_extra_json = json.dumps(extra_info, ensure_ascii=False)

    def _extract_prices(self, content: str) -> List[str]:
        """提取金额信息"""
        prices = []

        # 匹配金额模式
        patterns = [
            r'(\d+[,\d]*)\s*元',
            r'(\d+[,\d]*)\s*CNY',
            r'¥\s*(\d+[,\d]*)',
            r'价格[：:\s]*(\d+[,\d]*)',
            r'金额[：:\s]*(\d+[,\d]*)',
        ]

        for pattern in patterns:
            matches = re.findall(pattern, content)
            for match in matches:
                # 清理格式
                price = match.replace(',', '')
                if price not in prices:
                    prices.append(price)

        return prices

    def _extract_counts(self, content: str) -> List[str]:
        """提取数量信息"""
        counts = []

        # 匹配数量模式
        patterns = [
            r'(\d+)\s*用户',
            r'(\d+)\s*人',
            r'(\d+)\s*天',
            r'(\d+)\s*小时',
            r'(\d+)\s*个',
        ]

        for pattern in patterns:
            matches = re.findall(pattern, content)
            for match in matches:
                if match not in counts:
                    counts.append(match)

        return counts

    def _merge_base_metadata(
        self,
        metadata: ChunkMetadata,
        base: Dict[str, Any],
    ) -> None:
        """合并基础元数据"""
        if not metadata.document_id:
            metadata.document_id = base.get("document_id", "")
        if not metadata.document_name:
            metadata.document_name = base.get("document_name", "")
        if not metadata.knowledge_base_id:
            metadata.knowledge_base_id = base.get("knowledge_base_id", "")

    def _enhance_title_chain(
        self,
        metadata: ChunkMetadata,
        chunk: Chunk,
        doc: StructuredDoc,
    ) -> None:
        """增强标题链继承

        三种绑定策略（优先级从高到低）：
        1. 表格分块 → 通过 find_table_section 绑定
        2. 有 section_index 的文本分块 → 查找对应 SectionIndex 绑定
        3. 有 start_offset 无 section_index → 按偏移量查找所属章节绑定
        """
        doc_name = doc.metadata.get("document_name", "")

        # ── 策略1: 表格分块绑定所属章节 ──
        if metadata.is_table_chunk and metadata.table_index is not None:
            self._bind_table_section(metadata, doc, doc_name)

        # ── 策略2/3: 文本分块绑定目录层级 ──
        elif not metadata.is_table_chunk:
            self._bind_text_section(metadata, doc)

        # ── 清理 title_path 中的文档名前缀 ──
        self._clean_title_path_prefix(metadata, doc_name)

        # ── 兜底：确保 title_path 非空 ──
        if not metadata.title_path:
            if metadata.title:
                metadata.title_path = metadata.title
            else:
                metadata.title_path = metadata.document_name

    def _bind_table_section(
        self,
        metadata: ChunkMetadata,
        doc: StructuredDoc,
        doc_name: str,
    ) -> None:
        """表格分块绑定所属章节的标题层级"""
        if metadata.table_index is None or metadata.table_index >= len(doc.tables):
            return

        table = doc.tables[metadata.table_index]
        title_path = doc.build_table_title_path(table)
        metadata.title_path = self._strip_doc_prefix(title_path, doc_name)

        section_heading = doc.find_table_section(table)
        if section_heading:
            metadata.parent_titles = section_heading.get_parent_titles()
            metadata.title = section_heading.title
            metadata.title_level = section_heading.level

    def _bind_text_section(
        self,
        metadata: ChunkMetadata,
        doc: StructuredDoc,
    ) -> None:
        """文本分块绑定所属章节的目录层级

        如果 chunk 已有完整标题链（由 chunker 设置），仅补全缺失字段。
        否则通过 section_index 或 offset 查找所属章节绑定。
        """
        section = None

        # 2a: 通过 section_index 精确查找
        if metadata.section_index and doc.sections:
            for s in doc.sections:
                if s.section_id == metadata.section_index:
                    section = s
                    break

        # 2b: 通过 start_offset 查找所属章节
        if section is None and metadata.start_offset is not None and doc.sections:
            section = self._find_section_by_offset(metadata.start_offset, doc)

        if section is None:
            return

        heading = section.heading

        # 补全缺失的标题层级字段（不覆盖 chunker 已设置的值）
        if not metadata.title:
            metadata.title = heading.title
        if not metadata.title_level:
            metadata.title_level = heading.level
        if not metadata.title_path:
            metadata.title_path = heading.get_title_path()
        if not metadata.parent_titles:
            metadata.parent_titles = heading.get_parent_titles()

    @staticmethod
    def _find_section_by_offset(offset: int, doc: StructuredDoc) -> Optional[Any]:
        """通过字符偏移量查找所属章节"""
        best = None
        for s in doc.sections:
            if s.start_offset <= offset < s.end_offset:
                if best is None or (s.start_offset >= best.start_offset and s.end_offset <= best.end_offset):
                    best = s
        return best

    @staticmethod
    def _clean_title_path_prefix(metadata: ChunkMetadata, doc_name: str) -> None:
        """清理 title_path 中的文档名前缀"""
        if not metadata.title_path or not doc_name:
            return
        stripped = MetadataEnhancer._strip_doc_prefix(metadata.title_path, doc_name)
        metadata.title_path = stripped

    @staticmethod
    def _strip_doc_prefix(text: str, doc_name: str) -> str:
        """移除文档名前缀（如 '报告.docx > 第一章' → '第一章'）"""
        if not text or not doc_name:
            return text
        if text.startswith(doc_name):
            text = text[len(doc_name):].strip()
            if text.startswith(">"):
                text = text[1:].strip()
        return text

    def _validate_metadata(self, metadata: ChunkMetadata) -> bool:
        """校验元数据完整性"""
        if not metadata.document_id:
            return False
        if not metadata.document_name:
            return False
        if not metadata.chunk_id:
            return False
        if not metadata.content_type:
            return False
        return True


__all__ = ["MetadataEnhancer", "EnhanceContext"]