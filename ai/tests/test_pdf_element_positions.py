"""测试PDF解析器的元素位置排序
验证表格和图片是否按正确的Y坐标位置插入到内容中

设置 RAG_TEST_DIR 环境变量指定测试目录。
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.rag.chunk.parsers.pdf_parser import PDFParser


def get_test_files():
    """通过环境变量 RAG_TEST_DIR 获取测试文件列表。"""
    base_dir = os.environ.get("RAG_TEST_DIR")
    if not base_dir:
        print("请设置 RAG_TEST_DIR 环境变量指定测试目录")
        return []
    return [
        os.path.join(base_dir, "SampleApp 部署指引文档.pdf"),
        os.path.join(base_dir, "RAG分块配置方案.pdf"),
        os.path.join(base_dir, "Ollama 极速使用手册.pdf"),
    ]


def test_pdf_element_positions():
    """测试PDF元素位置排序"""
    parser = PDFParser()

    test_files = get_test_files()

    for test_file in test_files:
        if not os.path.exists(test_file):
            print(f"文件不存在: {test_file}")
            continue

        print(f"\n{'='*60}")
        print(f"测试文件: {os.path.basename(test_file)}")
        print('='*60)

        result = parser.parse(test_file, {"document_id": "test-id"})

        print(f"解析状态: {result.parse_status.value}")
        print(f"总页数: {result.metadata.get('total_pages', 0)}")
        print(f"标题数: {len(result.headings)}")
        print(f"章节数: {len(result.sections)}")
        print(f"表格数: {len(result.tables)}")
        print(f"图片数: {len(result.images)}")
        print(f"内容长度: {len(result.full_content)}")

        # 检查内容中表格和图片的位置
        content = result.full_content

        # 找出所有表格和图片标记的位置
        table_positions = []
        image_positions = []

        lines = content.split('\n')
        for i, line in enumerate(lines):
            if line.startswith('|') and '|' in line:
                table_positions.append(i)
            if '![图片]' in line or '![' in line:
                image_positions.append(i)

        print(f"\n内容分析:")
        print(f"- 表格行数: {len(table_positions)}")
        print(f"- 图片行数: {len(image_positions)}")

        # 显示内容片段（第一个表格前后）
        if table_positions:
            first_table_line = table_positions[0]
            start = max(0, first_table_line - 3)
            end = min(len(lines), first_table_line + 5)
            print(f"\n第一个表格前后内容 (行 {start}-{end}):")
            for i in range(start, end):
                prefix = "[表格]" if i in table_positions else ""
                prefix = "[图片]" if i in image_positions else prefix
                print(f"  {i}: {prefix} {lines[i][:80]}...")

        # 显示前100行内容概览
        print(f"\n前50行内容概览:")
        for i, line in enumerate(lines[:50]):
            if line.strip():
                marker = ""
                if line.startswith('|'):
                    marker = "[T]"
                elif '![' in line:
                    marker = "[I]"
                elif line.startswith('#'):
                    marker = "[H]"
                print(f"  {i}: {marker} {line[:100]}")


if __name__ == "__main__":
    test_pdf_element_positions()