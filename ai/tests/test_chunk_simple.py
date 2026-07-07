"""简化版分块逻辑测试 - 直接测试核心模块（绕过完整导入链）"""

import os
import sys
import tempfile

# 测试结果汇总
results = {"passed": 0, "failed": 0, "tests": []}


def test(name, condition, msg=""):
    """测试断言"""
    if condition:
        results["passed"] += 1
        results["tests"].append(("PASS", name))
        print(f"[PASS] {name}")
    else:
        results["failed"] += 1
        results["tests"].append(("FAIL", name))
        print(f"[FAIL] {name}: {msg}")


def run_tests():
    """运行简化测试"""

    print("\n" + "="*60)
    print("RAG分块逻辑简化测试")
    print("="*60 + "\n")

    # 添加chunk模块路径
    base_path = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    chunk_path = os.path.join(base_path, "app", "rag", "chunk")
    sys.path.insert(0, chunk_path)

    # ========== 测试1: 数据模型导入（直接导入models.py） ==========
    try:
        # 直接导入，避免触发__init__.py
        import importlib.util
        spec = importlib.util.spec_from_file_location("models", os.path.join(chunk_path, "models.py"))
        models = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(models)

        DocumentType = models.DocumentType
        ParseStatus = models.ParseStatus
        HeadingNode = models.HeadingNode
        SectionIndex = models.SectionIndex
        TableIndex = models.TableIndex
        ImageIndex = models.ImageIndex
        EquationIndex = models.EquationIndex
        StructuredDoc = models.StructuredDoc
        ChunkMetadata = models.ChunkMetadata
        Chunk = models.Chunk
        generate_chunk_id = models.generate_chunk_id

        test("数据模型导入", True)
    except Exception as e:
        test("数据模型导入", False, str(e))
        print_results()
        return

    # ========== 测试2: HeadingNode标题链 ==========
    try:
        root = HeadingNode(level=1, title="root", raw_title="root", position=0)
        child1 = HeadingNode(level=2, title="child1", raw_title="child1", position=100)
        child2 = HeadingNode(level=3, title="child2", raw_title="child2", position=200)

        root.add_child(child1)
        child1.add_child(child2)

        title_path = child2.get_title_path()
        test("HeadingNode标题路径", title_path == "root > child1 > child2", title_path)

        parent_titles = child2.get_parent_titles()
        test("HeadingNode父标题链", parent_titles == "root > child1", parent_titles)
    except Exception as e:
        test("HeadingNode标题链", False, str(e))

    # ========== 测试3: StructuredDoc构建 ==========
    try:
        heading = HeadingNode(level=1, title="doc", raw_title="doc", position=0)
        section = SectionIndex(section_id="s1", heading=heading, start_offset=0, end_offset=100)
        table = TableIndex(table_id="t1", table_type="embedded", header="A|B", start_offset=50, end_offset=80)

        doc = StructuredDoc(
            document_type=DocumentType.WORD,
            parse_status=ParseStatus.SUCCESS,
            headings=[heading],
            sections=[section],
            tables=[table],
        )

        test("StructuredDoc构建", doc.document_type == DocumentType.WORD)
        test("StructuredDoc章节查找", doc.get_section_by_offset(50) is not None)
        test("StructuredDoc表格标题路径", doc.build_table_title_path(table) != "")
    except Exception as e:
        test("StructuredDoc构建", False, str(e))

    # ========== 测试4: ChunkMetadata完整性 ==========
    try:
        metadata = ChunkMetadata(
            document_id="doc-001",
            document_name="test.md",
            knowledge_base_id="kb-001",
            chunk_index=0,
            title="Chapter1",
            title_level=1,
            title_path="doc > Chapter1",
            content_type="section",
            content_length=500,
        )

        chunk = Chunk(content="content", chunk_index=0, metadata=metadata)

        test("ChunkMetadata构建", metadata.document_id == "doc-001")
        test("Chunk构建", chunk.content == "content")

        chunk_dict = chunk.to_dict()
        test("Chunk.to_dict", chunk_dict.get("content") == "content")
    except Exception as e:
        test("ChunkMetadata构建", False, str(e))

    # ========== 测试5: chunk_id生成 ==========
    try:
        chunk_id = generate_chunk_id("doc-001", 0, "content")
        test("chunk_id生成", chunk_id.startswith("doc-001-chunk-"), chunk_id)
        test("chunk_id唯一性", len(chunk_id) > 20, chunk_id)
    except Exception as e:
        test("chunk_id生成", False, str(e))

    # ========== 测试6: Excel解析器 ==========
    try:
        import pandas as pd

        spec = importlib.util.spec_from_file_location(
            "excel_parser", os.path.join(chunk_path, "parsers", "excel_parser.py")
        )
        excel_parser = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(excel_parser)

        ExcelParser = excel_parser.ExcelParser

        with tempfile.NamedTemporaryFile(suffix='.xlsx', delete=False) as f:
            df = pd.DataFrame({'name': ['A', 'B'], 'age': [1, 2]})
            df.to_excel(f.name, sheet_name='Sheet1', index=False)
            file_path = f.name

        try:
            parser = ExcelParser()
            doc = parser.parse(file_path, {"document_id": "excel-test"})

            test("ExcelParser文档类型", doc.document_type == DocumentType.EXCEL)
            test("ExcelParser表格数量", len(doc.tables) >= 1)
            test("ExcelParser表格内容", doc.tables[0].rows_data is not None)
        finally:
            os.unlink(file_path)
    except ImportError as e:
        test("ExcelParser测试", False, f"missing dependency: {e}")
    except Exception as e:
        test("ExcelParser测试", False, str(e))

    # ========== 测试7: Markdown解析器 ==========
    try:
        spec = importlib.util.spec_from_file_location(
            "markdown_parser", os.path.join(chunk_path, "parsers", "markdown_parser.py")
        )
        md_parser = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(md_parser)

        MarkdownParser = md_parser.MarkdownParser

        content = """# Level1

text1

## Level2

text2

### Level3

text3
"""

        with tempfile.NamedTemporaryFile(suffix='.md', delete=False, mode='w', encoding='utf-8') as f:
            f.write(content)
            file_path = f.name

        try:
            parser = MarkdownParser()
            doc = parser.parse(file_path, {"document_id": "md-test"})

            test("MarkdownParser文档类型", doc.document_type == DocumentType.MARKDOWN)
            test("MarkdownParser标题层级", len(doc.headings) >= 3)
            test("MarkdownParser标题树", doc.headings[0].level == 1)
        finally:
            os.unlink(file_path)
    except Exception as e:
        test("MarkdownParser测试", False, str(e))

    # ========== 测试8: Text解析器 ==========
    try:
        spec = importlib.util.spec_from_file_location(
            "text_parser", os.path.join(chunk_path, "parsers", "text_parser.py")
        )
        text_parser = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(text_parser)

        TextParser = text_parser.TextParser

        content = "text content line1\nline2\nline3"

        with tempfile.NamedTemporaryFile(suffix='.txt', delete=False, mode='w', encoding='utf-8') as f:
            f.write(content)
            file_path = f.name

        try:
            parser = TextParser()
            doc = parser.parse(file_path, {"document_id": "txt-test"})

            test("TextParser文档类型", doc.document_type == DocumentType.TEXT)
            test("TextParser内容非空", len(doc.full_content) > 0)
        finally:
            os.unlink(file_path)
    except Exception as e:
        test("TextParser测试", False, str(e))

    # ========== 测试9: ChunkConfig导入 ==========
    try:
        spec = importlib.util.spec_from_file_location(
            "chunk_config", os.path.join(chunk_path, "config", "chunk_config.py")
        )
        config_module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(config_module)

        ChunkConfig = config_module.ChunkConfig

        cfg = ChunkConfig()
        test("ChunkConfig默认值", cfg.max_chunk_size == 2000)
        test("ChunkConfig表格配置", cfg.table_row_overlap == 2)

        cfg2 = ChunkConfig(max_chunk_size=1000, table_row_overlap=5)
        test("ChunkConfig自定义", cfg2.max_chunk_size == 1000)
    except Exception as e:
        test("ChunkConfig测试", False, str(e))

    # ========== 测试10: MarkdownFormatter ==========
    try:
        spec = importlib.util.spec_from_file_location(
            "markdown_formatter", os.path.join(chunk_path, "markdown_formatter.py")
        )
        formatter_module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(formatter_module)

        MarkdownFormatter = formatter_module.MarkdownFormatter

        table = TableIndex(
            table_id="t1",
            table_type="embedded",
            header="A|B",
            rows_data=[["A", "B"], ["1", "2"]],
            start_offset=0,
            end_offset=50,
        )

        md_table = MarkdownFormatter.format_table(table)
        test("MarkdownFormatter表格", "|" in md_table and "---" in md_table)

        heading = HeadingNode(level=2, title="Title", raw_title="## Title", position=0)
        md_heading = MarkdownFormatter.format_heading(heading)
        test("MarkdownFormatter标题", md_heading == "## Title")
    except Exception as e:
        test("MarkdownFormatter测试", False, str(e))

    # ========== 测试11: StrategyConfig导入 ==========
    try:
        spec = importlib.util.spec_from_file_location(
            "strategy_config", os.path.join(chunk_path, "config", "strategy_config.py")
        )
        strategy_module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(strategy_module)

        StrategyConfig = strategy_module.StrategyConfig

        cfg = StrategyConfig()
        test("StrategyConfig优先级顺序", cfg.priority_order.get("table_atomic") == 1)
        test("StrategyConfig降级策略", cfg.fallback_strategy == "paragraph")
    except Exception as e:
        test("StrategyConfig测试", False, str(e))

    print_results()


def print_results():
    """打印测试结果"""
    print("\n" + "="*60)
    print(f"Test Results: PASS {results['passed']}/{results['passed']+results['failed']}")
    print("="*60)

    if results["failed"] > 0:
        print("\nFailed tests:")
        for status, name in results["tests"]:
            if status == "FAIL":
                print(f"  [{status}] {name}")

    print()


if __name__ == "__main__":
    run_tests()