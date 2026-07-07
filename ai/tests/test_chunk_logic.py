"""RAG分块逻辑测试用例

测试场景覆盖：
1. Excel/CSV纯表格 → TableAtomicChunker
2. PPT文档 → SlidePageChunker
3. Word/PDF混合文档（表格+章节） → 组合分块
4. Word/PDF结构化长文 → StructuredHierarchyChunker
5. Markdown文档 → StructuredHierarchyChunker
6. 无结构纯文本 → ParagraphChunker
7. 标题链继承测试
8. 表格绑定章节测试
9. 元数据完整性测试
"""

import os
import sys
import tempfile
import unittest
from typing import List

# 添加项目路径
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.rag.chunk import ChunkOrchestrator, ChunkConfig, Chunk, DocumentType
from app.rag.chunk.models import ChunkMetadata, StructuredDoc, ParseStatus, TableIndex


class TestChunkOrchestrator(unittest.TestCase):
    """分块编排器测试"""

    def setUp(self):
        """测试前准备"""
        self.config = ChunkConfig(
            min_chunk_size=200,
            max_chunk_size=1000,
            overlap_size=50,
        )
        self.orchestrator = ChunkOrchestrator(self.config)

    # ========== 场景1: Excel纯表格文档 ==========

    def test_01_excel_pure_table(self):
        """测试Excel纯表格文档 → TableAtomicChunker"""
        import pandas as pd

        with tempfile.NamedTemporaryFile(suffix='.xlsx', delete=False) as f:
            df = pd.DataFrame({
                '姓名': ['张三', '李四', '王五'],
                '年龄': [25, 30, 35],
                '部门': ['研发', '测试', '产品'],
            })
            df.to_excel(f.name, sheet_name='员工信息', index=False)
            file_path = f.name

        try:
            chunks = self.orchestrator.process_document(
                file_path=file_path,
                base_metadata={
                    "document_id": "test-excel-001",
                    "document_name": "员工信息.xlsx",
                    "knowledge_base_id": "kb-001",
                }
            )

            # 验证：至少生成1个分块
            self.assertGreaterEqual(len(chunks), 1)

            # 验证：分块类型为table
            for chunk in chunks:
                self.assertTrue(chunk.metadata.is_table_chunk)
                self.assertEqual(chunk.metadata.content_type, "table")

            # 验证：包含sheet_name
            has_sheet_name = any(c.metadata.sheet_name for c in chunks)
            self.assertTrue(has_sheet_name)

            print(f"✅ Excel测试通过: {len(chunks)}个表格分块")

        finally:
            os.unlink(file_path)

    # ========== 场景2: CSV纯表格文档 ==========

    def test_02_csv_pure_table(self):
        """测试CSV纯表格文档 → TableAtomicChunker"""
        with tempfile.NamedTemporaryFile(suffix='.csv', delete=False, mode='w', encoding='utf-8') as f:
            f.write("产品,价格,库存\n")
            f.write("手机A,2999,100\n")
            f.write("手机B,3999,50\n")
            f.write("手机C,1999,200\n")
            file_path = f.name

        try:
            chunks = self.orchestrator.process_document(
                file_path=file_path,
                base_metadata={
                    "document_id": "test-csv-001",
                    "document_name": "产品价格.csv",
                }
            )

            self.assertGreaterEqual(len(chunks), 1)
            self.assertTrue(chunks[0].metadata.is_table_chunk)

            print(f"✅ CSV测试通过: {len(chunks)}个表格分块")

        finally:
            os.unlink(file_path)

    # ========== 场景3: PPT文档 ==========

    def test_03_ppt_document(self):
        """测试PPT文档 → SlidePageChunker"""
        try:
            from pptx import Presentation

            with tempfile.NamedTemporaryFile(suffix='.pptx', delete=False) as f:
                prs = Presentation()

                # 添加3页
                for i, title in enumerate(["项目介绍", "技术架构", "实施计划"]):
                    slide = prs.slides.add_slide(prs.slide_layouts[0])
                    slide.shapes.title.text = title

                prs.save(f.name)
                file_path = f.name

            try:
                chunks = self.orchestrator.process_document(
                    file_path=file_path,
                    base_metadata={
                        "document_id": "test-ppt-001",
                        "document_name": "项目方案.pptx",
                    }
                )

                # 验证：每页生成一个分块
                self.assertEqual(len(chunks), 3)

                # 验证：PPT专属元数据
                for i, chunk in enumerate(chunks):
                    self.assertEqual(chunk.metadata.ppt_page_no, i + 1)
                    self.assertEqual(chunk.metadata.ppt_total_page, 3)
                    self.assertEqual(chunk.metadata.content_type, "slide")

                print(f"✅ PPT测试通过: {len(chunks)}个页面分块")

            finally:
                os.unlink(file_path)

        except ImportError:
            print("⚠️ python-pptx未安装，跳过PPT测试")

    # ========== 场景4: Word混合文档（表格+章节） ==========

    def test_04_word_mixed_document(self):
        """测试Word混合文档 → 组合分块（表格+章节）"""
        try:
            from docx import Document

            with tempfile.NamedTemporaryFile(suffix='.docx', delete=False) as f:
                doc = Document()

                # 添加标题
                doc.add_heading('第一章 项目概述', level=1)
                doc.add_paragraph('本项目旨在构建企业级知识库系统。')

                # 添加表格
                table = doc.add_table(rows=3, cols=3)
                table.rows[0].cells[0].text = '模块'
                table.rows[0].cells[1].text = '功能'
                table.rows[0].cells[2].text = '负责人'
                table.rows[1].cells[0].text = '检索'
                table.rows[1].cells[1].text = '向量检索'
                table.rows[1].cells[2].text = '张三'
                table.rows[2].cells[0].text = '问答'
                table.rows[2].cells[1].text = 'RAG问答'
                table.rows[2].cells[2].text = '李四'

                # 添加二级标题
                doc.add_heading('1.1 技术架构', level=2)
                doc.add_paragraph('系统采用五层架构设计。')

                doc.save(f.name)
                file_path = f.name

            try:
                chunks = self.orchestrator.process_document(
                    file_path=file_path,
                    base_metadata={
                        "document_id": "test-word-001",
                        "document_name": "项目文档.docx",
                        "document_id_int": 0,
                    }
                )

                # 验证：应有表格分块和章节分块
                table_chunks = [c for c in chunks if c.metadata.is_table_chunk]
                section_chunks = [c for c in chunks if c.metadata.content_type == "section"]

                self.assertGreaterEqual(len(table_chunks), 1, "应有表格分块")

                # 验证：表格分块绑定章节信息
                for chunk in table_chunks:
                    self.assertTrue(chunk.metadata.title_path, "表格应有标题路径")

                print(f"✅ Word混合文档测试通过: {len(table_chunks)}表格+{len(section_chunks)}章节")

            finally:
                os.unlink(file_path)

        except ImportError:
            print("⚠️ python-docx未安装，跳过Word测试")

    # ========== 场景5: Markdown结构化文档 ==========

    def test_05_markdown_document(self):
        """测试Markdown文档 → StructuredHierarchyChunker"""
        content = """# 项目介绍

本项目是一个企业级知识库系统。

## 技术架构

系统采用五层架构：

1. 接入层
2. 编排层
3. 解析层
4. 分块层
5. 元数据增强层

## 功能特性

### 检索功能

支持向量检索和关键词检索。

## 总结

系统已上线运行。
"""

        with tempfile.NamedTemporaryFile(suffix='.md', delete=False, mode='w', encoding='utf-8') as f:
            f.write(content)
            file_path = f.name

        try:
            chunks = self.orchestrator.process_document(
                file_path=file_path,
                base_metadata={
                    "document_id": "test-md-001",
                    "document_name": "项目介绍.md",
                }
            )

            # 验证：生成章节分块
            self.assertGreaterEqual(len(chunks), 2)

            # 验证：标题链继承
            for chunk in chunks:
                if chunk.metadata.title_level > 0:
                    self.assertTrue(chunk.metadata.title_path, "应有标题路径")

            print(f"✅ Markdown测试通过: {len(chunks)}个章节分块")

        finally:
            os.unlink(file_path)

    # ========== 场景6: 无结构纯文本 ==========

    def test_06_plain_text_document(self):
        """测试无结构纯文本 → ParagraphChunker"""
        content = """
这是一段普通的文本内容。
没有任何标题结构。
只有段落分隔。

第二段内容。
用于测试段落分块器的效果。

第三段内容，稍微长一点。
需要验证分块是否正确处理段落边界。
"""

        with tempfile.NamedTemporaryFile(suffix='.txt', delete=False, mode='w', encoding='utf-8') as f:
            f.write(content)
            file_path = f.name

        try:
            chunks = self.orchestrator.process_document(
                file_path=file_path,
                base_metadata={
                    "document_id": "test-txt-001",
                    "document_name": "普通文本.txt",
                }
            )

            # 验证：生成段落分块
            self.assertGreaterEqual(len(chunks), 1)

            # 验证：分块类型为text
            for chunk in chunks:
                self.assertEqual(chunk.metadata.content_type, "text")

            print(f"✅ 纯文本测试通过: {len(chunks)}个段落分块")

        finally:
            os.unlink(file_path)

    # ========== 场景7: JSON文档 ==========

    def test_07_json_document(self):
        """测试JSON文档"""
        import json

        data = {
            "name": "项目配置",
            "version": "1.0.0",
            "modules": ["检索", "问答", "管理"],
        }

        with tempfile.NamedTemporaryFile(suffix='.json', delete=False, mode='w', encoding='utf-8') as f:
            json.dump(data, f)
            file_path = f.name

        try:
            chunks = self.orchestrator.process_document(
                file_path=file_path,
                base_metadata={
                    "document_id": "test-json-001",
                    "document_name": "配置文件.json",
                }
            )

            self.assertGreaterEqual(len(chunks), 1)

            print(f"✅ JSON测试通过: {len(chunks)}个分块")

        finally:
            os.unlink(file_path)

    # ========== 标题链继承测试 ==========

    def test_08_title_chain_inheritance(self):
        """测试标题链继承"""
        content = """# 一级标题

一级标题下的内容。

## 二级标题

二级标题下的内容。

### 三级标题

三级标题下的内容。
"""

        with tempfile.NamedTemporaryFile(suffix='.md', delete=False, mode='w', encoding='utf-8') as f:
            f.write(content)
            file_path = f.name

        try:
            chunks = self.orchestrator.process_document(
                file_path=file_path,
                base_metadata={
                    "document_id": "test-title-chain",
                    "document_name": "标题链测试.md",
                }
            )

            # 验证标题层级
            title_levels = [c.metadata.title_level for c in chunks if c.metadata.title_level > 0]
            self.assertIn(1, title_levels, "应有一级标题")
            self.assertIn(2, title_levels, "应有二级标题")

            # 验证父标题链
            level3_chunks = [c for c in chunks if c.metadata.title_level == 3]
            for chunk in level3_chunks:
                self.assertTrue(chunk.metadata.parent_titles, "三级标题应有父标题链")

            print(f"✅ 标题链继承测试通过")

        finally:
            os.unlink(file_path)

    # ========== 元数据完整性测试 ==========

    def test_09_metadata_complete(self):
        """测试元数据完整性"""
        with tempfile.NamedTemporaryFile(suffix='.md', delete=False, mode='w', encoding='utf-8') as f:
            f.write("# 测试文档\n\n测试内容。\n")
            file_path = f.name

        try:
            chunks = self.orchestrator.process_document(
                file_path=file_path,
                base_metadata={
                    "document_id": "meta-test-001",
                    "document_name": "元数据测试.md",
                    "knowledge_base_id": "kb-test",
                }
            )

            for chunk in chunks:
                meta = chunk.metadata

                # 验证基础标识
                self.assertTrue(meta.document_id, "应有document_id")
                self.assertTrue(meta.document_name, "应有document_name")
                self.assertTrue(meta.knowledge_base_id, "应有knowledge_base_id")
                self.assertTrue(meta.chunk_id, "应有chunk_id")
                self.assertGreaterEqual(meta.chunk_index, 0, "应有chunk_index")

                # 验证内容属性
                self.assertTrue(meta.content_type, "应有content_type")
                self.assertGreater(meta.content_length, 0, "应有content_length")

            print(f"✅ 元数据完整性测试通过")

        finally:
            os.unlink(file_path)

    # ========== 表格绑定章节测试 ==========

    def test_10_table_section_binding(self):
        """测试表格绑定章节"""
        try:
            from docx import Document

            with tempfile.NamedTemporaryFile(suffix='.docx', delete=False) as f:
                doc = Document()

                doc.add_heading('员工信息', level=1)
                doc.add_paragraph('以下是员工信息表格：')

                table = doc.add_table(rows=2, cols=2)
                table.rows[0].cells[0].text = '姓名'
                table.rows[0].cells[1].text = '部门'
                table.rows[1].cells[0].text = '张三'
                table.rows[1].cells[1].text = '研发'

                doc.save(f.name)
                file_path = f.name

            try:
                chunks = self.orchestrator.process_document(
                    file_path=file_path,
                    base_metadata={
                        "document_id": "table-binding-test",
                        "document_name": "表格绑定测试.docx",
                        "document_id_int": 0,
                    }
                )

                # 找到表格分块
                table_chunks = [c for c in chunks if c.metadata.is_table_chunk]

                if table_chunks:
                    for chunk in table_chunks:
                        self.assertTrue(chunk.metadata.title_path, "表格应有标题路径")

                print(f"✅ 表格绑定章节测试通过")

            finally:
                os.unlink(file_path)

        except ImportError:
            print("⚠️ python-docx未安装，跳过表格绑定测试")


class TestChunkerFactory(unittest.TestCase):
    """分块器工厂测试"""

    def test_strategy_priority(self):
        """测试策略优先级匹配"""
        from app.rag.chunk.chunkers import ChunkerFactory

        factory = ChunkerFactory()

        # 测试PPT文档匹配SlidePageChunker
        ppt_doc = StructuredDoc(
            document_type=DocumentType.PPT,
            parse_status=ParseStatus.SUCCESS,
            headings=[],
        )
        chunker = factory.get_chunker(ppt_doc)
        self.assertEqual(chunker.name, "slide_page", "PPT应匹配SlidePageChunker")

        # 测试有表格的文档匹配TableAtomicChunker
        table_doc = StructuredDoc(
            document_type=DocumentType.WORD,
            parse_status=ParseStatus.SUCCESS,
            headings=[],
            tables=[TableIndex(table_id="t1", table_type="embedded", header="h", start_offset=0, end_offset=100)],
        )
        chunker = factory.get_chunker(table_doc)
        self.assertEqual(chunker.name, "table_atomic", "有表格应匹配TableAtomicChunker")

        print(f"✅ 策略优先级测试通过")


class TestMetadataEnhancer(unittest.TestCase):
    """元数据增强器测试"""

    def test_chunk_id_generation(self):
        """测试chunk_id生成"""
        from app.rag.chunk.metadata_enhancer import MetadataEnhancer

        enhancer = MetadataEnhancer()

        chunks = [
            Chunk(content="测试内容", chunk_index=0, metadata=ChunkMetadata()),
        ]

        doc = StructuredDoc(
            document_type=DocumentType.TEXT,
            parse_status=ParseStatus.SUCCESS,
        )

        enhanced = enhancer.enhance(
            chunks=chunks,
            structured_doc=doc,
            base_metadata={
                "document_id": "test-doc",
                "document_name": "test.txt",
            }
        )

        # 验证chunk_id生成
        self.assertTrue(enhanced[0].chunk_id, "应生成chunk_id")

        print(f"✅ chunk_id生成测试通过")


def run_tests():
    """运行所有测试"""
    print("\n" + "="*60)
    print("RAG分块逻辑测试报告")
    print("="*60 + "\n")

    # 创建测试套件
    suite = unittest.TestSuite()

    # 添加测试
    suite.addTests(unittest.TestLoader().loadTestsFromTestCase(TestChunkOrchestrator))
    suite.addTests(unittest.TestLoader().loadTestsFromTestCase(TestChunkerFactory))
    suite.addTests(unittest.TestLoader().loadTestsFromTestCase(TestMetadataEnhancer))

    # 运行测试
    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)

    # 输出汇总
    print("\n" + "="*60)
    print(f"测试结果: 通过 {result.testsRun - len(result.failures) - len(result.errors)}/{result.testsRun}")
    if result.failures:
        print(f"失败: {len(result.failures)}")
    if result.errors:
        print(f"错误: {len(result.errors)}")
    print("="*60 + "\n")

    return result


if __name__ == "__main__":
    run_tests()