"""RAG分块模块

核心组件：
- ChunkOrchestrator: 编排器（解析→分块→增强）
- ChunkConfig: 配置（Token估算、语义类型检测）

数据模型：
- StructuredDoc: 结构化文档
- Chunk: 分块结果
- SemanticDocumentType: 语义文档类型

工具：
- TokenEstimator: Token精确估算
- DocumentTypeDetector: 语义类型检测器

注意：解析器已独立到 rag/parser/ 目录
"""
from .models import *
from .orchestrator import ChunkOrchestrator
from .config.chunk_config import (
    ChunkConfig,
    ParserConfig,
    TokenBasedConfig,
    SemanticTypeConfig,
)
from .utils.token_estimator import TokenEstimator, estimate_tokens
from .utils.document_type_detector import DocumentTypeDetector, detect_document_type

__all__ = [
    # 核心组件
    "ChunkOrchestrator",
    "ChunkConfig",
    "ParserConfig",
    "TokenBasedConfig",
    "SemanticTypeConfig",
    # 数据模型
    "DocumentType",
    "SemanticDocumentType",
    "ParseStatus",
    "ContentType",
    "HeadingNode",
    "SectionIndex",
    "TableIndex",
    "ImageIndex",
    "EquationIndex",
    "StructuredDoc",
    "ChunkMetadata",
    "Chunk",
    "generate_chunk_id",
    # 工具
    "TokenEstimator",
    "estimate_tokens",
    "DocumentTypeDetector",
    "detect_document_type",
]