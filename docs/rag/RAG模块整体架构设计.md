# LiteKnow RAG 模块整体架构设计

> 版本: v1.0 | 日期: 2026-06-10 | 状态: 设计文档

---

## 1. 架构总览

LiteKnow RAG 模块采用**五层分层解耦 + 双模式统一架构**设计，核心设计理念：

- **核心统一**：智能分块、元数据增强、质量校验、混合检索、全链路量化——所有模式共享
- **四项差异**：向量底座（Chroma/Milvus）、模型规格（7B/14B+BGE-M3）、重排能力（无/bge-reranker-v2）、并发加速（Ollama/vLLM）

### 1.1 五层分层架构

```
┌──────────────────────────────────────────────────────────────────┐
│                    接入层 ChunkAPIHandler                        │
│  API路由 · 参数校验 · 文档类型检测 · 配置下发                     │
│  前台3项可配: 切片策略 / 切片大小(1500) / 重叠(200)              │
├──────────────────────────────────────────────────────────────────┤
│                    编排层 ChunkOrchestrator                      │
│  6步流水线调度 · 解析器选择 · Fallback降级链                     │
│  CheckpointManager断点续传 · 并行处理                            │
├──────────────────────────────────────────────────────────────────┤
│                  解析层 DocumentParserFactory                     │
│  Native/MinerU/Docling/Auto · 三级Fallback降级链                 │
│  流式解析 + 二次加载(仅存结构索引防OOM)                           │
├──────────────────────────────────────────────────────────────────┤
│                    分块层 ChunkerFactory                         │
│  5级优先级策略匹配:                                              │
│  TableAtomic(p1) > SlidePage(p2) > Hierarchy(p3)                │
│  > Paragraph(p4) > Semantic(p5)                                  │
├──────────────────────────────────────────────────────────────────┤
│                  元数据增强层 MetadataEnhancer                    │
│  标准化元数据规范(对标飞书) · 层级上下文 · 表格/PPT专属           │
│  跨页合并 · Markdown标准化转换                                   │
└──────────────────────────────────────────────────────────────────┘
         │                              │
    ┌────┴─────┐                  ┌──────┴──────┐
    │ 轻量化模式 │                  │  企业级模式  │
    │  Chroma   │                  │  Milvus     │
    │  BGE-Large│                  │  BGE-M3     │
    │  Ollama   │                  │  vLLM       │
    │  Qwen2-7B │                  │  Qwen2-14B  │
    │  AWQ 4-bit│                  │  GPTQ 8-bit │
    │  无Rerank │                  │  Reranker-v2│
    └──────────┘                  └─────────────┘
```

### 1.2 双模式部署差异对照

| 差异维度 | 轻量化模式 | 企业级模式 |
|---------|-----------|-----------|
| **向量底座** | Chroma (嵌入式) | Milvus (分布式) |
| **Embedding** | BGE-Large-ZH (326MB) | BGE-M3 (568MB) |
| **LLM** | Qwen2-7B | Qwen2-14B |
| **推理加速** | Ollama | vLLM |
| **量化方案** | AWQ 4-bit | GPTQ 8-bit |
| **Reranker** | 无 | bge-reranker-v2 |
| **适用场景** | 低配/个人部署 | 企业级高并发 |

> **关键约束**：以上四项是唯一合法的差异化清单，其余所有能力（分块策略、元数据规范、检索融合、质量校验等）必须完全统一。

---

## 2. 全链路数据流向

### 2.1 数据流全景

```
文档输入 → 类型检测 → 解析器选择
    │
    ▼
┌─ 解析层 ─────────────────────────────────────────────┐
│  Primary(MinerU/Docling) → Secondary(备选) → Native  │
│  输出: StructuredDoc 中间模型                         │
│  {document_type, headings, sections, tables,          │
│   images, equations, metadata}                        │
│  流式解析: 仅存结构索引(防OOM), 分块层按需加载内容     │
└──────────────────────────────────────────────────────┘
    │
    ▼
┌─ 分块层 ─────────────────────────────────────────────┐
│  5级优先级策略匹配:                                    │
│  TableAtomic(p1) → SlidePage(p2) → Hierarchy(p3)    │
│  → Paragraph(p4) → Semantic(p5)                     │
│                                                       │
│  分块参数: MIN=800 / TARGET=1500 / MAX=2000          │
│  OVERLAP=200 · 边界优先: 章节>段落>列表>句子          │
│                                                       │
│  跨页处理:                                            │
│  · 表格: 跨页合并 + 表头继承                          │
│  · 图片/公式: 跨页续接                                │
│  · 段落: 跨页续接                                     │
│                                                       │
│  输出: Chunk = {content, chunk_id, metadata,          │
│         content_type}                                  │
└──────────────────────────────────────────────────────┘
    │
    ▼
┌─ 元数据增强层 ──────────────────────────────────────┐
│  标准化元数据规范(对标飞书知识库):                      │
│  · 基础标识: doc_id, chunk_id, chunk_index            │
│  · 层级上下文: heading_path, section_title, level      │
│  · 内容属性: content_type, char_count, token_count     │
│  · 表格专属: table_row_start/end, table_header        │
│  · PPT专属: slide_number, slide_title                  │
│  · 位置信息: page_number, bounding_box                │
│                                                       │
│  Markdown标准化转换:                                   │
│  · 目录层级 → MD标题  · 表格 → MD表格                  │
│  · 图片 → MD图片语法   · 公式 → LaTeX                  │
└──────────────────────────────────────────────────────┘
    │
    ▼
┌─ 向量化 ────────────────────────────────────────────┐
│  轻量化: BGE-Large-ZH (326MB)                         │
│  企业级: BGE-M3 (568MB)                               │
└──────────────────────────────────────────────────────┘
    │
    ▼
┌─ 检索层 ────────────────────────────────────────────┐
│  混合检索 + RRF 融合:                                 │
│                                                       │
│  ┌──────────┐  ┌──────────┐                          │
│  │ 向量检索  │  │ BM25检索  │                          │
│  └────┬─────┘  └────┬─────┘                          │
│       └──────┬───────┘                                │
│              ▼                                        │
│       RRF 倒数排名融合 (k=60)                         │
│       RRF_score = Σ 1/(rank + k)                      │
│              │                                        │
│       ┌──────┴───────┐                                │
│       │   Rerank     │  ← 仅企业级思考模式启用         │
│       │ bge-reranker │                                │
│       └──────┬───────┘                                │
│              ▼                                        │
│         LLM 生成                                      │
└──────────────────────────────────────────────────────┘
```

### 2.2 StructuredDoc 中间模型

```python
@dataclass
class StructuredDoc:
    file_path: str
    document_type: str          # excel/word/pdf/ppt/md/txt/json
    parse_status: str           # success/partial/failed
    headings: List[HeadingNode]  # 标题层级树
    sections: List[SectionBlock] # 章节块
    tables: List[TableBlock]     # 表格(含跨页合并)
    images: List[ImageBlock]     # 图片
    equations: List[EquationBlock] # 公式
    metadata: Dict[str, Any]    # 源文档元信息
```

**关键设计**：轻量结构索引，不缓存大文本。解析层仅存结构索引（防OOM），分块层按需加载内容。

### 2.3 Chunk 输出模型

```python
@dataclass
class Chunk:
    content: str                # 分块内容(标准化Markdown)
    chunk_id: str               # 唯一标识
    metadata: ChunkMetadata     # 标准化元数据
    content_type: str           # text/table/image/equation/mixed

@dataclass
class ChunkMetadata:
    # 基础标识
    doc_id: str
    chunk_id: str
    chunk_index: int
    # 层级上下文
    heading_path: List[str]
    section_title: str
    level: int
    # 内容属性
    content_type: str
    char_count: int
    token_count: int
    # 表格专属
    table_row_start: Optional[int]
    table_row_end: Optional[int]
    table_header: Optional[List[str]]
    # PPT专属
    slide_number: Optional[int]
    slide_title: Optional[str]
    # 位置信息
    page_number: Optional[int]
    bounding_box: Optional[Dict]
```

---

## 3. 分块处理 6 步流水线

### 3.1 流水线步骤

```
Step 1: 文档类型检测
  → Excel/Word/PDF/PPT/MD/TXT/JSON
  │
  ▼
Step 2: 解析器选择
  → Auto模式: 根据文档特征自动分流 MinerU/Docling/Native
  │
  ▼
Step 3: 解析(含 Fallback)
  → Primary(MinerU/Docling) → Secondary(备选) → Native(基础兜底)
  → 输出 StructuredDoc 中间模型(仅存结构索引防OOM)
  │
  ▼
Step 4: 语义类型检测
  → 检测文档是否含表格/图片/公式/层级结构
  → 决定分块策略优先级匹配
  │
  ▼
Step 5: 智能分块
  → 5级优先级策略匹配:
     TableAtomic(p1) → 含表格? → 表格原子分块
     SlidePage(p2)   → PPT? → 幻灯片页分块
     Hierarchy(p3)   → 有层级? → 结构层级分块
     Paragraph(p4)   → 普通文档 → 段落分块
     Semantic(p5)    → 无格式脏文档 → 语义兜底分块
  → 跨页处理: 表格合并+表头继承 / 图片公式续接 / 段落续接
  │
  ▼
Step 6: 元数据增强
  → 基础标识 · 层级上下文 · 内容属性 · 表格/PPT专属 · 位置信息
  → Markdown标准化转换
```

### 3.2 CheckpointManager 断点续传

每步完成后持久化状态，异常后从断点恢复：

```
Step 1 ──✓── Checkpoint ──✓── Step 2 ──✓── Checkpoint ──✓── Step 3 ...
                                              │
                                              └── 异常后从此恢复
```

### 3.3 多解析器架构

| 解析器 | 擅长场景 | 定位 |
|-------|---------|------|
| **MinerU** | 扫描件/公式/跨页表格/多栏/国产化 | Primary (PDF优先) |
| **Docling** | 多格式/RAG集成/图表/轻量部署 | Primary (多格式优先) |
| **Native** | 基础格式解析 | 兜底 (Fallback链末端) |
| **Auto** | 根据文档特征自动分流 | 智能选择模式 |

**三级降级链**: Primary → Secondary → Native

---

## 4. 双模式智能体检索流程

### 4.1 非思考模式 (快速)

```
用户 Query
    │
    ▼
Query Embedding (BGE-Large-ZH / BGE-M3)
    │
    ├──→ 向量检索 ──┐
    │                ├──→ RRF 快速融合 (k=60)
    └──→ BM25检索 ──┘          │
                                ▼
                          Top-K 结果
                                │
                                ▼
                        LLM 生成回答
                                │
                                ▼
                        输出结果 + 来源引用
```

**特点**: 单Query → 向量+BM25两路召回 → RRF直接融合 → 生成。低延迟，适合快速问答。

### 4.2 思考模式 (深度)

```
用户 Query
    │
    ▼
多 Query 扩展 & Embedding (BGE-M3)
    │
    ├──→ 向量检索 ──┐
    │                ├──→ RRF 粗排 (k=60)
    └──→ BM25检索 ──┘          │
                                ▼
                        Rerank 精排 (bge-reranker-v2)
                                │
                                ▼
                        精排 Top-K 结果
                                │
                                ▼
                        LLM 生成回答
                                │
                                ▼
                        输出结果 + 来源引用
```

**特点**: 多Query扩展 → 向量+BM25两路召回 → RRF粗排 → Rerank精排 → 生成。高精度，适合复杂推理场景。

### 4.3 RRF 融合算法

```python
def reciprocal_rank_fusion(ranked_lists: List[List[str]], k: int = 60) -> Dict[str, float]:
    """RRF 倒数排名融合"""
    rrf_scores = {}
    for ranking in ranked_lists:
        for rank, doc_id in enumerate(ranking, start=1):
            rrf_scores[doc_id] = rrf_scores.get(doc_id, 0) + 1.0 / (rank + k)
    return dict(sorted(rrf_scores.items(), key=lambda x: x[1], reverse=True))
```

**参数**: k=60 (默认值，平衡高低排名文档的权重)

---

## 5. 分块策略详细规格

### 5.1 五级优先级策略匹配

| 优先级 | 策略 | 适用场景 | 核心逻辑 |
|-------|------|---------|---------|
| p1 | TableAtomicChunker | 含表格的文档 | 表格原子化：整表为一个chunk，跨页表格合并+表头继承 |
| p2 | SlidePageChunker | PPT演示文档 | 按幻灯片页分块，保留每页完整性 |
| p3 | StructuredHierarchyChunker | 有层级结构的文档 | HeadingNode树结构分块，按章节边界切分 |
| p4 | ParagraphPlainChunker | 普通格式文档 | 段落分块，边界优先：章节>段落>列表>句子 |
| p5 | SemanticSmartChunker | 无格式脏文档(约1%) | 语义分割：句子向量化+相似度聚类，仅兜底使用 |

### 5.2 分块参数配置

#### 前台可配 (3项)

| 参数 | 默认值 | 说明 |
|------|-------|------|
| 切片策略 | 智能分割 | 前台可选：智能分割/自定义 |
| 切片大小 | 1500 | TARGET chunk size (字符数) |
| 重叠大小 | 200 | OVERLAP size (字符数) |

#### 后台强制固化

| 参数 | 值 | 说明 |
|------|---|------|
| 表头全局保留 | 开启 | 表格chunk始终保留表头 |
| 结构智能分流 | 开启 | 自动识别表格/层级/图片 |
| 行级重叠 | 开启 | 表格分块时保留行级overlap |
| 行不截断 | 开启 | 表格行不可在中间截断 |
| 脏数据校验 | 开启 | 过滤空内容/乱码chunk |
| MIN chunk size | 800 | 最小chunk阈值 |
| MAX chunk size | 2000 | 最大chunk阈值 |

#### 废弃配置

- ~~固定长度切块~~ → 替换为智能分割
- ~~500字符小切片~~ → 最小800字符

### 5.3 跨页内容处理

| 内容类型 | 处理方案 |
|---------|---------|
| 跨页表格 | 合并为完整表格 + 表头继承(每页续接表头) |
| 跨页图片 | 图片续接，标注页码范围 |
| 跨页公式 | 公式续接，保持完整性 |
| 跨页段落 | 段落续接，overlap覆盖跨页断裂 |

### 5.4 全格式 Markdown 标准化转换

| 源格式 | 转换规则 |
|-------|---------|
| Excel/CSV | 每行→MD表格行，首行加粗为表头 |
| Word | 目录层级→MD标题，表格→MD表格，图片→MD图片语法 |
| PDF | 文本→MD段落，公式→LaTeX，表格→MD表格 |
| PPT | 每页→二级标题，文本→段落，图片→MD图片语法 |
| Markdown | 保持原格式，规范化标题层级 |
| TXT | 按空行分段→MD段落 |
| JSON | 解析结构→MD层级展示 |

---

## 6. 生产级工程能力

### 6.1 可观测监控

- **全链路日志**: 每步骤耗时、成功率、异常详情
- **指标采集**: 解析成功率、分块耗时分布、chunk质量分布
- **告警规则**: 解析失败率 > 5% 告警、Fallback触发率 > 20% 告警

### 6.2 异常降级

```
解析层降级:  Primary → Secondary → Native (三级Fallback)
分块层降级:  Hierarchy → Paragraph → Semantic (策略降级)
检索层降级:  Rerank精排 → RRF直接融合 (跳过Rerank)
```

### 6.3 并行处理

- 多文档并行: `process_documents_parallel()` 批量处理
- 文档内并行: 大文档分section并行解析
- 向量化并行: chunk批量embedding

### 6.4 全链路量化

| 模式 | LLM量化 | Embedding | 适用场景 |
|------|--------|-----------|---------|
| 轻量化 | AWQ 4-bit (Qwen2-7B) | BGE-Large-ZH | 低配/个人部署 |
| 企业级 | GPTQ 8-bit (Qwen2-14B) | BGE-M3 | 企业级高并发 |

---

## 7. 代码结构

```
ai-service/app/rag/chunk/
├── orchestrator.py          # ChunkOrchestrator 核心调度中枢
├── models.py                # StructuredDoc / Chunk / ChunkMetadata 数据模型
├── metadata_enhancer.py     # MetadataEnhancer 元数据增强
├── markdown_formatter.py    # Markdown标准化转换
├── parsers/                 # 解析器目录
│   ├── __init__.py
│   ├── factory.py           # DocumentParserFactory
│   ├── excel_parser.py
│   ├── word_parser.py
│   ├── pdf_parser.py
│   ├── markdown_parser.py
│   ├── ppt_parser.py
│   ├── text_parser.py
│   └── json_parser.py
├── chunkers/                 # 分块器目录
│   ├── __init__.py
│   ├── factory.py           # ChunkerFactory (优先级匹配)
│   ├── table_atomic.py      # p1 TableAtomicChunker
│   ├── slide_page.py        # p2 SlidePageChunker
│   ├── hierarchy.py         # p3 StructuredHierarchyChunker
│   ├── paragraph.py         # p4 ParagraphPlainChunker
│   └── semantic.py          # p5 SemanticSmartChunker
├── config/                   # 配置目录
│   ├── __init__.py
│   └── chunk_config.py     # ChunkConfig 配置参数
└── utils/                    # 工具目录
    ├── __init__.py
    ├── checkpoint.py        # CheckpointManager 断点续传
    ├── cross_page.py        # 跨页内容处理
    └── quality.py           # 质量校验
```

---

## 8. RAGflow 对标与能力矩阵

### 8.1 已实现能力

| 能力 | LiteKnow实现 | RAGflow对标 |
|------|-------------|------------|
| 文档类型感知分块 | 5级优先级策略 | 对标 |
| 层级树分块 | HeadingNode + HierarchyChunker | 对标 |
| 多解析器架构 | MinerU/Docling/Native + Fallback | 超越(有降级链) |
| 流程编排+断点续传 | CheckpointManager | 超越 |
| 混合检索 | 向量+BM25+RRF | 对标 |

### 8.2 待实现路线

| 优先级 | 能力 | 说明 |
|-------|------|------|
| P0 | Token估算(tiktoken) | 激活token_count精确计算 |
| P1 | 专用文档类型分块器 | LawsChunker/PaperChunker/QAChunker |
| P2 | 布局识别增强 | 增强扫描件/多栏文档解析 |
| P2 | OCR增强 | PaddleOCR集成 |
| P3 | RAPTOR聚类分块 | 长文档层次化摘要 |
| P3 | GraphRAG知识图谱 | 图谱增强检索 |

### 8.3 LiteKnow 独特优势

1. **企业级检索流水线**: 混合检索 + RRF融合 + Rerank精排
2. **断点续传**: CheckpointManager 保证大文档处理可靠性
3. **多解析器自动Fallback**: 三级降级链保证解析成功率
4. **双模式统一架构**: 一套代码适配轻量化/企业级两种部署

---

## 9. 实施计划

### Phase 1: 核心分块管道 (2周)
- ChunkOrchestrator 调度中枢
- StructuredDoc / Chunk 数据模型
- DocumentParserFactory + 基础解析器
- ChunkerFactory + 5级分块器

### Phase 2: 元数据增强 & 检索 (2周)
- MetadataEnhancer 元数据增强
- Markdown标准化转换
- 跨页内容处理
- 混合检索 + RRF融合

### Phase 3: 双模式适配 & 量化 (1周)
- 轻量化模式适配 (Chroma + Ollama + 7B)
- 企业级模式适配 (Milvus + vLLM + 14B + Reranker)
- 全链路量化 (AWQ/GPTQ)

### Phase 4: 生产加固 (1周)
- CheckpointManager 断点续传
- 全链路日志 & 监控
- 异常降级 & 质量校验
- 性能优化 & 压测

---

> 本文档基于以下设计文档整合生成:
> - RAG统一架构双模式方案（核心统一+四项差异）
> - RAG分块逻辑架构重构技术文档（生产级·对标飞书知识库）
> - RAG分块逻辑架构重构落地方案
> - RAG全链路技术选型对比文档（生产落地版）
> - RRF（倒数排名融合）技术详细落地方案
> - 企业级RAG知识库分块配置精简&增补最终方案
> - 结构化文档分块方案（参考飞书，保留原结构）
> - 语义分割：原理、适用场景、生产级保留必要性分析
> - RAGflow架构分析与借鉴方案
> - MinerU与Docling选择指南
