"""RAG分块核心数据模型

五层架构核心数据流转：
接入层 → 编排层 → 解析层 → 分块层 → 元数据增强层

核心设计原则：
1. 流式解析：StructuredDoc仅存结构索引，不缓存大文本，防止OOM
2. 元数据标准化：所有分块携带完整标题链、位置信息
3. 策略可插拔：分块器按优先级自动匹配
"""

from dataclasses import dataclass, field
from typing import List, Dict, Any, Optional
from enum import Enum
import hashlib


class DocumentType(Enum):
    """文档类型枚举 - 文件格式"""
    PDF = "pdf"
    WORD = "word"
    EXCEL = "excel"
    CSV = "csv"
    PPT = "ppt"
    MARKDOWN = "markdown"
    TEXT = "text"
    JSON = "json"
    RTF = "rtf"
    IMAGE = "image"  # 新增图片类型


class SemanticDocumentType(Enum):
    """语义文档类型 - 用于分块策略选择

    根据文档内容特征识别，而非文件格式

    类型识别特征：
    - QA: Q: xxx A: xxx 格式
    - LAWS: 第X章/条/节 编号
    - PAPER: Abstract/摘要/Keywords
    - MANUAL: 步骤/操作指南
    - TABLE: 大量表格数据
    - BOOK: 章节层级清晰
    - GENERAL: 无明显特征，兜底
    """
    GENERAL = "general"      # 通用文档
    QA = "qa"               # QA问答格式
    LAWS = "laws"           # 法律法规（章节层级）
    PAPER = "paper"         # 学术论文（摘要/关键词）
    MANUAL = "manual"       # 操作手册（步骤）
    TABLE = "table"         # 表格为主文档
    BOOK = "book"           # 书籍（层级清晰）


class ParseStatus(Enum):
    """解析状态"""
    SUCCESS = "success"
    PARTIAL = "partial"
    FALLBACK = "fallback"
    FAILED = "failed"


class ContentType(Enum):
    """内容类型"""
    SECTION = "section"
    TABLE = "table"
    IMAGE = "image"
    EQUATION = "equation"
    LIST = "list"
    CODE = "code"
    TEXT = "text"
    SLIDE = "slide"


@dataclass
class HeadingNode:
    """标题节点 - 支持层级树结构"""
    level: int
    title: str
    raw_title: str
    position: int
    page_number: Optional[int] = None
    children: List['HeadingNode'] = field(default_factory=list)
    parent: Optional['HeadingNode'] = None

    def add_child(self, child: 'HeadingNode'):
        self.children.append(child)
        child.parent = self

    def get_title_chain(self) -> List['HeadingNode']:
        """获取完整标题链（从根到当前）"""
        chain = []
        current = self
        while current:
            chain.insert(0, current)
            current = current.parent
        return chain

    def get_title_path(self) -> str:
        """获取标题路径字符串（不含文档名）"""
        chain = self.get_title_chain()
        # 排除根标题（level 0，即文档名本身）
        titles = [h.title for h in chain if h.level > 0]
        return " > ".join(titles)

    def get_parent_titles(self) -> str:
        """获取父级标题链（不含当前标题，含文档名）"""
        chain = self.get_title_chain()
        if len(chain) > 1:
            # 包含所有父级（含level 0文档名）
            parent_titles = [h.title for h in chain[:-1]]
            return " > ".join(parent_titles)
        return ""


@dataclass
class SectionIndex:
    """章节索引（轻量结构标记，不存储完整内容）"""
    section_id: str
    heading: HeadingNode
    start_offset: int
    end_offset: int
    page_number: Optional[int] = None
    has_table: bool = False
    has_image: bool = False
    has_equation: bool = False


@dataclass
class TableIndex:
    """表格索引"""
    table_id: str
    table_type: str  # standalone/embedded/cross_page
    header: str
    start_offset: int
    end_offset: int
    page_numbers: List[int] = field(default_factory=list)
    section_id: Optional[str] = None
    row_count: int = 0
    is_cross_page: bool = False
    caption: Optional[str] = None
    footnote: Optional[str] = None
    sheet_name: Optional[str] = None
    table_index: int = 0
    # 存储表格内容（用于分块）
    rows_data: List[List[str]] = field(default_factory=list)


@dataclass
class ImageIndex:
    """图片索引（占位标记）"""
    image_id: str
    start_offset: int
    end_offset: int
    page_number: Optional[int] = None
    section_id: Optional[str] = None
    caption: Optional[str] = None
    image_path: Optional[str] = None


@dataclass
class EquationIndex:
    """公式索引"""
    equation_id: str
    equation_type: str  # inline/block
    start_offset: int
    end_offset: int
    page_number: Optional[int] = None
    section_id: Optional[str] = None
    latex_content: Optional[str] = None


@dataclass
class StructuredDoc:
    """结构化文档中间模型

    核心：仅存结构索引，不存储大文本，流式解析防OOM

    注意：full_content仅在解析阶段临时存储，分块完成后应释放，
    分块层应根据sections/tables的位置索引二次按需加载对应区域内容
    """
    document_type: DocumentType
    parse_status: ParseStatus
    file_path: Optional[str] = None  # 用于分块层二次加载
    headings: List[HeadingNode] = field(default_factory=list)
    sections: List[SectionIndex] = field(default_factory=list)
    tables: List[TableIndex] = field(default_factory=list)
    images: List[ImageIndex] = field(default_factory=list)
    equations: List[EquationIndex] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)
    # 注意：full_content仅在解析阶段临时存储，大文档应考虑释放
    full_content: str = ""
    # 是否为CSV文件标识
    is_csv: bool = False

    def get_section_by_offset(self, offset: int) -> Optional[SectionIndex]:
        for section in self.sections:
            if section.start_offset <= offset <= section.end_offset:
                return section
        return None

    def get_table_by_section(self, section_id: str) -> List[TableIndex]:
        return [t for t in self.tables if t.section_id == section_id]

    def find_table_section(self, table: TableIndex) -> Optional[HeadingNode]:
        if table.section_id:
            for section in self.sections:
                if section.section_id == table.section_id:
                    return section.heading
        if table.start_offset:
            section = self.get_section_by_offset(table.start_offset)
            if section:
                return section.heading
        return None

    def build_table_title_path(self, table: TableIndex) -> str:
        section_heading = self.find_table_section(table)
        doc_name = self.metadata.get("document_name", "")
        table_name = table.caption or table.sheet_name or f"表格{table.table_index + 1}"

        if section_heading:
            parent_path = section_heading.get_title_path()
            return f"{parent_path} > {table_name}"
        return f"{doc_name} > {table_name}" if doc_name else table_name


@dataclass
class ChunkMetadata:
    """标准化元数据"""
    # 基础标识
    document_id: str = ""
    document_name: str = ""
    document_title: str = ""  # 文档标题（从第一个一级标题或文档名提取）
    knowledge_base_id: str = ""
    chunk_id: str = ""
    chunk_index: int = 0

    # 层级上下文
    title: str = ""
    title_level: int = 0
    title_path: str = ""
    parent_titles: str = ""

    # 内容属性
    content_type: str = "text"
    is_table_chunk: bool = False
    content_length: int = 0

    # 表格专属
    table_name: Optional[str] = None
    sheet_name: Optional[str] = None
    table_index: Optional[int] = None
    row_count: Optional[int] = None
    is_cross_page_table: bool = False

    # PPT专属
    ppt_page_no: Optional[int] = None
    slide_title: Optional[str] = None
    ppt_total_page: Optional[int] = None

    # 位置信息
    page_number: Optional[int] = None
    page_numbers: Optional[List[int]] = None
    section_index: Optional[str] = None
    start_offset: Optional[int] = None
    end_offset: Optional[int] = None

    # 图片/公式
    has_image: bool = False
    has_equation: bool = False
    has_table: bool = False  # 标记所属章节是否包含表格
    image_ids: List[str] = field(default_factory=list)
    equation_ids: List[str] = field(default_factory=list)

    # 关键信息提取（用于检索增强）
    metadata_extra: Dict[str, Any] = field(default_factory=dict)
    # JSON字符串版本（用于向量数据库存储，Chroma不支持dict类型）
    metadata_extra_json: str = ""


@dataclass
class Chunk:
    """标准化分块输出"""
    content: str
    content_raw: Optional[str] = None
    chunk_id: str = ""
    chunk_index: int = 0
    metadata: ChunkMetadata = field(default_factory=ChunkMetadata)
    tables: List[Dict] = field(default_factory=list)
    images: List[Dict] = field(default_factory=list)
    equations: List[Dict] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "content": self.content,
            "chunk_id": self.chunk_id,
            "chunk_index": self.chunk_index,
            "metadata": {
                "document_id": self.metadata.document_id,
                "document_name": self.metadata.document_name,
                "document_title": self.metadata.document_title,
                "knowledge_base_id": self.metadata.knowledge_base_id,
                "title": self.metadata.title,
                "title_level": self.metadata.title_level,
                "title_path": self.metadata.title_path,
                "parent_titles": self.metadata.parent_titles,
                "content_type": self.metadata.content_type,
                "is_table_chunk": self.metadata.is_table_chunk,
                "content_length": self.metadata.content_length,
                "page_number": self.metadata.page_number,
                "table_name": self.metadata.table_name,
                "sheet_name": self.metadata.sheet_name,
            }
        }


def generate_chunk_id(document_id: str, chunk_index: int, content: str) -> str:
    content_hash = hashlib.md5(content.encode()).hexdigest()[:8]
    return f"{document_id}-chunk-{chunk_index:03d}-{content_hash}"


__all__ = [
    "DocumentType", "SemanticDocumentType", "ParseStatus", "ContentType",
    "HeadingNode", "SectionIndex", "TableIndex", "ImageIndex", "EquationIndex",
    "StructuredDoc", "ChunkMetadata", "Chunk",
    "generate_chunk_id",
]