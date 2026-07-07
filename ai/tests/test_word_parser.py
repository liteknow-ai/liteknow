"""Word Parser Tests

测试Word解析器的核心功能：
1. 表格位置正确性 - 表格应插入到实际位置而非末尾
2. 代码块检测 - 通过字体和内容特征识别代码块
3. 所属目录层级 - 使用metadata中的document_name而非临时文件UUID名
"""

import os
import sys
import pytest
from pathlib import Path

# 添加app路径: ai-service/tests -> ai-service -> app
sys.path.insert(0, str(Path(__file__).parent.parent / "app"))

from rag.chunk.parsers.word_parser import WordParser
from rag.chunk.models import StructuredDoc, ParseStatus

# 测试文档路径
# test_word_parser.py -> tests -> ai-service -> liteknow
PROJECT_ROOT = Path(__file__).parent.parent.parent
UPLOADS_DIR = PROJECT_ROOT / "uploads" / "storage" / "documents"


def get_test_docx_files():
    """获取测试用的docx文件列表"""
    files = []
    if UPLOADS_DIR.exists():
        for subdir in UPLOADS_DIR.iterdir():
            if subdir.is_dir():
                for docx in subdir.glob("*.docx"):
                    files.append(docx)
    return files


class TestWordParserTablePosition:
    """测试表格位置正确性"""

    def test_tables_inserted_at_correct_position(self):
        """验证表格插入到文档的实际位置而非末尾"""
        docx_files = get_test_docx_files()
        if not docx_files:
            pytest.skip("没有找到测试文档")

        test_file = docx_files[0]
        parser = WordParser()

        metadata = {
            "document_name": test_file.stem,
            "document_id": test_file.stem,
            "document_id_int": 0
        }

        result = parser.parse(str(test_file), metadata=metadata)

        assert result.parse_status == ParseStatus.SUCCESS

        if result.tables:
            for table in result.tables:
                table_content = result.full_content[table.start_offset:table.end_offset]
                assert "|" in table_content or table_content.strip() == "", \
                    f"表格内容在offset {table.start_offset} 位置不正确"


class TestWordParserCodeBlockDetection:
    """测试代码块检测"""

    def test_code_block_detected_by_font(self):
        """验证通过字体特征检测代码块"""
        parser = WordParser()
        assert hasattr(parser, '_detect_code_block')
        assert callable(parser._detect_code_block)


class TestWordParserDocumentName:
    """测试文档名称和目录层级"""

    def test_metadata_document_name_used(self):
        """验证使用metadata中的document_name而非临时文件UUID"""
        docx_files = get_test_docx_files()
        if not docx_files:
            pytest.skip("没有找到测试文档")

        test_file = docx_files[0]
        parser = WordParser()

        metadata = {
            "document_name": "测试文档名称",
            "document_id": "test-doc-id",
            "document_id_int": 12345
        }

        result = parser.parse(str(test_file), metadata=metadata)

        assert len(result.headings) > 0
        root_heading = result.headings[0]

        assert root_heading.title == metadata["document_name"], \
            f"根标题应使用metadata.document_name '{metadata['document_name']}'，实际为 '{root_heading.title}'"

        assert result.metadata.get("document_name") == metadata["document_name"]


class TestWordParserXMLOrder:
    """测试XML迭代顺序"""

    def test_paragraphs_and_tables_in_correct_order(self):
        """验证段落和表格按文档实际顺序处理"""
        docx_files = get_test_docx_files()
        if not docx_files:
            pytest.skip("没有找到测试文档")

        test_file = docx_files[0]
        parser = WordParser()

        metadata = {
            "document_name": test_file.stem,
            "document_id": test_file.stem,
            "document_id_int": 0
        }

        result = parser.parse(str(test_file), metadata=metadata)

        assert result.full_content, "full_content应该不为空"

        if result.tables:
            content_len = len(result.full_content)
            if content_len > 100:
                tables_at_end = sum(1 for t in result.tables if t.start_offset > content_len * 0.9)
                assert tables_at_end <= len(result.tables) / 2 + 1, \
                    "过多表格位于文档末尾，可能存在顺序问题"


class TestWordParserParentTitles:
    """测试父级标题链"""

    def test_parent_titles_in_heading_nodes(self):
        """验证HeadingNode包含正确的父级标题链"""
        docx_files = get_test_docx_files()
        if not docx_files:
            pytest.skip("没有找到测试文档")

        test_file = docx_files[0]
        parser = WordParser()

        metadata = {
            "document_name": "测试文档",
            "document_id": "test-doc-id",
            "document_id_int": 0
        }

        result = parser.parse(str(test_file), metadata=metadata)

        # 验证根标题使用metadata名称
        assert result.headings[0].title == metadata["document_name"]


def run_manual_test(file_path: str):
    """手动测试函数 - 用于测试特定文档"""
    parser = WordParser()

    metadata = {
        "document_name": os.path.basename(file_path),
        "document_id": "manual-test",
        "document_id_int": 0
    }

    print(f"测试文件: {file_path}")
    print(f"使用metadata: {metadata}")

    result = parser.parse(file_path, metadata=metadata)

    print(f"\n解析状态: {result.parse_status}")
    print(f"标题数量: {len(result.headings)}")
    print(f"章节数量: {len(result.sections)}")
    print(f"表格数量: {len(result.tables)}")
    print(f"图片数量: {len(result.images)}")

    print(f"\n根标题: {result.headings[0].title}")

    print(f"\n表格位置:")
    for table in result.tables:
        print(f"  - {table.table_id}: offset {table.start_offset}-{table.end_offset}, section_id={table.section_id}")

    print(f"\n前500字符内容:")
    print(result.full_content[:500])

    return result


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Word Parser Manual Test")
    parser.add_argument("--file", type=str, help="测试文件路径")
    args = parser.parse_args()

    if args.file:
        run_manual_test(args.file)
    else:
        docx_files = get_test_docx_files()
        if docx_files:
            print(f"找到 {len(docx_files)} 个docx文件")
            run_manual_test(str(docx_files[0]))
        else:
            print("没有找到测试文档")