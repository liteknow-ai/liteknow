"""PDF FAQ风格文档分块测试用例

验证3个核心问题是否修复：
1. 文档标题正确缓存（根标题无扩展名，标题树可用）
2. PDF文档分片内容完整（非空，不碎片化）
3. 父级目录已绑定到每个分片（parent_titles非空）

测试策略：
- ASCII测试PDF：验证完整管道（解析→分块→元数据增强）的数据完整性
- 直接字符串调用：验证CJK纯文本标题检测模式
- HeadingNode直接测试：验证title_path/parent_titles层级逻辑

执行：cd ai-service && python -m unittest tests.test_pdf_faq_chunking -v
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.rag.chunk.parsers.pdf_parser import PDFParser
from app.rag.chunk.models import ParseStatus, DocumentType, HeadingNode

# 测试PDF路径
TEST_PDF = os.path.join(os.path.dirname(__file__), "faq_style_test.pdf")


class TestPDFFaqChunking(unittest.TestCase):
    """PDF FAQ风格文档分块测试"""

    @classmethod
    def setUpClass(cls):
        """确保测试PDF存在"""
        if not os.path.exists(TEST_PDF):
            from tests.create_test_pdf import create_faq_test_pdf
            create_faq_test_pdf()

    def setUp(self):
        self.parser = PDFParser()
        self.base_meta = {
            "document_id": "test-faq-001",
            "knowledge_base_id": "kb-faq-test",
        }

    # ====== Issue 1: 文档标题正确缓存 ======

    def test_01_root_heading_title_no_extension(self):
        """验证根标题不含扩展名"""
        result = self.parser.parse(TEST_PDF, self.base_meta)
        root = result.headings[0]

        self.assertEqual(root.level, 0, "根标题level应为0")
        self.assertNotIn(".pdf", root.title,
                         f"根标题不应包含.pdf: {root.title}")
        # 根标题应为清洗后的文档名
        self.assertEqual(root.title, "faq_style_test",
                         f"根标题应为'faq_style_test': {root.title}")
        print(f"  root title='{root.title}' (OK, no extension)")

    def test_02_faq_titles_detected_as_headings(self):
        """验证FAQ纯文本标题被检测为一级标题"""
        # 直接测试中文FAQ标题
        chinese_titles = [
            "系统访问地址",
            "系统开租户",
            "系统接入机库配置",
            "系统常见问题",
            "系统登录说明",
        ]
        for title in chinese_titles:
            level = self.parser._detect_heading_by_pattern(title)
            self.assertGreater(level, 0,
                               f"FAQ标题 '{title}' 未被检测为标题")
            print(f"  OK '{title}' -> level {level}")

        # 反例：不应检测为标题的文本
        not_titles = [
            "这是一个很长的普通句子，会影响检测结果因为包含的字符数超过了设置的最大长度阈值",  # 超长
            "12345",                 # 纯数字
            "   ",                   # 空白
        ]
        for text in not_titles:
            level = self.parser._detect_heading_by_pattern(text)
            self.assertEqual(level, 0,
                             f"'{text[:20]}' 不应被检测为标题")
            print(f"  OK '{text[:20]}' -> not detected")

    # ====== Issue 2: 内容完整性 ======

    def test_03_sections_have_content(self):
        """验证各章节内容非空"""
        result = self.parser.parse(TEST_PDF, self.base_meta)

        self.assertGreater(len(result.sections), 0, "应至少有一个章节")
        print(f"  sections: {len(result.sections)}")

        for sec in result.sections:
            length = sec.end_offset - sec.start_offset
            self.assertGreater(length, 5,
                               f"章节 '{sec.heading.title}' 内容过短: {length}")
            print(f"  '{sec.heading.title}': {length} chars")

    def test_04_full_content_includes_all_sections(self):
        """验证全文包含所有段落的关键文本"""
        result = self.parser.parse(TEST_PDF, self.base_meta)

        full = result.full_content
        # ASCII PDF中的关键文本（包括文档标题和未检测为标题的节标题）
        expected = [
            "SampleApp ops manual",  # 文档标题
            "Access addresses",      # 节标题（未被检测为heading但应出现在full_content中）
            "Primary",
            "Backup",
            "Internal",
            "How to create tenant",  # 节标题
            "Tenant Management",
            "Add Tenant",
            "Integrate Puzhou drone dock",  # 节标题
            "Drone Dock",
            "API endpoint",
            "FAQ",                   # 节标题
            "Cannot log in",
            "Data sync",
            "system logs",
        ]
        for text in expected:
            self.assertIn(text, full,
                          f"全文应包含 '{text}'")
        print(f"  full_content length: {len(full)} chars")
        print("  All expected texts found in full_content")

    # ====== Issue 3: 父级目录绑定 ======

    def test_05_parent_titles_not_empty(self):
        """验证父级目录已绑定：一级标题的parent_titles非空"""
        result = self.parser.parse(TEST_PDF, self.base_meta)

        l1_headings = [h for h in result.headings if h.level == 1]
        for h in l1_headings:
            pt = h.get_parent_titles()
            self.assertTrue(pt,
                            f"一级标题 '{h.title}' 的parent_titles不应为空")
            print(f"  '{h.title}' parent_titles='{pt}'")

    def test_06_title_path_no_root(self):
        """验证title_path不含level 0文档名"""
        result = self.parser.parse(TEST_PDF, self.base_meta)

        root = result.headings[0]
        for h in result.headings:
            if h.level >= 1:
                path = h.get_title_path()
                self.assertNotIn(root.title, path,
                                 f"title_path不应含文档名: {path}")
                print(f"  '{h.title}' → title_path='{path}'")

    # ====== HeadingNode模型测试 ======

    def test_07_heading_node_title_path(self):
        """验证HeadingNode.get_title_path()不含level 0"""
        root = HeadingNode(level=0, title="MyDoc", raw_title="MyDoc", position=0)
        ch1 = HeadingNode(level=1, title="Chapter 1", raw_title="Chapter 1", position=1)
        ch2 = HeadingNode(level=2, title="Section 1.1", raw_title="Section 1.1", position=2)
        root.add_child(ch1)
        ch1.add_child(ch2)

        # title_path不应含根标题
        self.assertEqual(ch1.get_title_path(), "Chapter 1")
        self.assertEqual(ch2.get_title_path(), "Chapter 1 > Section 1.1")
        print(f"  ch1 title_path: '{ch1.get_title_path()}'")
        print(f"  ch2 title_path: '{ch2.get_title_path()}'")

    def test_08_heading_node_parent_titles(self):
        """验证HeadingNode.get_parent_titles()含文档名"""
        root = HeadingNode(level=0, title="MyDoc", raw_title="MyDoc", position=0)
        ch1 = HeadingNode(level=1, title="Chapter 1", raw_title="Chapter 1", position=1)
        ch2 = HeadingNode(level=2, title="Section 1.1", raw_title="Section 1.1", position=2)
        root.add_child(ch1)
        ch1.add_child(ch2)

        # parent_titles应含根标题
        pt = ch2.get_parent_titles()
        self.assertIn("MyDoc", pt, f"parent_titles应含文档名: '{pt}'")
        self.assertIn("Chapter 1", pt, f"parent_titles应含父级: '{pt}'")
        print(f"  ch2 parent_titles: '{pt}'")

        # 一级标题的parent_titles应是文档名
        pt_ch1 = ch1.get_parent_titles()
        self.assertEqual(pt_ch1, "MyDoc",
                         f"一级标题的parent_titles应为文档名: '{pt_ch1}'")
        print(f"  ch1 parent_titles: '{pt_ch1}'")

    # ====== 完整管道测试 ======

    def test_09_full_pipeline_chunk_integrity(self):
        """验证完整管道（编排器+分块器+增强器）输出每个chunk完整性"""
        from app.rag.chunk import ChunkOrchestrator

        orch = ChunkOrchestrator()
        chunks = orch.process_document(
            file_path=TEST_PDF,
            base_metadata=self.base_meta,
        )

        self.assertGreater(len(chunks), 0, "至少生成1个分块")
        print(f"  chunks: {len(chunks)}")

        for c in chunks:
            # 内容非空且有一定长度
            self.assertTrue(c.content.strip(),
                            f"chunk[{c.chunk_index}] 内容为空")
            self.assertGreater(len(c.content), 30,
                               f"chunk[{c.chunk_index}] 内容过短: {len(c.content)}")

            meta = c.metadata
            # 元数据完整性
            self.assertTrue(meta.document_title,
                            f"chunk[{c.chunk_index}] document_title为空")
            self.assertTrue(meta.title_path,
                            f"chunk[{c.chunk_index}] title_path为空")
            self.assertTrue(meta.parent_titles,
                            f"chunk[{c.chunk_index}] parent_titles为空")
            self.assertTrue(meta.document_id,
                            f"chunk[{c.chunk_index}] document_id为空")

            print(f"  chunk[{c.chunk_index}]: {len(c.content)} chars, "
                  f"title='{meta.title}', "
                  f"path='{meta.title_path}', "
                  f"parent='{meta.parent_titles[:50]}'")


if __name__ == "__main__":
    unittest.main(verbosity=2)
