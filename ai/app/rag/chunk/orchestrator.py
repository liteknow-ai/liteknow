"""编排层 - ChunkOrchestrator 核心调度中枢

大文档处理优化：
- 进度回调机制
- 动态超时配置
- 内存监控

多解析器支持：
- MinerU/Docling/Native 可选
- 自动切换 / 手动指定
- 解析失败自动降级

文档类型感知：
- 语义类型检测（QA/LAWS/PAPER/MANUAL等）
- 分块策略智能匹配

Token估算改进：
- Token数替代字符数
- 中英文混合精确估算
"""

import os
import time
import gc
from typing import List, Dict, Any, Optional, Callable
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
from loguru import logger

from .models import StructuredDoc, Chunk, DocumentType, ParseStatus, SemanticDocumentType
from ..parser.native.parser_factory import ParserFactory
from ..parser.external.external_parser_factory import ExternalParserFactory
from ..parser.native.base_parser import BaseParser
from .chunkers.chunker_factory import ChunkerFactory
from .metadata_enhancer import MetadataEnhancer
from .config.chunk_config import ChunkConfig
from .utils.token_estimator import TokenEstimator
from .utils.document_type_detector import DocumentTypeDetector


class ChunkOrchestrator:
    """分块编排器 - 核心调度中枢

    职责：
    1. 文档类型自动识别（文件格式 + 语义类型）
    2. 解析器路由（支持MinerU/Docling/Native）
    3. 分块策略选择（优先级匹配 + 语义感知）
    4. 全流程流水线调度
    5. 并行/超时/降级管控
    6. 进度追踪与回调
    7. Token精确估算替代字符数
    """

    def __init__(self, config: Optional[ChunkConfig] = None):
        # 如果没有传入配置，从 settings.yaml 加载
        if config is None:
            config = ChunkConfig.from_settings()
        self.config = config
        self.parser_factory = ParserFactory(config=self.config)
        self.external_parser_factory = ExternalParserFactory(config=self.config.parser)
        self.chunker_factory = ChunkerFactory()
        self.metadata_enhancer = MetadataEnhancer()
        self.type_detector = DocumentTypeDetector(
            table_threshold=self.config.semantic_type.table_threshold,
            book_min_levels=self.config.semantic_type.book_min_levels,
        )
        self.token_estimator = TokenEstimator()

    def process_document(
        self,
        file_path: str,
        base_metadata: Dict[str, Any],
        strategy_override: Optional[str] = None,
        parser_override: Optional[str] = None,
        progress_callback: Optional[Callable[[int, int, str], None]] = None,
    ) -> List[Chunk]:
        """处理单个文档

        Args:
            file_path: 文档文件路径
            base_metadata: 基础元数据（document_id, knowledge_base_id等）
            strategy_override: 手动指定分块策略（可选）
            parser_override: 手动指定解析器类型（native/mineru/docling/auto）（可选）
            progress_callback: 进度回调函数(current, total, message)

        Returns:
            标准化分块列表
        """
        start_time = time.time()

        try:
            # Step 1: 文档类型识别 (5%)
            doc_type = self._detect_document_type(file_path)
            logger.info(f"[Orchestrator] 文档类型: {doc_type.value}")
            if progress_callback:
                progress_callback(0, 100, f"识别文档类型: {doc_type.value}")

            # Step 2: 获取解析器（支持多解析器）(10%)
            parser_type = parser_override or self.config.parser.type
            parser = self.external_parser_factory.get_parser(
                parser_type=parser_type,
                doc_type=doc_type,
                config=self.config.parser,
            )
            logger.info(f"[Orchestrator] 解析器: {parser_type}")
            if progress_callback:
                progress_callback(5, 100, f"初始化解析器: {parser_type}")

            # Step 3: 解析文档（流式，输出StructuredDoc）(20%-60%)
            if progress_callback:
                progress_callback(10, 100, "开始解析文档")

            # 计算动态超时
            timeout = self.config.timeout_config.max_total_seconds

            # 使用解析器，auto模式支持多解析器尝试
            structured_doc = self._parse_with_fallback(
                parser=parser,
                parser_type=parser_type,
                doc_type=doc_type,
                file_path=file_path,
                base_metadata=base_metadata,
                progress_callback=progress_callback,
            )

            # 检查解析状态，失败则终止流程
            if structured_doc.parse_status != ParseStatus.SUCCESS:
                logger.error(f"[Orchestrator] 解析失败: {structured_doc.parse_status.value}")
                if progress_callback:
                    progress_callback(100, 100, f"解析失败: {structured_doc.full_content}")
                # 返回空列表，任务标记为失败
                return []

            logger.info(f"[Orchestrator] 解析状态: {structured_doc.parse_status.value}")
            logger.info(f"[Orchestrator] 结构: tables={len(structured_doc.tables)}, sections={len(structured_doc.sections)}")

            if progress_callback:
                progress_callback(60, 100, f"解析完成: {len(structured_doc.sections)}章节")

            # Step 4: 检测语义类型（用于分块策略选择）
            semantic_type = SemanticDocumentType.GENERAL
            if self.config.semantic_type.enabled:
                semantic_type = self.type_detector.detect(structured_doc.full_content[:2000])
                logger.info(f"[Orchestrator] 语义类型: {semantic_type.value}")
                if progress_callback:
                    progress_callback(62, 100, f"语义类型: {semantic_type.value}")

            # Step 5: 选择分块策略（支持组合分块 + 语义感知）(65%-75%)
            if progress_callback:
                progress_callback(65, 100, "开始分块处理")

            raw_chunks = []
            if strategy_override:
                chunker = self.chunker_factory.get_chunker_by_name(strategy_override)
                raw_chunks = chunker.chunk(structured_doc, self.config)
                logger.info(f"[Orchestrator] 手动策略: {chunker.__class__.__name__}")
            else:
                raw_chunks = self._apply_chunk_strategy(structured_doc, semantic_type)

            logger.info(f"[Orchestrator] 原始分块数: {len(raw_chunks)}")

            # Token估算统计
            if self.config.token_based.enabled:
                total_tokens = sum(self.token_estimator.estimate_tokens(c.content) for c in raw_chunks)
                avg_tokens = total_tokens / len(raw_chunks) if raw_chunks else 0
                logger.info(f"[Orchestrator] Token统计: total={total_tokens}, avg={avg_tokens:.1f}")

            if progress_callback:
                progress_callback(75, 100, f"分块完成: {len(raw_chunks)}块")

            # 内存释放
            if self.config.memory_control.enable_monitoring:
                gc.collect()

            # Step 6: 元数据增强 (75%-95%)
            if progress_callback:
                progress_callback(75, 100, "开始元数据增强")

            enhanced_chunks = self.metadata_enhancer.enhance(
                raw_chunks, structured_doc, base_metadata
            )
            logger.info(f"[Orchestrator] 增强后分块数: {len(enhanced_chunks)}")

            if progress_callback:
                progress_callback(95, 100, f"增强完成: {len(enhanced_chunks)}块")

            elapsed = time.time() - start_time
            logger.info(f"[Orchestrator] 处理完成，耗时: {elapsed:.2f}s")

            if progress_callback:
                progress_callback(100, 100, f"处理完成，耗时{elapsed:.2f}秒")

            return enhanced_chunks

        except Exception as e:
            logger.error(f"[Orchestrator] 处理异常: {e}")
            if progress_callback:
                progress_callback(100, 100, f"处理失败: {str(e)}")
            if self.config.enable_fallback:
                return self._fallback_process(file_path, base_metadata)
            raise

    def process_document_with_vector_insertion(
        self,
        file_path: str,
        base_metadata: Dict[str, Any],
        knowledge_base_id: str,
        vector_store: Any,
        strategy_override: Optional[str] = None,
        parser_override: Optional[str] = None,
        progress_callback: Optional[Callable[[int, int, str], None]] = None,
        batch_size: int = 100,
    ) -> Dict[str, Any]:
        """处理文档并增量插入向量 - 一站式处理

        Args:
            file_path: 文档文件路径
            base_metadata: 基础元数据
            knowledge_base_id: 知识库ID
            vector_store: 向量存储实例
            strategy_override: 手动指定分块策略
            parser_override: 手动指定解析器类型（native/mineru/docling/auto）
            progress_callback: 进度回调
            batch_size: 向量插入批次大小

        Returns:
            {"chunks_count": int, "inserted_count": int, "elapsed_seconds": float}
        """
        start_time = time.time()

        # Step 1-5: 处理文档获取分块
        def parse_progress(current, total, message):
            if progress_callback:
                # 解析进度占0-80%
                progress_callback(int(current * 0.8), 100, message)

        chunks = self.process_document(
            file_path=file_path,
            base_metadata=base_metadata,
            strategy_override=strategy_override,
            parser_override=parser_override,
            progress_callback=parse_progress,
        )

        if not chunks:
            return {"chunks_count": 0, "inserted_count": 0, "elapsed_seconds": 0}

        # Step 6: 转换为向量插入格式
        chunks_data = [
            {
                "content": chunk.content,
                "chunk_index": chunk.chunk_index,
                "chunk_id": chunk.chunk_id,
                "metadata": chunk.metadata.__dict__ if hasattr(chunk.metadata, '__dict__') else chunk.metadata,
            }
            for chunk in chunks
        ]

        if progress_callback:
            progress_callback(80, 100, "开始向量插入")

        # Step 7: 增量插入向量
        def insert_progress(inserted, total):
            if progress_callback:
                # 向量插入进度占80-100%
                progress_callback(80 + int(inserted / total * 20), 100, f"向量插入: {inserted}/{total}")

        insert_result = vector_store.insert_vectors_incremental(
            knowledge_base_id=knowledge_base_id,
            chunks=chunks_data,
            batch_size=batch_size,
            progress_callback=insert_progress,
        )

        elapsed = time.time() - start_time

        if progress_callback:
            progress_callback(100, 100, f"全部完成，耗时{elapsed:.2f}秒")

        return {
            "chunks_count": len(chunks),
            "inserted_count": insert_result.get("inserted_count", 0),
            "elapsed_seconds": elapsed,
        }

    def _parse_with_fallback(
        self,
        parser: "BaseParser",
        parser_type: str,
        doc_type: DocumentType,
        file_path: str,
        base_metadata: Dict[str, Any],
        progress_callback: Optional[Callable[[int, int, str], None]] = None,
    ) -> StructuredDoc:
        """解析文档，支持多解析器尝试和降级

        auto模式：
        1. MinerU失败 → 尝试Docling
        2. Docling失败 → 尝试Native
        3. 全失败 → 返回失败状态

        Args:
            parser: 初始解析器
            parser_type: 解析器类型（auto/native/mineru/docling）
            doc_type: 文档类型
            file_path: 文件路径
            base_metadata: 基础元数据
            progress_callback: 进度回调

        Returns:
            StructuredDoc
        """
        # 大文件检测——外部解析器(MinerU/Docling)非流式，大文档极慢，直接跳过
        # 阈值: 50MB以上跳过外部解析器（一个50MB PDF 在Docling下需~13分钟）
        max_external_file_mb = self.config.large_document.max_external_file_mb
        file_size_mb = 0
        skip_external = False
        try:
            file_size_mb = os.path.getsize(file_path) / (1024 * 1024)
            if file_size_mb > max_external_file_mb:
                skip_external = True
                logger.warning(f"[Orchestrator] 文件较大({file_size_mb:.1f}MB)，跳过外部解析器，直接使用内置解析器")
        except OSError:
            pass

        # 定义解析器尝试顺序
        if parser_type == "auto":
            # auto模式：按优先级尝试
            parser_order = []
            if not skip_external and self.external_parser_factory._mineru_available:
                parser_order.append(("mineru", "MinerU高精度解析器"))
            if not skip_external and self.external_parser_factory._docling_available:
                parser_order.append(("docling", "Docling企业级解析器"))
            parser_order.append(("native", "内置解析器"))
        else:
            # 指定模式：只尝试指定的，失败后降级到native
            if parser_type != "native" and skip_external:
                logger.warning(f"[Orchestrator] 指定解析器 '{parser_type}' 因文件过大({file_size_mb:.1f}MB)被跳过")
                parser_order = [("native", "内置解析器(大文件降级)")]
            else:
                parser_order = [(parser_type, f"{parser_type}解析器")]
                if self.config.parser.enable_fallback and parser_type != "native":
                    parser_order.append(("native", "内置解析器"))

        # 尝试每个解析器
        for idx, (p_type, p_name) in enumerate(parser_order):
            logger.info(f"[Orchestrator] 尝试解析器 [{idx+1}/{len(parser_order)}]: {p_name}")

            try:
                # 获取解析器
                current_parser = self.external_parser_factory.get_parser(
                    parser_type=p_type,
                    doc_type=doc_type,
                    config=self.config.parser,
                )

                # 解析文档
                result = current_parser.parse(
                    file_path,
                    base_metadata,
                    progress_callback=lambda c, t, m: progress_callback(10 + int(c / t * 50), 100, m) if progress_callback else None
                )

                # 成功则返回
                if result.parse_status == ParseStatus.SUCCESS:
                    logger.info(f"[Orchestrator] 解析成功: {p_name}")
                    return result

                # 失败则记录，继续尝试下一个
                logger.warning(f"[Orchestrator] {p_name}解析失败: {result.parse_status.value}")
                if idx < len(parser_order) - 1:
                    logger.info(f"[Orchestrator] 降级尝试下一个解析器...")

            except Exception as e:
                logger.error(f"[Orchestrator] {p_name}解析异常: {e}")
                if idx < len(parser_order) - 1:
                    logger.info(f"[Orchestrator] 异常，降级尝试下一个解析器...")

        # 全部失败
        logger.error(f"[Orchestrator] 所有解析器尝试失败")
        return StructuredDoc(
            document_type=doc_type,
            parse_status=ParseStatus.FAILED,
            headings=[],
            sections=[],
            tables=[],
            images=[],
            equations=[],
            metadata={"error": "所有解析器尝试失败", **(base_metadata or {})},
            file_path=file_path,
            full_content="解析失败：所有解析器均无法处理此文档",
        )

    def _apply_chunk_strategy(
        self,
        structured_doc: StructuredDoc,
        semantic_type: SemanticDocumentType = SemanticDocumentType.GENERAL,
    ) -> List[Chunk]:
        """应用分块策略（支持组合分块 + 语义感知）

        语义类型优先级：
        1. QA → qa_chunker（QA对提取）
        2. LAWS → structured_hierarchy（保持法条完整性）
        3. PAPER → structured_hierarchy（论文结构保留）
        4. MANUAL → step_chunker（步骤序列分块）
        5. TABLE → table_atomic（表格原子分块）
        6. BOOK → structured_hierarchy（章节分块）

        技术文档策略匹配：
        1. Excel/CSV纯表格 → TableAtomicChunker（完全匹配）
        2. PPT → SlidePageChunker（完全匹配）
        3. Word/PDF/Markdown混合文档 → StructuredHierarchyChunker（表格纳入章节）
        4. 无结构文档 → ParagraphChunker/SemanticChunker兜底

        设计文档核心规则：
        - 章节内文本、内嵌表格整体联动不分隔
        - 小表格纳入所属章节，不单独成块
        - 仅超大表格才需要行重叠分片
        """
        chunks = []
        doc_type = structured_doc.document_type

        # 语义类型策略映射
        # 关键修复：有章节结构的文档优先使用 structured_hierarchy 保持顺序
        SEMANTIC_STRATEGY_MAP = {
            SemanticDocumentType.QA: "paragraph",           # QA对暂用paragraph（后续可添加qa_chunker）
            SemanticDocumentType.LAWS: "structured_hierarchy",
            SemanticDocumentType.PAPER: "structured_hierarchy",
            SemanticDocumentType.MANUAL: "structured_hierarchy",  # 手册有章节结构，使用structured_hierarchy保持顺序
            SemanticDocumentType.TABLE: "table_atomic",
            SemanticDocumentType.BOOK: "structured_hierarchy",
            SemanticDocumentType.GENERAL: None,              # 按文件类型自动匹配
        }

        # 语义类型有指定策略时优先使用
        semantic_strategy = SEMANTIC_STRATEGY_MAP.get(semantic_type)
        if semantic_strategy and semantic_type != SemanticDocumentType.GENERAL:
            try:
                chunker = self.chunker_factory.get_chunker_by_name(semantic_strategy)
                chunks = chunker.chunk(structured_doc, self.config)
                logger.info(f"[Orchestrator] 语义策略: {semantic_type.value} → {semantic_strategy}, 分块数={len(chunks)}")
                return chunks
            except Exception as e:
                logger.warning(f"[Orchestrator] 语义策略失败: {e}, 降级到文件类型匹配")

        # 文件类型策略匹配
        # 纯表格文档（Excel/CSV）
        if doc_type in [DocumentType.EXCEL, DocumentType.CSV]:
            chunker = self.chunker_factory.get_chunker_by_name("table_atomic")
            chunks = chunker.chunk(structured_doc, self.config)
            logger.info(f"[Orchestrator] Excel/CSV策略: table_atomic, 分块数={len(chunks)}")
            return chunks

        # PPT文档
        if doc_type == DocumentType.PPT:
            chunker = self.chunker_factory.get_chunker_by_name("slide_page")
            chunks = chunker.chunk(structured_doc, self.config)
            logger.info(f"[Orchestrator] PPT策略: slide_page, 分块数={len(chunks)}")
            return chunks

        # 混合文档（Word/PDF/Markdown）- 使用结构化层级分块器（表格纳入章节）
        if doc_type in [DocumentType.WORD, DocumentType.PDF, DocumentType.MARKDOWN]:
            # 优先使用结构化层级分块（已包含表格）
            if len(structured_doc.sections) > 0:
                hierarchy_chunker = self.chunker_factory.get_chunker_by_name("structured_hierarchy")
                chunks = hierarchy_chunker.chunk(structured_doc, self.config)
                logger.info(f"[Orchestrator] Word/PDF策略: structured_hierarchy, 分块数={len(chunks)}")
                return chunks

            # 有表格但无章节（表格为主）
            if len(structured_doc.tables) > 0:
                table_chunker = self.chunker_factory.get_chunker_by_name("table_atomic")
                chunks = table_chunker.chunk(structured_doc, self.config)
                logger.info(f"[Orchestrator] Word/PDF表格策略: table_atomic, 分块数={len(chunks)}")
                return chunks

            # 无表格无章节时，使用兜底策略
            paragraph_chunker = self.chunker_factory.get_chunker_by_name("paragraph")
            chunks = paragraph_chunker.chunk(structured_doc, self.config)
            logger.info(f"[Orchestrator] 混合文档-兜底分块: {len(chunks)}块")
            return chunks

        # 其他文档类型（TEXT/JSON等）
        chunker = self.chunker_factory.get_chunker(structured_doc)
        chunks = chunker.chunk(structured_doc, self.config)
        logger.info(f"[Orchestrator] 默认策略: {chunker.name}, 分块数={len(chunks)}")
        return chunks

    def process_documents_parallel(
        self,
        file_paths: List[str],
        base_metadata: Dict[str, Any],
        max_workers: int = 4,
        timeout: int = 300,
    ) -> Dict[str, List[Chunk]]:
        """并行处理多个文档"""
        results = {}

        with ThreadPoolExecutor(max_workers=max_workers) as executor:
            futures = {
                executor.submit(self.process_document, fp, base_metadata): fp
                for fp in file_paths
            }

            for future in futures:
                file_path = futures[future]
                try:
                    chunks = future.result(timeout=timeout)
                    results[file_path] = chunks
                except Exception as e:
                    logger.error(f"[Orchestrator] 文档处理失败: {file_path}, {e}")
                    results[file_path] = []

        return results

    def _detect_document_type(self, file_path: str) -> DocumentType:
        """自动识别文档类型"""
        ext = os.path.splitext(file_path)[1].lower()

        type_map = {
            '.pdf': DocumentType.PDF,
            '.docx': DocumentType.WORD,
            '.doc': DocumentType.WORD,
            '.xlsx': DocumentType.EXCEL,
            '.xls': DocumentType.EXCEL,
            '.csv': DocumentType.CSV,
            '.pptx': DocumentType.PPT,
            '.ppt': DocumentType.PPT,
            '.md': DocumentType.MARKDOWN,
            '.markdown': DocumentType.MARKDOWN,
            '.txt': DocumentType.TEXT,
            '.json': DocumentType.JSON,
            '.rtf': DocumentType.RTF,
            '.png': DocumentType.IMAGE,  # 新增图片类型
            '.jpg': DocumentType.IMAGE,
            '.jpeg': DocumentType.IMAGE,
            '.gif': DocumentType.IMAGE,
            '.bmp': DocumentType.IMAGE,
        }

        return type_map.get(ext, DocumentType.TEXT)

    def _fallback_process(
        self,
        file_path: str,
        base_metadata: Dict[str, Any],
    ) -> List[Chunk]:
        """降级兜底处理"""
        logger.warning("[Orchestrator] 触发降级兜底")

        parser = self.parser_factory.get_parser(DocumentType.TEXT)
        structured_doc = parser.parse(file_path, base_metadata)

        chunker = self.chunker_factory.get_chunker_by_name("paragraph")
        raw_chunks = chunker.chunk(structured_doc, self.config)

        return self.metadata_enhancer.enhance(raw_chunks, structured_doc, base_metadata)


__all__ = ["ChunkOrchestrator"]