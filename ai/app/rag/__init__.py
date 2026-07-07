from app.rag.router import router
from app.rag.factory import rag_factory, RAGServiceFactory
from app.rag.service import rag_service, RAGService

# 结构化文档分块模块（从 chunk 子模块导入）
from app.rag.chunk.models import (
    StructuredDoc,
    HeadingNode,
    SectionIndex,
    Chunk,
    ChunkMetadata,
)
from app.rag.chunk.orchestrator import ChunkOrchestrator

# 解析器模块（从 parser 子模块导入）
from app.rag.parser import (
    BaseParser,
    ParserFactory,
    ExternalParserFactory,
    MinerUParser,
    DoclingParser,
    PDFParser,
    WordParser,
    ExcelParser,
    MarkdownParser,
    PPTParser,
    JSONParser,
    TextParser,
    RTFParser,
    ImageParser,
)

__all__ = [
    "router",
    "rag_factory",
    "RAGServiceFactory",
    "rag_service",
    "RAGService",
    # 结构化分块
    "StructuredDoc",
    "HeadingNode",
    "SectionIndex",
    "Chunk",
    "ChunkMetadata",
    "ChunkOrchestrator",
    # 解析器
    "BaseParser",
    "ParserFactory",
    "ExternalParserFactory",
    "MinerUParser",
    "DoclingParser",
    "PDFParser",
    "WordParser",
    "ExcelParser",
    "MarkdownParser",
    "PPTParser",
    "JSONParser",
    "TextParser",
    "RTFParser",
    "ImageParser",
]