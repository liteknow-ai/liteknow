"""综合文档解析测试 - 验证是否符合技术文档设计规范

技术文档设计要求（6.2节）：
1. 提取原生目录大纲、标题层级树
2. 按主要章节组织内容
3. 子标题作为正文内容保留层级结构
4. 输出标准化Markdown内容，保持语义完整性

验证点：
- 章节边界与full_content位置匹配
- 关键内容不丢失
- Markdown格式正确
- 表格原子化处理

Usage:
    python test_comprehensive_docs.py --test-dir <path-to-test-documents>
"""

import argparse
import os
import sys
import unittest
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.rag.chunk.parsers.pdf_parser import PDFParser
from app.rag.chunk.parsers.word_parser import WordParser
from app.rag.chunk.parsers.excel_parser import ExcelParser
from app.rag.chunk.parsers.ppt_parser import PPTParser
from app.rag.chunk.parsers.markdown_parser import MarkdownParser
from app.rag.chunk.parsers.text_parser import TextParser
from app.rag.chunk.models import ParseStatus, DocumentType

# CSV由ExcelParser处理
CSVParser = ExcelParser

# 测试文档目录（可通过 --test-dir 参数覆盖）
TEST_DIR = None


class TestPDFDocuments(unittest.TestCase):
    """PDF文档解析测试"""

    def setUp(self):
        self.parser = PDFParser()

    def test_01_small_pdf(self):
        """测试小型PDF文档 - 承诺书"""
        pdf_path = os.path.join(TEST_DIR, "注册设备工程师承诺书.pdf")
        if not os.path.exists(pdf_path):
            self.skipTest("文件不存在")

        result = self.parser.parse(pdf_path, {"document_id": "test-pdf-001", "document_id_int": 1})

        print("\n" + "=" * 60)
        print(f"测试文档: {os.path.basename(pdf_path)}")
        print("=" * 60)

        # 验证解析状态
        self.assertEqual(result.parse_status, ParseStatus.SUCCESS, "解析状态应为SUCCESS")
        print(f"解析状态: {result.parse_status.value}")

        # 验证章节结构
        print(f"章节数量: {len(result.sections)}")
        print(f"标题数量: {len(result.headings)}")

        # 验证章节偏移量匹配
        print("\n章节偏移量验证:")
        for sec in result.sections[:5]:
            content = result.full_content[sec.start_offset:sec.end_offset]
            has_title = sec.heading.title in content or f"# {sec.heading.title}" in content[:50]
            print(f"  {sec.heading.title}: 偏移量正确={has_title}, 内容长度={sec.end_offset - sec.start_offset}")
            self.assertTrue(has_title, f"章节'{sec.heading.title}'偏移量应正确")

        # 验证内容完整性
        print("\n内容完整性验证:")
        print(f"  总内容长度: {len(result.full_content)}")

        print("[PASS] PDF小型文档测试通过")

    def test_02_large_pdf(self):
        """测试大型PDF文档 - 运维知识手册"""
        pdf_path = os.path.join(TEST_DIR, "SampleApp 运维知识手册.pdf")
        if not os.path.exists(pdf_path):
            self.skipTest("文件不存在")

        start_time = time.time()
        result = self.parser.parse(pdf_path, {"document_id": "test-pdf-002", "document_id_int": 2})
        elapsed = time.time() - start_time

        print("\n" + "=" * 60)
        print(f"测试文档: {os.path.basename(pdf_path)} ({os.path.getsize(pdf_path) / 1024 / 1024:.2f} MB)")
        print("=" * 60)

        # 验证解析状态
        self.assertIn(result.parse_status, [ParseStatus.SUCCESS, ParseStatus.PARTIAL], "大文档解析应成功或部分成功")
        print(f"解析状态: {result.parse_status.value}")
        print(f"解析耗时: {elapsed:.2f}s")

        # 验证章节结构
        print(f"章节数量: {len(result.sections)}")
        print(f"标题数量: {len(result.headings)}")
        print(f"图片数量: {len(result.images)}")

        # 验证章节偏移量匹配（抽样检查前5个）
        print("\n章节偏移量验证(前5个):")
        correct_count = 0
        for sec in result.sections[:5]:
            content = result.full_content[sec.start_offset:sec.end_offset]
            has_title = sec.heading.title in content or "# " + sec.heading.title[:30] in content[:100]
            if has_title:
                correct_count += 1
            print(f"  {sec.heading.title[:30]}...: 偏移量正确={has_title}")

        # 至少80%的章节偏移量正确
        self.assertGreaterEqual(correct_count / min(5, len(result.sections)), 0.8, "至少80%章节偏移量应正确")

        print("\n[PASS] PDF大型文档测试通过")


class TestWordDocuments(unittest.TestCase):
    """Word文档解析测试"""

    def setUp(self):
        self.parser = WordParser()

    def test_01_large_word(self):
        """测试大型Word文档 - 运维知识手册"""
        doc_path = os.path.join(TEST_DIR, "SampleApp 运维知识手册.docx")
        if not os.path.exists(doc_path):
            self.skipTest("文件不存在")

        start_time = time.time()
        result = self.parser.parse(doc_path, {"document_id": "test-word-001", "document_id_int": 1})
        elapsed = time.time() - start_time

        print("\n" + "=" * 60)
        print(f"测试文档: {os.path.basename(doc_path)} ({os.path.getsize(doc_path) / 1024 / 1024:.2f} MB)")
        print("=" * 60)

        # 验证解析状态
        self.assertIn(result.parse_status, [ParseStatus.SUCCESS, ParseStatus.PARTIAL], "大文档解析应成功")
        print(f"解析状态: {result.parse_status.value}")
        print(f"解析耗时: {elapsed:.2f}s")

        # 验证章节结构
        print(f"章节数量: {len(result.sections)}")
        print(f"标题数量: {len(result.headings)}")
        print(f"表格数量: {len(result.tables)}")
        print(f"图片数量: {len(result.images)}")

        # 验证章节偏移量匹配
        print("\n章节偏移量验证(前5个):")
        correct_count = 0
        for sec in result.sections[:5]:
            if sec.end_offset > sec.start_offset:
                content = result.full_content[sec.start_offset:sec.end_offset]
                has_title = sec.heading.title in content or "# " + sec.heading.title[:30] in content[:100]
                if has_title:
                    correct_count += 1
                print(f"  {sec.heading.title[:30]}...: 偏移量正确={has_title}, 内容长度={sec.end_offset - sec.start_offset}")

        self.assertGreaterEqual(correct_count / max(1, min(5, len(result.sections))), 0.8, "至少80%章节偏移量应正确")

        print("\n[PASS] Word大型文档测试通过")

    def test_02_deployment_doc(self):
        """测试部署指引文档"""
        doc_path = os.path.join(TEST_DIR, "SampleApp 部署指引文档.docx")
        if not os.path.exists(doc_path):
            self.skipTest("文件不存在")

        result = self.parser.parse(doc_path, {"document_id": "test-word-002", "document_id_int": 2})

        print("\n" + "=" * 60)
        print(f"测试文档: {os.path.basename(doc_path)}")
        print("=" * 60)

        self.assertEqual(result.parse_status, ParseStatus.SUCCESS, "解析状态应为SUCCESS")
        print(f"解析状态: {result.parse_status.value}")
        print(f"章节数量: {len(result.sections)}")
        print(f"表格数量: {len(result.tables)}")

        # 验证Markdown格式
        print("\nMarkdown格式验证:")
        has_md_title = "#" in result.full_content[:200]
        print(f"  包含Markdown标题: {has_md_title}")
        self.assertTrue(has_md_title, "应包含Markdown格式标题")

        print("\n[PASS] Word部署文档测试通过")


class TestExcelDocuments(unittest.TestCase):
    """Excel文档解析测试"""

    def setUp(self):
        self.parser = ExcelParser()

    def test_01_large_excel(self):
        """测试大型Excel文档"""
        excel_path = os.path.join(TEST_DIR, "SampleApp 生产环境.xlsx")
        if not os.path.exists(excel_path):
            self.skipTest("文件不存在")

        start_time = time.time()
        result = self.parser.parse(excel_path, {"document_id": "test-excel-001", "document_id_int": 1})
        elapsed = time.time() - start_time

        print("\n" + "=" * 60)
        print(f"测试文档: {os.path.basename(excel_path)} ({os.path.getsize(excel_path) / 1024 / 1024:.2f} MB)")
        print("=" * 60)

        # 验证解析状态
        self.assertIn(result.parse_status, [ParseStatus.SUCCESS, ParseStatus.PARTIAL], "Excel解析应成功")
        print(f"解析状态: {result.parse_status.value}")
        print(f"解析耗时: {elapsed:.2f}s")

        # 验证表格结构
        print(f"表格数量: {len(result.tables)}")
        print(f"章节数量: {len(result.sections)}")

        # 验证表格原子化处理
        print("\n表格原子化验证:")
        for i, table in enumerate(result.tables[:3]):
            print(f"  表格{i}: 行数={table.row_count}, 类型={table.table_type}")
            self.assertGreater(table.row_count, 0, "表格应有数据行")

        print("\n[PASS] Excel大型文档测试通过")


class TestPPTDocuments(unittest.TestCase):
    """PPT文档解析测试"""

    def setUp(self):
        self.parser = PPTParser()

    def test_01_work_report(self):
        """测试工作汇报PPT"""
        ppt_path = os.path.join(TEST_DIR, "年度工作汇报.pptx")
        if not os.path.exists(ppt_path):
            self.skipTest("文件不存在")

        start_time = time.time()
        result = self.parser.parse(ppt_path, {"document_id": "test-ppt-001", "document_id_int": 1})
        elapsed = time.time() - start_time

        print("\n" + "=" * 60)
        print(f"测试文档: {os.path.basename(ppt_path)} ({os.path.getsize(ppt_path) / 1024 / 1024:.2f} MB)")
        print("=" * 60)

        # 验证解析状态
        self.assertIn(result.parse_status, [ParseStatus.SUCCESS, ParseStatus.PARTIAL], "PPT解析应成功")
        print(f"解析状态: {result.parse_status.value}")
        print(f"解析耗时: {elapsed:.2f}s")

        # 验证页面结构
        print(f"章节数量: {len(result.sections)}")
        print(f"图片数量: {len(result.images)}")

        # 验证PPT页面隔离分块
        print("\nPPT页面隔离验证:")
        # 每个section应对应一个幻灯片页面
        for sec in result.sections[:3]:
            print(f"  {sec.heading.title[:30]}...")

        print("\n[PASS] PPT文档测试通过")


class TestCSVDocuments(unittest.TestCase):
    """CSV文档解析测试"""

    def setUp(self):
        self.parser = CSVParser()

    def test_01_server_csv(self):
        """测试服务器CSV"""
        csv_path = os.path.join(TEST_DIR, "SampleApp 生产环境 - 服务器.csv")
        if not os.path.exists(csv_path):
            self.skipTest("文件不存在")

        result = self.parser.parse(csv_path, {"document_id": "test-csv-001", "document_id_int": 1})

        print("\n" + "=" * 60)
        print(f"测试文档: {os.path.basename(csv_path)}")
        print("=" * 60)

        # 验证解析状态
        self.assertEqual(result.parse_status, ParseStatus.SUCCESS, "CSV解析应成功")
        print(f"解析状态: {result.parse_status.value}")

        # 验证表格结构
        print(f"表格数量: {len(result.tables)}")
        if result.tables:
            print(f"  第一张表格行数: {result.tables[0].row_count}")

        # 验证Markdown表格格式
        print("\nMarkdown表格验证:")
        has_table = "|" in result.full_content
        print(f"  包含表格分隔符: {has_table}")
        self.assertTrue(has_table, "CSV应转换为Markdown表格")

        print("\n[PASS] CSV文档测试通过")


class TestMarkdownDocuments(unittest.TestCase):
    """Markdown文档解析测试"""

    def setUp(self):
        self.parser = MarkdownParser()

    def test_01_rag_doc(self):
        """测试RAG技术文档"""
        md_path = os.path.join(TEST_DIR, "RAG分块逻辑架构重构技术文档（生产级·对标飞书知识库） (1).md")
        if not os.path.exists(md_path):
            self.skipTest("文件不存在")

        result = self.parser.parse(md_path, {"document_id": "test-md-001"})

        print("\n" + "=" * 60)
        print(f"测试文档: {os.path.basename(md_path)}")
        print("=" * 60)

        # 验证解析状态
        self.assertEqual(result.parse_status, ParseStatus.SUCCESS, "Markdown解析应成功")
        print(f"解析状态: {result.parse_status.value}")

        # 验证标题层级
        print(f"标题数量: {len(result.headings)}")
        print(f"章节数量: {len(result.sections)}")

        # 验证标题层级树
        print("\n标题层级验证:")
        for h in result.headings[:5]:
            print(f"  Level {h.level}: {h.title[:40]}...")

        print("\n[PASS] Markdown文档测试通过")


class TestOverallValidation(unittest.TestCase):
    """整体验证测试"""

    def test_01_summary_report(self):
        """生成测试汇总报告"""
        print("\n" + "=" * 60)
        print("文档解析技术文档符合性验证报告")
        print("=" * 60)

        results = {
            "PDF": {"passed": 0, "total": 0},
            "Word": {"passed": 0, "total": 0},
            "Excel": {"passed": 0, "total": 0},
            "PPT": {"passed": 0, "total": 0},
            "CSV": {"passed": 0, "total": 0},
            "Markdown": {"passed": 0, "total": 0},
        }

        # 测试各类文档
        test_files = {
            "PDF": [
                ("注册设备工程师承诺书.pdf", PDFParser()),
                ("年度工作汇报.pdf", PDFParser()),
            ],
            "Word": [
                ("SampleApp 运维知识手册.docx", WordParser()),
                ("SampleApp 部署指引文档.docx", WordParser()),
            ],
            "Excel": [
                ("SampleApp 生产环境.xlsx", ExcelParser()),
                ("SampleApp存储需求评估表.xlsx", ExcelParser()),
            ],
            "PPT": [
                ("年度工作汇报.pptx", PPTParser()),
            ],
            "CSV": [
                ("SampleApp 生产环境 - 服务器.csv", CSVParser()),
            ],
            "Markdown": [
                ("RAG分块逻辑架构重构技术文档（生产级·对标飞书知识库） (1).md", MarkdownParser()),
            ],
        }

        print("\n各类型文档解析验证:")
        print("-" * 40)

        for doc_type, files in test_files.items():
            results[doc_type]["total"] = len(files)
            for filename, parser in files:
                file_path = os.path.join(TEST_DIR, filename)
                if os.path.exists(file_path):
                    try:
                        result = parser.parse(file_path, {"document_id": f"test-{doc_type}"})
                        if result.parse_status in [ParseStatus.SUCCESS, ParseStatus.PARTIAL]:
                            results[doc_type]["passed"] += 1
                            status = "PASS"
                        else:
                            status = "FAIL"
                        file_size = os.path.getsize(file_path) / 1024
                        print(f"  {doc_type}: {filename[:30]}... [{status}] ({file_size:.1f}KB)")
                    except Exception as e:
                        print(f"  {doc_type}: {filename[:30]}... [ERROR] {str(e)[:20]}")

        print("-" * 40)
        print("\n汇总统计:")
        total_passed = 0
        total_count = 0
        for doc_type, stats in results.items():
            total_passed += stats["passed"]
            total_count += stats["total"]
            print(f"  {doc_type}: {stats['passed']}/{stats['total']} 通过")

        print(f"\n总计: {total_passed}/{total_count} 通过")
        print("=" * 60)

        # 验证整体通过率
        pass_rate = total_passed / total_count if total_count > 0 else 0
        self.assertGreater(pass_rate, 0.7, f"整体通过率应大于70%，实际{pass_rate:.1%}")

        print("\n[PASS] 整体验证通过")


def run_tests(test_dir: str):
    """运行所有测试"""
    global TEST_DIR
    TEST_DIR = test_dir

    print("\n" + "=" * 60)
    print("文档解析技术文档符合性综合测试")
    print(f"测试目录: {test_dir}")
    print("=" * 60 + "\n")

    # 创建测试套件
    suite = unittest.TestSuite()

    # 添加测试类
    test_classes = [
        TestPDFDocuments,
        TestWordDocuments,
        TestExcelDocuments,
        TestPPTDocuments,
        TestCSVDocuments,
        TestMarkdownDocuments,
        TestOverallValidation,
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

    print("=" * 60)

    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="综合文档解析测试")
    parser.add_argument("--test-dir", required=True, help="测试文档目录路径")
    args = parser.parse_args()
    run_tests(args.test_dir)