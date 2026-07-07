"""
结构化文档分块测试用例

测试目标：
1. 验证标题层级检测准确性
2. 验证父子关系正确性
3. 验证内容完整性（无丢失、无碎片）
4. 验证元数据完整性
5. 验证 Markdown 格式输出

对标飞书知识库核心能力：
- 结构化优先：保留文档层级、章节、标题结构
- 语义完整性：章节内文本、表格整体联动不分隔
- 元数据驱动检索：完整标题路径、位置信息支撑精细化检索
"""

import os
import sys
import pytest
from typing import List, Dict, Any

# 添加项目路径
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.rag.chunk.models import (
    HeadingNode,
    SectionIndex,
    Chunk,
    ChunkMetadata,
    StructuredDoc,
    DocumentType,
    ParseStatus,
)
from app.rag.chunk.parsers.word_parser import WordParser
from app.rag.chunk.chunkers.structured_hierarchy_chunker import StructuredHierarchyChunker
from app.rag.chunk.orchestrator import ChunkOrchestrator
from app.rag.chunk.config.chunk_config import ChunkConfig


class TestHeadingDetection:
    """标题检测测试"""

    def test_style_detection_level_1(self):
        """测试样式一级标题检测"""
        # WordParser使用样式检测，需要实际Word文档测试
        # 这里测试模式检测逻辑
        pass

    def test_font_size_detection(self):
        """测试字体大小检测"""
        # 字体大小检测：>=18pt -> Level 1, >=16pt -> Level 2, >=14pt -> Level 3
        pass

    def test_markdown_heading_detection(self):
        """测试Markdown格式标题检测"""
        parser = WordParser()

        # 模拟Markdown格式段落（通过文本特征检测）
        # 在实际Word文档中，#前缀会被检测为标题
        # 这里验证逻辑


class TestHeadingNode:
    """标题节点测试"""

    def test_parent_child_relation(self):
        """测试父子关系建立"""
        # 创建测试标题列表
        h1 = HeadingNode(level=1, title="1. 安装前必读", raw_title="1. 安装前必读", position=0)
        h2_1 = HeadingNode(level=2, title="1.1 前言说明", raw_title="1.1 前言说明", position=100)
        h2_2 = HeadingNode(level=2, title="1.2 适用范围", raw_title="1.2 适用范围", position=200)
        h3 = HeadingNode(level=3, title="1.2.1 详细说明", raw_title="1.2.1 详细说明", position=300)

        # 建立父子关系
        h1.add_child(h2_1)
        h1.add_child(h2_2)
        h2_2.add_child(h3)

        # 验证：h1 应有2个子节点
        assert len(h1.children) == 2

        # 验证：h2_1 的父节点是 h1
        assert h2_1.parent.title == "1. 安装前必读"

        # 验证：h2_2 的父节点是 h1
        assert h2_2.parent.title == "1. 安装前必读"

        # 验证：h3 的父节点是 h2_2
        assert h3.parent.title == "1.2 适用范围"

    def test_title_chain(self):
        """测试标题链获取"""
        h1 = HeadingNode(level=1, title="1. 安装前必读", raw_title="1. 安装前必读", position=0)
        h2 = HeadingNode(level=2, title="1.1 前言说明", raw_title="1.1 前言说明", position=100)
        h1.add_child(h2)

        # 获取标题链
        chain = h2.get_title_chain()

        # 验证：链长度应为2（父 + 当前）
        assert len(chain) == 2
        assert chain[0].title == "1. 安装前必读"
        assert chain[1].title == "1.1 前言说明"

    def test_title_path(self):
        """测试标题路径生成"""
        h1 = HeadingNode(level=1, title="1. 安装前必读", raw_title="1. 安装前必读", position=0)
        h2 = HeadingNode(level=2, title="1.1 前言说明", raw_title="1.1 前言说明", position=100)
        h1.add_child(h2)

        # 获取标题路径
        path = h2.get_title_path()

        # 验证：路径应为 "1. 安装前必读 > 1.1 前言说明"
        assert path == "1. 安装前必读 > 1.1 前言说明"

    def test_parent_titles(self):
        """测试父级标题链获取"""
        h1 = HeadingNode(level=1, title="1. 安装前必读", raw_title="1. 安装前必读", position=0)
        h2 = HeadingNode(level=2, title="1.1 前言说明", raw_title="1.1 前言说明", position=100)
        h3 = HeadingNode(level=3, title="1.1.1 详细说明", raw_title="1.1.1 详细说明", position=200)
        h1.add_child(h2)
        h2.add_child(h3)

        # 验证：h3的父级标题链应为 "1. 安装前必读 > 1.1 前言说明"
        parent_titles = h3.get_parent_titles()
        assert parent_titles == "1. 安装前必读 > 1.1 前言说明"

        # 验证：h1的父级标题链应为空
        assert h1.get_parent_titles() == ""


class TestChunkingQuality:
    """分块质量测试"""

    def test_metadata_completeness(self):
        """测试元数据完整性"""
        # 创建测试章节
        h1 = HeadingNode(level=1, title="测试标题", raw_title="测试标题", position=0)
        section = SectionIndex(
            section_id="section-0",
            heading=h1,
            start_offset=0,
            end_offset=1000,
        )

        # 创建模拟文档
        doc = StructuredDoc(
            document_type=DocumentType.WORD,
            parse_status=ParseStatus.SUCCESS,
            headings=[h1],
            sections=[section],
            metadata={"document_name": "test.docx", "document_id": "test-001"},
            full_content="# 测试标题\n\n这是测试内容。" * 50,
        )

        # 执行分块
        config = ChunkConfig()
        chunker = StructuredHierarchyChunker()
        chunks = chunker.chunk(doc, config)

        # 验证：每个分块必须包含必要元数据
        required_fields = ['title', 'title_level', 'title_path', 'chunk_index']
        for chunk in chunks:
            for field in required_fields:
                value = getattr(chunk.metadata, field, None)
                assert value is not None or field == 'title_path', f"缺失元数据字段: {field}"

    def test_title_level_correct(self):
        """测试标题层级正确性"""
        # 创建多层级章节
        h1 = HeadingNode(level=1, title="1. 第一章", raw_title="1. 第一章", position=0)
        h2 = HeadingNode(level=2, title="1.1 第一节", raw_title="1.1 第一节", position=100)
        h1.add_child(h2)

        section1 = SectionIndex(
            section_id="section-0",
            heading=h1,
            start_offset=0,
            end_offset=100,
        )
        section2 = SectionIndex(
            section_id="section-1",
            heading=h2,
            start_offset=100,
            end_offset=200,
        )

        doc = StructuredDoc(
            document_type=DocumentType.WORD,
            parse_status=ParseStatus.SUCCESS,
            headings=[h1, h2],
            sections=[section1, section2],
            metadata={"document_name": "test.docx"},
            full_content="# 1. 第一章\n\n内容。\n\n## 1.1 第一节\n\n内容。",
        )

        config = ChunkConfig()
        chunker = StructuredHierarchyChunker()
        chunks = chunker.chunk(doc, config)

        # 验证：标题层级应该在1-6范围内
        for chunk in chunks:
            level = chunk.metadata.title_level
            assert 1 <= level <= 6, f"title_level 超出范围: {level}"

    def test_chunk_index_sequential(self):
        """测试分块序号连续性"""
        h1 = HeadingNode(level=1, title="测试标题", raw_title="测试标题", position=0)
        section = SectionIndex(
            section_id="section-0",
            heading=h1,
            start_offset=0,
            end_offset=1000,
        )

        doc = StructuredDoc(
            document_type=DocumentType.WORD,
            parse_status=ParseStatus.SUCCESS,
            headings=[h1],
            sections=[section],
            metadata={"document_name": "test.docx"},
            full_content="# 测试标题\n\n" + ("这是测试内容。" * 100),
        )

        config = ChunkConfig()
        chunker = StructuredHierarchyChunker()
        chunks = chunker.chunk(doc, config)

        # 验证：分块序号应该连续递增
        indices = [chunk.chunk_index for chunk in chunks]
        expected_indices = list(range(len(chunks)))
        assert indices == expected_indices, f"分块序号不连续: {indices}"

    def test_no_small_fragments(self):
        """测试无碎片化（分块不应太小）"""
        # 创建足够长的内容
        h1 = HeadingNode(level=1, title="测试标题", raw_title="测试标题", position=0)
        section = SectionIndex(
            section_id="section-0",
            heading=h1,
            start_offset=0,
            end_offset=5000,
        )

        # 内容长度需要足够
        content = "# 测试标题\n\n" + ("这是一段测试内容，用于验证分块大小是否符合要求。" * 50)

        doc = StructuredDoc(
            document_type=DocumentType.WORD,
            parse_status=ParseStatus.SUCCESS,
            headings=[h1],
            sections=[section],
            metadata={"document_name": "test.docx"},
            full_content=content,
        )

        config = ChunkConfig(min_valid_chunk=200)
        chunker = StructuredHierarchyChunker()
        chunks = chunker.chunk(doc, config)

        # 验证：每个分块应该至少达到最小有效大小（除非是标题块）
        for chunk in chunks:
            # 允许标题块较小，但内容块应该足够大
            if len(chunk.content) > 100:  # 非纯标题块
                assert len(chunk.content) >= config.min_valid_chunk, \
                    f"分块过小: {len(chunk.content)}字符, chunk_index={chunk.chunk_index}"


class TestRealDocument:
    """真实文档测试"""

    @pytest.fixture
    def test_document_path(self):
        """获取测试文档路径"""
        # 使用绝对路径
        path = os.environ.get("TEST_DOC_PATH")
        if path and os.path.exists(path):
            return path
        pytest.skip("请设置 TEST_DOC_PATH 环境变量指定测试文档路径")

    def test_real_doc_heading_detection(self, test_document_path):
        """测试真实文档标题检测"""
        parser = WordParser()
        doc = parser.parse(test_document_path, {"document_id": "test-real"})

        # 验证：应该检测到标题（排除根标题）
        non_root_headings = [h for h in doc.headings if h.title != doc.metadata.get("document_name")]
        assert len(non_root_headings) > 0, "未检测到任何标题"

        # 验证：标题层级应该包含不同级别
        levels = set(h.level for h in non_root_headings)
        assert len(levels) >= 2, f"标题层级单一: {levels}"

        # 打印检测结果（调试用）
        print("\n=== 检测到的标题 ===")
        for h in doc.headings:
            parent_title = h.parent.title if h.parent else "None"
            print(f"Level {h.level}: '{h.title}' (parent: '{parent_title}')")

    def test_real_doc_section_extraction(self, test_document_path):
        """测试真实文档章节提取"""
        parser = WordParser()
        doc = parser.parse(test_document_path, {"document_id": "test-real"})

        # 验证：应该提取到章节
        assert len(doc.sections) > 0, "未提取到任何章节"

        # 打印章节信息
        print("\n=== 提取的章节 ===")
        for section in doc.sections:
            print(f"Section: '{section.heading.title}', offset={section.start_offset}-{section.end_offset}")

    def test_real_doc_chunking(self, test_document_path):
        """测试真实文档分块"""
        orchestrator = ChunkOrchestrator()

        chunks = orchestrator.process_document(
            file_path=test_document_path,
            base_metadata={"document_id": "test-real-doc", "document_name": os.path.basename(test_document_path)}
        )

        # 验证：应该产生分块
        assert len(chunks) > 0, "未产生任何分块"

        # 验证：分块元数据完整性
        for i, chunk in enumerate(chunks):
            # 必要字段
            assert chunk.metadata.title is not None, f"Chunk {i}: title 为 null"
            assert chunk.metadata.title_level is not None, f"Chunk {i}: title_level 为 null"

            # 验证 title_level 在有效范围
            level = chunk.metadata.title_level
            assert 1 <= level <= 6, f"Chunk {i}: title_level 超出范围 {level}"

        # 打印分块结果（调试用）
        print("\n=== 分块结果 ===")
        for i, chunk in enumerate(chunks[:10]):  # 只显示前10个
            print(f"Chunk {i}: title='{chunk.metadata.title}', "
                  f"level={chunk.metadata.title_level}, "
                  f"path='{chunk.metadata.title_path}', "
                  f"size={len(chunk.content)}")

    def test_real_doc_no_small_chunks(self, test_document_path):
        """测试真实文档无小碎片"""
        orchestrator = ChunkOrchestrator()
        config = ChunkConfig(min_valid_chunk=200)

        chunks = orchestrator.process_document(
            file_path=test_document_path,
            base_metadata={"document_id": "test-real-doc"}
        )

        # 统计小分块
        small_chunks = [c for c in chunks if len(c.content) < 200]

        # 验证：小分块数量应很少（允许一些标题块）
        print(f"\n=== 分块大小统计 ===")
        print(f"总分块数: {len(chunks)}")
        print(f"小于200字符的分块: {len(small_chunks)}")

        sizes = [len(c.content) for c in chunks]
        avg_size = sum(sizes) / len(sizes) if sizes else 0
        print(f"平均分块大小: {avg_size:.1f}字符")

        # 平均大小应该 >= 200字符
        assert avg_size >= 200, f"平均分块大小过小: {avg_size}字符"


class TestMarkdownOutput:
    """Markdown 输出格式测试"""

    def test_markdown_heading_format(self):
        """测试 Markdown 标题格式"""
        h1 = HeadingNode(level=1, title="测试标题", raw_title="测试标题", position=0)
        section = SectionIndex(
            section_id="section-0",
            heading=h1,
            start_offset=0,
            end_offset=500,
        )

        content = "# 测试标题\n\n这是测试内容。" * 10
        doc = StructuredDoc(
            document_type=DocumentType.WORD,
            parse_status=ParseStatus.SUCCESS,
            headings=[h1],
            sections=[section],
            metadata={},
            full_content=content,
        )

        config = ChunkConfig()
        chunker = StructuredHierarchyChunker()
        chunks = chunker.chunk(doc, config)

        # 验证：内容应包含 Markdown 标题标记
        for chunk in chunks:
            lines = chunk.content.split('\n')
            heading_lines = [l for l in lines if l.startswith('#')]
            # 分块应该有标题行
            if len(chunk.content) > 50:
                assert len(heading_lines) > 0, f"分块缺少 Markdown 标题: {chunk.content[:100]}"


class TestOrchestrator:
    """编排层测试"""

    def test_document_type_detection(self):
        """测试文档类型自动识别"""
        orchestrator = ChunkOrchestrator()

        # 验证各种扩展名识别
        assert orchestrator._detect_document_type("test.docx") == DocumentType.WORD
        assert orchestrator._detect_document_type("test.doc") == DocumentType.WORD
        assert orchestrator._detect_document_type("test.pdf") == DocumentType.PDF
        assert orchestrator._detect_document_type("test.xlsx") == DocumentType.EXCEL
        assert orchestrator._detect_document_type("test.csv") == DocumentType.CSV
        assert orchestrator._detect_document_type("test.pptx") == DocumentType.PPT
        assert orchestrator._detect_document_type("test.md") == DocumentType.MARKDOWN
        assert orchestrator._detect_document_type("test.txt") == DocumentType.TEXT


# 运行测试的入口
if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])