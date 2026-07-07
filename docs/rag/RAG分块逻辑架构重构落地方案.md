# RAG分块逻辑架构重构落地方案（生产级）

> 本文档基于《RAG分块逻辑架构重构技术文档》输出具体的工程落地方案，
> 包含代码结构、文件组织、关键类设计、实施步骤。
> 
> **设计原则：直接替换，不保留旧代码，无需兼容**

---

## 一、架构分层设计

### 1.1 文件结构规划

```
ai-service/app/rag/
├── chunk/                          # 分块模块（新建目录）
│   ├── __init__.py
│   ├── orchestrator.py              # 编排层：ChunkOrchestrator
│   ├── models.py                    # 数据模型：StructuredDoc, Chunk
│   ├── metadata_enhancer.py         # 元数据增强层
│   ├── markdown_formatter.py        # Markdown标准化渲染
│   ├── parsers/                     # 解析层
│   │   ├── __init__.py
│   │   ├── base_parser.py           # 解析器基类
│   │   ├── parser_factory.py        # 解析器工厂
│   │   ├── excel_parser.py          # Excel/CSV解析器
│   │   ├── word_parser.py           # Word解析器
│   │   ├── pdf_parser.py            # PDF解析器
│   │   ├── markdown_parser.py       # Markdown解析器
│   │   ├── ppt_parser.py            # PPT解析器
│   │   ├── text_parser.py           # 纯文本解析器
│   │   └── json_parser.py           # JSON解析器
│   ├── chunkers/                    # 分块层
│   │   ├── __init__.py
│   │   ├── base_chunker.py          # 分块器基类
│   │   ├── chunker_factory.py       # 分块器工厂
│   │   ├── table_atomic_chunker.py  # 表格原子分块器
│   │   ├── slide_page_chunker.py    # PPT页面分块器
│   │   ├── structured_hierarchy_chunker.py  # 结构化层级分块器
│   │   ├── paragraph_chunker.py     # 段落兜底分块器
│   │   ├── semantic_chunker.py      # 语义智能分块器
│   ├── config/                      # 配置
│   │   ├── __init__.py
│   │   ├── chunk_config.py          # 分块参数配置
│   │   └── strategy_config.py       # 策略匹配配置
│   └── utils/                       # 工具
│       ├── __init__.py
│       ├── cross_page_handler.py    # 跨页内容处理
│       ├── table_merge.py           # 表格合并
│       └── formula_image_handler.py # 公式/图片处理
│
├── router.py                        # 接入层（直接使用新架构）
├── vector_store.py                  # 向量存储（保留）
├── generator.py                     # 内容生成（保留）
│
└── [删除旧文件]
    ├── chunker.py                   # 删除
    ├── structured_chunker.py        # 删除
    ├── structured_processor.py      # 删除
    ├── document_parser.py           # 删除
    ├── structured_models.py         # 删除
    ├── structured_builder.py        # 删除
    └── factory.py                   # 删除
```

### 1.2 删除旧文件清单

| 文件 | 删除状态 | 说明 |
|------|----------|------|
| `chunker.py` | ✅ 已删除 | 旧分块逻辑，已被 chunk/ 替代 |
| `structured_chunker.py` | ✅ 已删除 | 旧结构化分块，已被新架构替代 |
| `structured_processor.py` | ✅ 已删除 | 旧处理器，已被新解析器替代 |
| `structured_models.py` | ✅ 已删除 | 旧数据模型，已被 models.py 替代 |
| `structured_builder.py` | ✅ 已删除 | 旧构建器，已废弃 |
| `document_parser.py` | ⚠️ 保留 | 非分块逻辑，用于router.py获取原始文本和表格 |
| `factory.py` | ⚠️ 保留 | 非分块逻辑，用于router.py获取LLM引擎 |

---

## 二、核心数据模型设计

### 2.1 StructuredDoc（结构化文档中间模型）

**文件**: `chunk/models.py`

核心设计：
- **流式解析**：仅存结构索引，不缓存大文本，防止OOM
- **位置索引**：记录章节、表格、图片、公式的位置信息
- **二次加载**：分块层根据索引按需加载对应区域内容

```python
@dataclass
class StructuredDoc:
    """结构化文档中间模型
    
    核心：仅存结构索引，不存储大文本，流式解析防OOM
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
    
    def get_section_by_offset(self, offset: int) -> Optional[SectionIndex]:
        """根据偏移查找所属章节"""
        ...
    
    def find_table_section(self, table: TableIndex) -> Optional[HeadingNode]:
        """查找表格所属章节标题"""
        ...
    
    def build_table_title_path(self, table: TableIndex) -> str:
        """构建表格完整标题路径"""
        ...
```

### 2.2 Chunk（输出分块模型）

**文件**: `chunk/models.py`

```python
@dataclass
class ChunkMetadata:
    """标准化元数据 - 对标飞书知识库"""
    # 基础标识
    document_id: str
    document_name: str
    knowledge_base_id: str
    chunk_id: str
    chunk_index: int
    
    # 层级上下文（核心）
    title: str                        # 当前标题
    title_level: int                  # 标题层级
    title_path: str                   # 完整标题链路径
    parent_titles: str                # 父级标题链
    
    # 内容属性
    content_type: str                 # section/table/slide/text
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
    
    # 位置信息
    page_number: Optional[int] = None
    page_numbers: Optional[List[int]] = None
    start_offset: Optional[int] = None
    end_offset: Optional[int] = None
```

---

## 三、编排层设计

### 3.1 ChunkOrchestrator（核心调度中枢）

**文件**: `chunk/orchestrator.py`

职责：
1. 文档类型自动识别
2. 解析器路由
3. 分块策略选择（优先级匹配）
4. 全流程流水线调度
5. 并行/超时/降级管控

```python
class ChunkOrchestrator:
    """分块编排器 - 核心调度中枢"""
    
    def process_document(
        self,
        file_path: str,
        base_metadata: Dict[str, Any],
        strategy_override: Optional[str] = None,
    ) -> List[Chunk]:
        """处理单个文档
        
        流程：
        1. 文档类型识别
        2. 解析器获取 → 输出 StructuredDoc
        3. 分块器匹配 → 输出原始 Chunk
        4. 元数据增强 → 输出标准化 Chunk
        """
        ...
    
    def process_documents_parallel(
        self,
        file_paths: List[str],
        base_metadata: Dict[str, Any],
        max_workers: int = 4,
    ) -> Dict[str, List[Chunk]]:
        """并行处理多个文档"""
        ...
```

---

## 四、解析层设计

### 4.1 解析器基类

**文件**: `chunk/parsers/base_parser.py`

```python
class BaseParser(ABC):
    """解析器基类
    
    核心约束：
    - 流式解析，不缓存大文本
    - 仅输出结构索引（位置、层级、标记）
    - 原始文本解析后即时释放
    """
    
    @abstractmethod
    def parse(self, file_path: str) -> StructuredDoc:
        """解析文档，输出结构化索引"""
        pass
```

### 4.2 解析器矩阵

| 解析器 | 文件 | 核心能力 |
|--------|------|----------|
| ExcelParser | `excel_parser.py` | Sheet结构、表格索引、行数统计 |
| WordParser | `word_parser.py` | 标题树、章节段落、内嵌表格、图片公式 |
| PDFParser | `pdf_parser.py` | 页码标题、跨页表格、图片公式、位置偏移 |
| MarkdownParser | `markdown_parser.py` | 标题层级、段落结构 |
| PPTParser | `ppt_parser.py` | 幻灯片页面、页面表格图片 |
| TextParser | `text_parser.py` | 纯文本兜底、段落分割 |
| JSONParser | `json_parser.py` | JSON结构解析 |

---

## 五、分块层设计

### 5.1 分块器优先级匹配

**文件**: `chunk/chunkers/chunker_factory.py`

策略匹配优先级（强互斥、唯一命中）：

| 优先级 | 分块器 | 匹配条件 |
|--------|--------|----------|
| 1 | TableAtomicChunker | 存在表格索引 |
| 2 | SlidePageChunker | PPT文档独占 |
| 3 | StructuredHierarchyChunker | 存在标题层级 |
| 4 | ParagraphChunker | 无结构纯文本 |
| 5 | SemanticChunker | 语义优化兜底 |

```python
class ChunkerFactory:
    def get_chunker(self, structured_doc: StructuredDoc) -> BaseChunker:
        """根据文档特征自动匹配分块器"""
        for chunker in self._instances:  # 按优先级排序
            if chunker.should_apply(structured_doc):
                return chunker
        
        return self._instances[-1]  # 兜底：ParagraphChunker
```

### 5.2 TableAtomicChunker（最高优先级）

**文件**: `chunk/chunkers/table_atomic_chunker.py`

核心规则：
- 表格为不可切割的原子语义单元
- 每块必须携带完整表头
- 超大表格采用行重叠分片
- 绑定所属章节标题路径

```python
class TableAtomicChunker(BaseChunker):
    priority = 1
    
    def should_apply(self, doc: StructuredDoc) -> bool:
        return len(doc.tables) > 0
    
    def chunk(self, doc: StructuredDoc, config: ChunkConfig) -> List[Chunk]:
        """表格原子分块"""
        for table in doc.tables:
            # 二次加载表格内容
            content = self._load_table_content(doc.file_path, table)
            
            # 绑定章节标题
            title_path = doc.build_table_title_path(table)
            
            # 生成分块
            ...
```

### 5.3 StructuredHierarchyChunker（通用主策略）

**文件**: `chunk/chunkers/structured_hierarchy_chunker.py`

核心规则：
- 先保层级、再控长度
- 以章节边界为第一切割依据
- 章节内表格、图片、公式整体打包
- 超长章节在语义断点重叠分片

```python
class StructuredHierarchyChunker(BaseChunker):
    priority = 3
    
    def should_apply(self, doc: StructuredDoc) -> bool:
        return len(doc.headings) > 0
    
    def chunk(self, doc: StructuredDoc, config: ChunkConfig) -> List[Chunk]:
        """结构化层级分块"""
        for section in doc.sections:
            # 二次加载章节内容
            content = self._load_section_content(doc.file_path, section)
            
            # 继承标题链
            title_path = section.heading.get_title_path()
            parent_titles = section.heading.get_parent_titles()
            
            # 内嵌表格绑定
            tables = doc.get_table_by_section(section.section_id)
            
            # 生成Markdown内容
            md_content = MarkdownFormatter.format_section(section, content, tables)
            
            # 超长分片
            if len(md_content) > config.max_chunk_size:
                sub_chunks = self._split_long_section(...)
            else:
                chunk = self._make_section_chunk(...)
```

---

## 六、元数据增强层

**文件**: `chunk/metadata_enhancer.py`

核心能力：
1. 全局生成唯一 chunk_id
2. 继承标题链、父级标题
3. 表格绑定章节标题
4. 位置信息补全
5. 完整性校验

```python
class MetadataEnhancer:
    def enhance(
        self,
        chunks: List[Chunk],
        doc: StructuredDoc,
        base_metadata: Dict[str, Any],
    ) -> List[Chunk]:
        """增强分块元数据"""
        for chunk in chunks:
            # 合并基础元数据
            # 补全标题继承
            # 表格绑定章节
            # 生成唯一ID
            # 校验完整性
            ...
```

---

## 七、接入层改造

**文件**: `router.py`（直接使用新架构）

```python
from app.rag.chunk.orchestrator import ChunkOrchestrator
from app.rag.chunk.config.chunk_config import ChunkConfig

orchestrator = ChunkOrchestrator(ChunkConfig())

@router.post("/parse-with-tables")
async def parse_document_with_tables(file: UploadFile):
    """文档解析+分块接口"""
    
    # 直接使用新架构
    chunks = orchestrator.process_document(
        temp_file_path,
        {
            "document_id": temp_file_id,
            "document_name": file.filename,
        }
    )
    
    return {
        "chunks": [c.to_dict() for c in chunks],
        "total": len(chunks),
    }
```

---

## 八、配置中心

**文件**: `chunk/config/chunk_config.py`

```python
@dataclass
class ChunkConfig:
    """分块参数配置"""
    # 分块大小
    min_chunk_size: int = 800
    max_chunk_size: int = 2000
    target_chunk_size: int = 1200
    overlap_size: int = 200
    
    # 表格分块
    table_row_overlap: int = 2
    table_max_rows_per_chunk: int = 50
    
    # 并行处理
    max_workers: int = 4
    timeout_seconds: int = 300
    
    # 降级
    enable_fallback: bool = True
```

---

## 九、实施步骤

### Phase 1：基础设施（第1周）

| 任务 | 文件 |
|------|------|
| 创建目录结构 | `chunk/` |
| 数据模型定义 | `chunk/models.py` |
| 基类定义 | `parsers/base_parser.py`, `chunkers/base_chunker.py` |
| 配置中心 | `chunk/config/chunk_config.py` |
| 编排层骨架 | `chunk/orchestrator.py` |

### Phase 2：核心解析器（第2周）

| 任务 | 文件 |
|------|------|
| Excel/CSV解析器 | `parsers/excel_parser.py` |
| Word解析器 | `parsers/word_parser.py` |
| PDF解析器 | `parsers/pdf_parser.py` |
| Markdown解析器 | `parsers/markdown_parser.py` |
| 解析器工厂 | `parsers/parser_factory.py` |

### Phase 3：核心分块器（第3周）

| 任务 | 文件 |
|------|------|
| 表格原子分块器 | `chunkers/table_atomic_chunker.py` |
| PPT页面分块器 | `chunkers/slide_page_chunker.py` |
| 结构化层级分块器 | `chunkers/structured_hierarchy_chunker.py` |
| 段落兜底分块器 | `chunkers/paragraph_chunker.py` |
| 分块器工厂 | `chunkers/chunker_factory.py` |
| 元数据增强 | `metadata_enhancer.py` |

### Phase 4：替换上线（第4周）

| 任务 | 说明 |
|------|------|
| 接入层改造 | router.py 直接使用新架构 |
| 删除旧文件 | 删除7个旧文件 |
| 单元测试 | 各模块测试用例 |
| 集成测试 | 全流程测试 |
| 性能优化 | 并行处理、流式解析 |

---

## 十、删除旧文件操作

```bash
# 删除旧架构文件（仅删除分块相关）
rm ai-service/app/rag/chunker.py
rm ai-service/app/rag/structured_chunker.py
rm ai-service/app/rag/structured_processor.py
rm ai-service/app/rag/structured_models.py
rm ai-service/app/rag/structured_builder.py

# 注意：以下文件保留（非分块逻辑）
# - document_parser.py: 用于router.py获取原始文本和表格
# - factory.py: 用于router.py获取LLM推理引擎
```

---

## 十一、验证指标

| 指标 | 目标 |
|------|------|
| 表格问答准确率 | 提升40% |
| 检索召回率 | 提升30% |
| 大文档处理成功率 | 100% |
| 处理耗时 | <30s/100页 |
| 内存占用 | <500MB |

---

## 十二、核心收益

| 维度 | 收益 |
|------|------|
| 架构 | 五层解耦，迭代成本降低70% |
| 效果 | 表格绑定章节，标题链完整继承 |
| 生产 | 流式解析防OOM，并行处理提效 |
| 扩展 | 策略可插拔，新增能力无需改动核心 |