"""Word解析器实际测试 - 创建测试文档验证修复效果"""

import os
import sys
import unittest
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.rag.chunk.parsers.word_parser import WordParser
from app.rag.chunk.models import ParseStatus, DocumentType


class TestWordParserReal(unittest.TestCase):
    """Word解析器实际文档测试"""

    def setUp(self):
        self.parser = WordParser()

    def test_01_create_and_parse_word(self):
        """创建测试Word文档并解析"""
        try:
            from docx import Document

            # 创建测试文档
            doc = Document()

            # 添加标题和内容（模拟PDF的结构）
            doc.add_heading('一、基本信息', level=1)
            doc.add_paragraph('（一）办事事项名称')
            doc.add_paragraph('专业技术人员职业资格考试报名。')
            doc.add_paragraph('（二）报考人员信息')
            doc.add_paragraph('姓    名：张三')
            doc.add_paragraph('工作单位：测试公司')
            doc.add_paragraph('身份证件号码：123456789012345678')

            doc.add_heading('二、告知内容', level=1)
            doc.add_paragraph('（一）证明事项名称')
            doc.add_paragraph('2021年咨询工程师职业资格考试报名证明事项。')
            doc.add_paragraph('（二）设定证明事项的依据')
            doc.add_paragraph('考试职业资格制度规定、考试实施办法。')

            doc.add_heading('三、报考人员承诺', level=1)
            doc.add_paragraph('本人已认真阅读本告知书，对承诺内容及不实承诺的责任已充分知晓。')
            doc.add_paragraph('报考人员签名：张三')
            doc.add_paragraph('承诺日期：2021年03月04日')

            # 保存到临时文件
            with tempfile.NamedTemporaryFile(suffix='.docx', delete=False) as f:
                doc.save(f.name)
                file_path = f.name

            try:
                # 解析文档
                result = self.parser.parse(file_path, {'document_id': 'test-word-001'})

                print("\n" + "=" * 60)
                print("Word解析结果验证")
                print("=" * 60)

                print(f"\n解析状态: {result.parse_status.value}")
                print(f"标题数量: {len(result.headings)}")
                print(f"章节数量: {len(result.sections)}")
                print(f"内容总长度: {len(result.full_content)}")

                print("\n标题列表:")
                for h in result.headings:
                    print(f"  Level {h.level}: {h.title}")

                print("\n章节详情:")
                for sec in result.sections:
                    content_len = sec.end_offset - sec.start_offset
                    print(f"  {sec.heading.title}: {content_len} bytes")

                print("\n章节内容验证:")
                # 验证关键内容存在
                key_content = ['张三', '123456789012345678', '2021年03月04日', '一、基本信息', '二、告知内容', '三、报考人员承诺']
                for content in key_content:
                    found = content in result.full_content
                    print(f"  '{content}': {'保留' if found else '丢失'}")

                # 验证章节偏移量
                print("\n章节偏移量验证:")
                for sec in result.sections:
                    section_content = result.full_content[sec.start_offset:sec.end_offset]
                    # 检查章节标题是否在正确的位置
                    has_title = sec.heading.title in section_content or f"# {sec.heading.title}" in section_content
                    print(f"  Section '{sec.heading.title}': 标题在正确位置={has_title}")

                # 验证测试点
                self.assertEqual(result.parse_status, ParseStatus.SUCCESS)
                self.assertGreater(len(result.headings), 0)
                self.assertIn('张三', result.full_content, "关键内容应保留")
                self.assertIn('一、基本信息', result.full_content, "章节标题应保留")

                print("\n[PASS] Word解析器测试通过")

            finally:
                os.unlink(file_path)

        except ImportError:
            print("[WARN] python-docx未安装，跳过Word测试")


def run_tests():
    """运行测试"""
    print("\n" + "=" * 60)
    print("Word解析器修复验证测试")
    print("=" * 60 + "\n")

    suite = unittest.TestLoader().loadTestsFromTestCase(TestWordParserReal)
    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)

    return result


if __name__ == "__main__":
    run_tests()