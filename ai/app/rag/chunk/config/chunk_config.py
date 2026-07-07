"""分块配置

配置来源优先级：
1. 初始化时传入的参数
2. 全局 settings.yaml 中的配置
3. 本文件定义的默认值

模块化设计：配置随 chunk 模块独立管理，便于测试和迭代

大文档处理策略：
- normal: 内存直接处理（文档较小）
- streaming: 流式处理+临时文件（文档较大，防止内存溢出）

多解析器支持：
- native: 内置解析器（兜底）
- mineru: MinerU高精度解析器
- docling: Docling企业级解析器
- auto: 自动选择（根据文档特征）
"""
from dataclasses import dataclass, field
from typing import Optional, Callable, Dict, Any


@dataclass
class ParserConfig:
    """解析器配置

    支持多解析器插件化：MinerU、Docling、内置解析器
    """
    type: str = "native"  # native/mineru/docling/auto

    # auto模式自动选择规则
    auto_select_rules: Dict[str, str] = field(default_factory=lambda: {
        "complex_tables": "mineru",   # 复杂表格 → MinerU
        "formulas": "mineru",          # 数学公式 → MinerU
        "scanned": "mineru",           # 扫描文档 → MinerU
        "multi_column": "mineru",      # 多栏布局 → MinerU
        "charts": "docling",           # 图表 → Docling
        "financial": "docling",        # 财报XBRL → Docling
        "patent": "docling",           # 专利文档 → Docling
        "default": "native",           # 默认 → 内置解析器
    })

    # MinerU 配置
    mineru_backend: str = "pipeline"   # pipeline/vlm-engine/hybrid-engine
    mineru_language: str = "ch"        # ch/en/...
    mineru_output_format: str = "markdown"  # markdown/json
    mineru_server_url: Optional[str] = None  # MinerU服务地址（可选）
    mineru_timeout: int = 600          # 请求超时（秒）

    # Docling 配置
    docling_pipeline: str = "standard"  # standard/vlm
    docling_ocr: bool = True
    docling_table_structure: bool = True
    docling_server_url: Optional[str] = None  # Docling服务地址（可选）
    docling_timeout: int = 600         # 请求超时（秒）

    # 降级配置
    enable_fallback: bool = True  # 解析失败时自动降级到native

    @classmethod
    def from_settings(cls) -> 'ParserConfig':
        """从 settings.yaml 加载配置"""
        try:
            from app.config_loader import load_parser_config
            parser_config = load_parser_config()

            if not parser_config:
                return cls()

            # 提取 MinerU 配置
            mineru = parser_config.get('mineru', {})
            docling = parser_config.get('docling', {})

            return cls(
                type=parser_config.get('type', 'native'),
                auto_select_rules=parser_config.get('auto_select_rules', cls().auto_select_rules),
                enable_fallback=parser_config.get('enable_fallback', True),
                # MinerU
                mineru_backend=mineru.get('backend', 'pipeline'),
                mineru_language=mineru.get('language', 'ch'),
                mineru_output_format=mineru.get('output_format', 'markdown'),
                mineru_server_url=mineru.get('server_url'),
                mineru_timeout=mineru.get('timeout', 600),
                # Docling
                docling_pipeline=docling.get('pipeline', 'standard'),
                docling_ocr=docling.get('ocr', True),
                docling_table_structure=docling.get('table_structure', True),
                docling_server_url=docling.get('server_url'),
                docling_timeout=docling.get('timeout', 600),
            )
        except Exception:
            return cls()


@dataclass
class TokenBasedConfig:
    """Token估算配置"""
    enabled: bool = True               # 启用Token估算
    max_tokens_per_chunk: int = 512    # 每块最大Token数
    chinese_ratio: float = 1.8         # 中文Token密度系数
    english_ratio: float = 1.0         # 英文Token密度系数

    @classmethod
    def from_settings(cls) -> 'TokenBasedConfig':
        """从 settings.yaml 加载配置"""
        try:
            from app.config_loader import load_chunker_config
            chunker_config = load_chunker_config()
            token_config = chunker_config.get('token_based', {})

            if not token_config:
                return cls()

            return cls(
                enabled=token_config.get('enabled', True),
                max_tokens_per_chunk=token_config.get('max_tokens_per_chunk', 512),
                chinese_ratio=token_config.get('chinese_ratio', 1.8),
                english_ratio=token_config.get('english_ratio', 1.0),
            )
        except Exception:
            return cls()


@dataclass
class SemanticTypeConfig:
    """语义类型检测配置"""
    enabled: bool = True               # 启用语义类型检测
    table_threshold: float = 0.3       # 表格占比阈值
    book_min_levels: int = 3           # 层级数阈值

    @classmethod
    def from_settings(cls) -> 'SemanticTypeConfig':
        """从 settings.yaml 加载配置"""
        try:
            from app.config_loader import load_chunker_config
            chunker_config = load_chunker_config()
            semantic_config = chunker_config.get('semantic_type', {})

            if not semantic_config:
                return cls()

            return cls(
                enabled=semantic_config.get('enabled', True),
                table_threshold=semantic_config.get('table_threshold', 0.3),
                book_min_levels=semantic_config.get('book_min_levels', 3),
            )
        except Exception:
            return cls()


@dataclass
class LargeDocumentConfig:
    """大文档处理配置"""
    enabled: bool = True
    threshold_pages: int = 200        # 超过此页数启用流式处理(PDF)
    threshold_elements: int = 500     # 超过此元素数启用流式处理(Word)
    batch_size: int = 50              # 流式处理批次大小
    max_external_file_mb: int = 50    # 外部解析器(MinerU/Docling)最大文件MB，超过此值跳过
    checkpoint_enabled: bool = True   # 启用断点续传
    checkpoint_dir: str = "./checkpoints"
    temp_dir: str = "./temp/chunks"

    @classmethod
    def from_settings(cls) -> 'LargeDocumentConfig':
        """从 settings.yaml 加载配置"""
        try:
            from app.config_loader import load_chunker_config
            chunker_config = load_chunker_config()
            large_doc_config = chunker_config.get('large_document', {})

            if not large_doc_config:
                return cls()

            return cls(
                enabled=large_doc_config.get('enabled', True),
                threshold_pages=large_doc_config.get('page_threshold_medium', 200),
                threshold_elements=large_doc_config.get('threshold_elements', 500),
                batch_size=large_doc_config.get('batch_size', 50),
                max_external_file_mb=large_doc_config.get('max_external_file_mb', 50),
                checkpoint_enabled=large_doc_config.get('checkpoint_enabled', True),
                checkpoint_dir=large_doc_config.get('checkpoint_dir', './checkpoints'),
                temp_dir=large_doc_config.get('temp_dir', './temp/chunks'),
            )
        except Exception:
            return cls()


@dataclass
class MemoryControlConfig:
    """内存控制配置"""
    max_memory_mb: int = 2048         # 最大内存使用MB
    gc_interval_batches: int = 5      # 每处理N个批次触发GC
    enable_monitoring: bool = True    # 启用内存监控

    @classmethod
    def from_settings(cls) -> 'MemoryControlConfig':
        """从 settings.yaml 加载配置"""
        try:
            from app.config_loader import load_chunker_config
            chunker_config = load_chunker_config()
            memory_config = chunker_config.get('memory_control', {})

            if not memory_config:
                return cls()

            return cls(
                max_memory_mb=memory_config.get('max_memory_mb', 2048),
                gc_interval_batches=memory_config.get('gc_interval_pages', 100) // 20,  # 转换为批次
                enable_monitoring=memory_config.get('enable_monitoring', True),
            )
        except Exception:
            return cls()


@dataclass
class TimeoutConfig:
    """超时配置"""
    per_page_seconds: float = 2.0     # 每页处理超时秒数
    max_total_seconds: int = 1800     # 最大总超时(30分钟)
    batch_timeout: int = 60           # 批次处理超时

    @classmethod
    def from_settings(cls) -> 'TimeoutConfig':
        """从 settings.yaml 加载配置"""
        try:
            from app.config_loader import load_chunker_config
            chunker_config = load_chunker_config()
            timeout_config = chunker_config.get('timeout_config', {})

            if not timeout_config:
                return cls()

            return cls(
                per_page_seconds=timeout_config.get('per_page_seconds', 2.0),
                max_total_seconds=timeout_config.get('max_total_seconds', 1800),
                batch_timeout=timeout_config.get('embedding_batch_timeout', 60),
            )
        except Exception:
            return cls()

    def get_timeout_for_pages(self, pages: int) -> int:
        """动态计算超时时间"""
        calculated = int(pages * self.per_page_seconds)
        return min(max(calculated, 60), self.max_total_seconds)


@dataclass
class ChunkConfig:
    """分块参数配置

    大文档处理：
    - large_document.threshold: 超过阈值启用流式处理
    - 策略: normal（内存处理） / streaming（流式处理）

    Token估算：
    - token_based.enabled: 启用Token估算替代字符数
    - token_based.max_tokens_per_chunk: 每块最大Token数

    多解析器支持：
    - parser.type: native/mineru/docling/auto
    - parser.enable_fallback: 解析失败自动降级
    """
    # 分块大小
    min_chunk_size: int = 800
    max_chunk_size: int = 2000
    target_chunk_size: int = 1200
    overlap_size: int = 200
    min_valid_chunk: int = 200

    # 表格分块
    table_row_overlap: int = 2
    table_max_rows_per_chunk: int = 50

    # 并行处理
    max_workers: int = 4
    timeout_seconds: int = 300

    # 降级配置
    enable_fallback: bool = True
    fallback_chunk_size: int = 1500

    # 监控
    enable_metrics: bool = True

    # 大文档处理配置
    large_document: LargeDocumentConfig = field(default_factory=LargeDocumentConfig)
    memory_control: MemoryControlConfig = field(default_factory=MemoryControlConfig)
    timeout_config: TimeoutConfig = field(default_factory=TimeoutConfig)

    # 新增：Token估算配置
    token_based: TokenBasedConfig = field(default_factory=TokenBasedConfig)

    # 新增：语义类型检测配置
    semantic_type: SemanticTypeConfig = field(default_factory=SemanticTypeConfig)

    # 新增：解析器配置
    parser: ParserConfig = field(default_factory=ParserConfig)

    @classmethod
    def from_dict(cls, data: dict) -> 'ChunkConfig':
        """从字典创建配置"""
        large_doc_data = data.get('large_document', {})
        memory_data = data.get('memory_control', {})
        timeout_data = data.get('timeout_config', {})
        token_data = data.get('token_based', {})
        semantic_data = data.get('semantic_type', {})
        parser_data = data.get('parser', {})

        return cls(
            **{k: v for k, v in data.items() if k not in ['large_document', 'memory_control', 'timeout_config', 'token_based', 'semantic_type', 'parser']},
            large_document=LargeDocumentConfig(**large_doc_data) if large_doc_data else LargeDocumentConfig(),
            memory_control=MemoryControlConfig(**memory_data) if memory_data else MemoryControlConfig(),
            timeout_config=TimeoutConfig(**timeout_data) if timeout_data else TimeoutConfig(),
            token_based=TokenBasedConfig(**token_data) if token_data else TokenBasedConfig(),
            semantic_type=SemanticTypeConfig(**semantic_data) if semantic_data else SemanticTypeConfig(),
            parser=ParserConfig(**parser_data) if parser_data else ParserConfig(),
        )

    @classmethod
    def from_settings(cls) -> 'ChunkConfig':
        """从 settings.yaml 加载完整配置

        整合所有子模块配置，统一从 settings.yaml 读取
        """
        try:
            from app.config_loader import load_chunker_config, load_parser_config

            chunker_config = load_chunker_config()
            parser_config = load_parser_config()

            # 构建完整配置
            return cls(
                # 分块大小
                min_chunk_size=800,
                max_chunk_size=2000,
                target_chunk_size=1200,
                overlap_size=200,
                min_valid_chunk=200,
                # 表格分块
                table_row_overlap=chunker_config.get('table_row_overlap', 2),
                table_max_rows_per_chunk=50,
                # 并行处理
                max_workers=chunker_config.get('parallel_batches', 4),
                timeout_seconds=chunker_config.get('timeout_config', {}).get('max_total_seconds', 300),
                # 降级配置
                enable_fallback=True,
                fallback_chunk_size=1500,
                # 监控
                enable_metrics=True,
                # 子模块配置（从 settings.yaml 加载）
                large_document=LargeDocumentConfig.from_settings(),
                memory_control=MemoryControlConfig.from_settings(),
                timeout_config=TimeoutConfig.from_settings(),
                token_based=TokenBasedConfig.from_settings(),
                semantic_type=SemanticTypeConfig.from_settings(),
                parser=ParserConfig.from_settings(),
            )
        except Exception:
            return cls()

    def needs_streaming(self, total_pages: int = 0, total_elements: int = 0) -> bool:
        """判断是否需要流式处理

        Args:
            total_pages: PDF页数
            total_elements: Word段落/表格等元素总数

        Returns:
            True表示需要流式处理
        """
        if not self.large_document.enabled:
            return False

        # PDF根据页数判断
        if total_pages > self.large_document.threshold_pages:
            return True

        # Word根据元素数判断
        if total_elements > self.large_document.threshold_elements:
            return True

        return False