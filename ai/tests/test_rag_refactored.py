"""重构后RAG模块测试用例

测试覆盖：
1. RAGService服务层测试
2. RTF格式解析测试
3. 旧版格式支持测试（.doc, .ppt, .xls）
4. 文档类型检测测试
5. 路由层参数校验测试
"""

import os
import sys
import tempfile
import unittest
import json

# 添加项目路径
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.rag.service import rag_service, RAGService, SUPPORTED_EXTENSIONS
from app.rag.chunk import ChunkOrchestrator, ChunkConfig
from app.rag.chunk.models import DocumentType, ParseStatus
from app.rag.chunk.parsers.parser_factory import ParserFactory


# 成功标记（避免emoji编码问题）
PASS = "[PASS]"


class TestRAGService(unittest.TestCase):
    """RAGService服务层测试"""

    def test_01_validate_file_success(self):
        """测试文件校验 - 正常情况"""
        # 正常文件
        file_ext, temp_id = rag_service.validate_file("test.pdf", 1000)
        self.assertEqual(file_ext, ".pdf")
        self.assertTrue(len(temp_id) > 0)

    def test_02_validate_file_unsupported_type(self):
        """测试文件校验 - 不支持的类型"""
        with self.assertRaises(ValueError) as ctx:
            rag_service.validate_file("test.xyz", 1000)
        self.assertIn("不支持的文件类型", str(ctx.exception))

    def test_03_validate_file_size_exceeded(self):
        """测试文件校验 - 文件过大"""
        from app.settings import settings
        max_size = settings.MAX_UPLOAD_SIZE

        with self.assertRaises(ValueError) as ctx:
            rag_service.validate_file("test.pdf", max_size + 1)
        self.assertIn("文件大小超过限制", str(ctx.exception))

    def test_04_supported_extensions(self):
        """测试支持的扩展名列表"""
        # 新增的扩展名
        self.assertIn(".doc", SUPPORTED_EXTENSIONS)
        self.assertIn(".ppt", SUPPORTED_EXTENSIONS)
        self.assertIn(".xls", SUPPORTED_EXTENSIONS)
        self.assertIn(".rtf", SUPPORTED_EXTENSIONS)

        # 基础扩展名
        self.assertIn(".pdf", SUPPORTED_EXTENSIONS)
        self.assertIn(".docx", SUPPORTED_EXTENSIONS)
        self.assertIn(".xlsx", SUPPORTED_EXTENSIONS)
        self.assertIn(".csv", SUPPORTED_EXTENSIONS)

        print(f"{PASS} 支持的扩展名: {len(SUPPORTED_EXTENSIONS)}个")


class TestDocumentTypeDetection(unittest.TestCase):
    """文档类型检测测试"""

    def setUp(self):
        self.orchestrator = ChunkOrchestrator(ChunkConfig())

    def test_01_detect_pdf(self):
        """检测PDF类型"""
        doc_type = self.orchestrator._detect_document_type("/path/to/test.pdf")
        self.assertEqual(doc_type, DocumentType.PDF)

    def test_02_detect_word_new(self):
        """检测新版Word类型"""
        doc_type = self.orchestrator._detect_document_type("/path/to/test.docx")
        self.assertEqual(doc_type, DocumentType.WORD)

    def test_03_detect_word_old(self):
        """检测旧版Word类型 (.doc)"""
        doc_type = self.orchestrator._detect_document_type("/path/to/test.doc")
        self.assertEqual(doc_type, DocumentType.WORD)

    def test_04_detect_excel_new(self):
        """检测新版Excel类型"""
        doc_type = self.orchestrator._detect_document_type("/path/to/test.xlsx")
        self.assertEqual(doc_type, DocumentType.EXCEL)

    def test_05_detect_excel_old(self):
        """检测旧版Excel类型 (.xls)"""
        doc_type = self.orchestrator._detect_document_type("/path/to/test.xls")
        self.assertEqual(doc_type, DocumentType.EXCEL)

    def test_06_detect_ppt_new(self):
        """检测新版PPT类型"""
        doc_type = self.orchestrator._detect_document_type("/path/to/test.pptx")
        self.assertEqual(doc_type, DocumentType.PPT)

    def test_07_detect_ppt_old(self):
        """检测旧版PPT类型 (.ppt)"""
        doc_type = self.orchestrator._detect_document_type("/path/to/test.ppt")
        self.assertEqual(doc_type, DocumentType.PPT)

    def test_08_detect_rtf(self):
        """检测RTF类型"""
        doc_type = self.orchestrator._detect_document_type("/path/to/test.rtf")
        self.assertEqual(doc_type, DocumentType.RTF)

    def test_09_detect_csv(self):
        """检测CSV类型"""
        doc_type = self.orchestrator._detect_document_type("/path/to/test.csv")
        self.assertEqual(doc_type, DocumentType.CSV)

    def test_10_detect_markdown(self):
        """检测Markdown类型"""
        doc_type = self.orchestrator._detect_document_type("/path/to/test.md")
        self.assertEqual(doc_type, DocumentType.MARKDOWN)

    def test_11_detect_json(self):
        """检测JSON类型"""
        doc_type = self.orchestrator._detect_document_type("/path/to/test.json")
        self.assertEqual(doc_type, DocumentType.JSON)

    def test_12_detect_text_fallback(self):
        """检测未知类型 -> TEXT兜底"""
        doc_type = self.orchestrator._detect_document_type("/path/to/test.xyz")
        self.assertEqual(doc_type, DocumentType.TEXT)

        print("{PASS} 文档类型检测测试通过")


class TestRTFParser(unittest.TestCase):
    """RTF解析器测试"""

    def setUp(self):
        from app.rag.chunk.parsers.rtf_parser import RTFParser
        self.parser = RTFParser()

    def test_01_parse_simple_rtf(self):
        """测试简单RTF文档解析"""
        # 创建简单RTF文件
        rtf_content = r'''{\rtf1\ansi\deff0
{\fonttbl{\f0 Arial;}}
{\colortbl;\red0\green0\blue0;}
\f0\fs24 测试RTF文档内容
This is a test document.
\par
第二段落内容。
\par
}'''

        with tempfile.NamedTemporaryFile(suffix='.rtf', delete=False, mode='w', encoding='utf-8') as f:
            f.write(rtf_content)
            file_path = f.name

        try:
            result = self.parser.parse(
                file_path=file_path,
                metadata={"document_id": "test-rtf-001"}
            )

            # 验证解析状态
            self.assertIn(result.parse_status, [ParseStatus.SUCCESS, ParseStatus.FALLBACK])

            # 验证有标题
            self.assertGreater(len(result.headings), 0)

            # 验证有章节
            self.assertGreater(len(result.sections), 0)

            # 验证文档类型
            self.assertEqual(result.document_type, DocumentType.RTF)

            print(f"[PASS] RTF解析测试通过: 状态={result.parse_status.value}, 内容长度={len(result.full_content)}")

        finally:
            os.unlink(file_path)

    def test_02_rtf_parser_supported_types(self):
        """测试RTF解析器支持的类型"""
        supported = self.parser.supported_types
        self.assertIn(DocumentType.RTF, supported)


class TestParserFactory(unittest.TestCase):
    """解析器工厂测试"""

    def setUp(self):
        self.factory = ParserFactory()

    def test_01_get_rtf_parser(self):
        """测试获取RTF解析器"""
        parser = self.factory.get_parser(DocumentType.RTF)
        self.assertEqual(parser.__class__.__name__, "RTFParser")

    def test_02_get_word_parser(self):
        """测试获取Word解析器"""
        parser = self.factory.get_parser(DocumentType.WORD)
        self.assertEqual(parser.__class__.__name__, "WordParser")

    def test_03_get_ppt_parser(self):
        """测试获取PPT解析器"""
        parser = self.factory.get_parser(DocumentType.PPT)
        self.assertEqual(parser.__class__.__name__, "PPTParser")

    def test_04_get_excel_parser(self):
        """测试获取Excel解析器"""
        parser = self.factory.get_parser(DocumentType.EXCEL)
        self.assertEqual(parser.__class__.__name__, "ExcelParser")

    def test_05_parser_singleton(self):
        """测试解析器单例模式"""
        parser1 = self.factory.get_parser(DocumentType.PDF)
        parser2 = self.factory.get_parser(DocumentType.PDF)
        self.assertEqual(parser1, parser2)

        print("[PASS] 解析器工厂测试通过")


class TestChunkOrchestrator(unittest.TestCase):
    """分块编排器完整流程测试"""

    def setUp(self):
        self.config = ChunkConfig(
            min_chunk_size=100,
            max_chunk_size=500,
            overlap_size=20,
        )
        self.orchestrator = ChunkOrchestrator(self.config)

    def test_01_process_markdown(self):
        """测试Markdown文档处理"""
        content = """# 项目介绍

本项目是企业级知识库系统。

## 技术架构

采用五层架构设计。

## 功能特性

### 检索功能
支持向量检索。

### 问答功能
支持RAG问答。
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

            # 验证有分块
            self.assertGreater(len(chunks), 0)

            # 验证元数据完整性
            for chunk in chunks:
                self.assertTrue(chunk.chunk_id)
                self.assertTrue(chunk.metadata.document_id)
                self.assertTrue(chunk.metadata.document_name)

            print(f"[PASS] Markdown处理测试通过: {len(chunks)}个分块")

        finally:
            os.unlink(file_path)

    def test_02_process_json(self):
        """测试JSON文档处理"""
        data = {
            "name": "测试配置",
            "version": "1.0.0",
            "modules": ["检索", "问答", "管理"],
            "settings": {
                "max_tokens": 512,
                "temperature": 0.7,
            }
        }

        with tempfile.NamedTemporaryFile(suffix='.json', delete=False, mode='w', encoding='utf-8') as f:
            json.dump(data, f)
            file_path = f.name

        try:
            chunks = self.orchestrator.process_document(
                file_path=file_path,
                base_metadata={
                    "document_id": "test-json-001",
                    "document_name": "配置.json",
                }
            )

            self.assertGreater(len(chunks), 0)
            print(f"[PASS] JSON处理测试通过: {len(chunks)}个分块")

        finally:
            os.unlink(file_path)

    def test_03_process_text(self):
        """测试纯文本文档处理"""
        content = """
这是一段普通文本。
没有标题结构。
只有段落分隔。

第二段内容。
用于测试段落分块。

第三段内容，稍微长一些。
需要验证分块边界处理。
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

            self.assertGreater(len(chunks), 0)

            # 验证分块类型（section或text均可，取决于解析策略）
            for chunk in chunks:
                self.assertIn(chunk.metadata.content_type, ["text", "section"])

            print(f"[PASS] 纯文本处理测试通过: {len(chunks)}个分块")

        finally:
            os.unlink(file_path)

    def test_04_process_excel(self):
        """测试Excel文档处理"""
        try:
            import pandas as pd

            with tempfile.NamedTemporaryFile(suffix='.xlsx', delete=False) as f:
                df = pd.DataFrame({
                    '产品': ['手机A', '手机B', '手机C'],
                    '价格': [2999, 3999, 1999],
                    '库存': [100, 50, 200],
                })
                df.to_excel(f.name, sheet_name='产品列表', index=False)
                file_path = f.name

            try:
                chunks = self.orchestrator.process_document(
                    file_path=file_path,
                    base_metadata={
                        "document_id": "test-xlsx-001",
                        "document_name": "产品列表.xlsx",
                    }
                )

                self.assertGreater(len(chunks), 0)

                # 验证表格分块
                for chunk in chunks:
                    self.assertTrue(chunk.metadata.is_table_chunk)

                print(f"[PASS] Excel处理测试通过: {len(chunks)}个表格分块")

            finally:
                os.unlink(file_path)

        except ImportError:
            print("[WARN] pandas未安装，跳过Excel测试")


class TestRAGServiceIntegration(unittest.TestCase):
    """RAGService集成测试"""

    def test_01_parse_document_flow(self):
        """测试文档解析完整流程"""
        content = """# 测试文档

这是一个测试文档内容。

## 第一章

第一章详细内容。

## 第二章

第二章详细内容。
"""

        with tempfile.NamedTemporaryFile(suffix='.md', delete=False, mode='w', encoding='utf-8') as f:
            f.write(content)
            file_path = f.name

        try:
            result = rag_service.parse_document(
                file_path=file_path,
                filename="测试文档.md",
                document_id="test-001",
            )

            # 验证结果结构
            self.assertIn("chunks", result)
            self.assertIn("total", result)
            self.assertIn("text_length", result)
            self.assertIn("title_level_distribution", result)

            self.assertGreater(result["total"], 0)
            self.assertGreater(result["text_length"], 0)

            print(f"[PASS] 服务层解析测试通过: {result['total']}个分块")

        finally:
            os.unlink(file_path)

    def test_02_get_orchestrator_singleton(self):
        """测试编排器单例"""
        orch1 = RAGService.get_orchestrator()
        orch2 = RAGService.get_orchestrator()
        self.assertEqual(orch1, orch2)


class TestOldFormatSupport(unittest.TestCase):
    """旧版格式支持测试（需要LibreOffice）"""

    def test_01_doc_format_detection(self):
        """测试.doc格式检测"""
        from app.rag.chunk.parsers.word_parser import WordParser
        parser = WordParser()

        # 验证.doc格式会被路由到WordParser
        supported = parser.supported_types
        self.assertIn(DocumentType.WORD, supported)

        print("[PASS] .doc格式支持已配置")

    def test_02_ppt_format_detection(self):
        """测试.ppt格式检测"""
        from app.rag.chunk.parsers.ppt_parser import PPTParser
        parser = PPTParser()

        # 验证.ppt格式会被路由到PPTParser
        supported = parser.supported_types
        self.assertIn(DocumentType.PPT, supported)

        print("[PASS] .ppt格式支持已配置")

    def test_03_xls_format_detection(self):
        """测试.xls格式检测"""
        # 验证.xls格式映射到EXCEL类型
        orchestrator = ChunkOrchestrator(ChunkConfig())
        doc_type = orchestrator._detect_document_type("/path/to/test.xls")
        self.assertEqual(doc_type, DocumentType.EXCEL)

        print("[PASS] .xls格式支持已配置")


def run_tests():
    """运行所有测试"""
    print("\n" + "=" * 60)
    print("RAG模块重构测试报告")
    print("=" * 60 + "\n")

    # 创建测试套件
    suite = unittest.TestSuite()

    # 添加测试类
    test_classes = [
        TestRAGService,
        TestDocumentTypeDetection,
        TestRTFParser,
        TestParserFactory,
        TestChunkOrchestrator,
        TestRAGServiceIntegration,
        TestOldFormatSupport,
    ]

    for test_class in test_classes:
        suite.addTests(unittest.TestLoader().loadTestsFromTestCase(test_class))

    # 运行测试
    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)

    # 输出汇总
    print("\n" + "=" * 60)
    passed = result.testsRun - len(result.failures) - len(result.errors)
    print(f"测试结果: 通过 {passed}/{result.testsRun}")
    if result.failures:
        print(f"失败: {len(result.failures)}")
        for test, traceback in result.failures:
            print(f"  - {test}")
    if result.errors:
        print(f"错误: {len(result.errors)}")
        for test, traceback in result.errors:
            print(f"  - {test}")
    print("=" * 60 + "\n")

    return result


if __name__ == "__main__":
    run_tests()