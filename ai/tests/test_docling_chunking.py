"""Docling 解析器分块测试 - 调试内容丢失问题

设置 RAG_TEST_DIR 环境变量指定测试目录。
"""
import os
import sys
from loguru import logger

# 配置日志
logger.remove()
logger.add(sys.stderr, level="DEBUG")

# 添加项目路径
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.rag.parser.external.docling_parser import DoclingParser
from app.rag.chunk.config.chunk_config import ParserConfig, ChunkConfig
from app.rag.chunk.chunkers.chunker_factory import ChunkerFactory
from app.rag.chunk.orchestrator import ChunkOrchestrator


def _get_test_file() -> str | None:
    """通过环境变量 RAG_TEST_DIR 获取测试文件路径。"""
    base_dir = os.environ.get("RAG_TEST_DIR")
    if not base_dir:
        logger.error("请设置 RAG_TEST_DIR 环境变量指定测试目录")
        return None
    return os.path.join(base_dir, "SampleApp 部署指引文档.pdf")


def test_docling_parse_content_order():
    """测试Docling解析后的内容顺序"""

    test_file = _get_test_file()
    if not test_file:
        return

    if not os.path.exists(test_file):
        logger.error(f"测试文件不存在: {test_file}")
        return

    logger.info(f"开始测试文件: {test_file}")
    logger.info("=" * 60)

    # Step 1: 使用Docling解析器解析
    logger.info("\n[Step 1] Docling解析")
    config = ParserConfig.from_settings()
    config.type = "docling"  # 强制使用Docling

    parser = DoclingParser(config)

    # 解析文档
    structured_doc = parser.parse(
        file_path=test_file,
        metadata={"test": "docling_order_test"},
        progress_callback=lambda c, t, m: logger.info(f"  进度: {c}/{t} - {m}")
    )

    logger.info(f"\n解析状态: {structured_doc.parse_status}")
    logger.info(f"完整内容长度: {len(structured_doc.full_content)} 字符")
    logger.info(f"标题数量: {len(structured_doc.headings)}")
    logger.info(f"章节数量: {len(structured_doc.sections)}")
    logger.info(f"表格数量: {len(structured_doc.tables)}")

    # Step 2: 检查内容开头
    logger.info("\n[Step 2] 检查内容开头（前500字符）")
    logger.info("-" * 40)
    content_preview = structured_doc.full_content[:500]
    logger.info(f"\n{content_preview}")
    logger.info("-" * 40)

    # 检查是否以文档标题开头
    first_line = structured_doc.full_content.split('\n')[0] if structured_doc.full_content else ""
    logger.info(f"\n第一行内容: {first_line}")

    # Step 3: 检查标题顺序
    logger.info("\n[Step 3] 标题层级顺序")
    for i, heading in enumerate(structured_doc.headings[:10]):
        logger.info(f"  [{i}] Level={heading.level}, Title={heading.title}, Position={heading.position}")

    # Step 4: 检查章节顺序
    logger.info("\n[Step 4] 章节顺序")
    for i, section in enumerate(structured_doc.sections[:5]):
        logger.info(f"  [{i}] {section.section_id}, Heading={section.heading.title if section.heading else 'N/A'}")
        logger.info(f"      Offset: {section.start_offset} - {section.end_offset}")
        # 打印章节内容开头
        section_content = structured_doc.full_content[section.start_offset:section.start_offset+200]
        logger.info(f"      内容开头: {section_content[:100]}...")

    # Step 5: 分块测试
    logger.info("\n[Step 5] 分块测试")
    chunk_config = ChunkConfig.from_settings()
    chunker_factory = ChunkerFactory()

    # 使用structured_hierarchy分块器
    chunker = chunker_factory.get_chunker_by_name("structured_hierarchy")
    chunks = chunker.chunk(structured_doc, chunk_config)

    logger.info(f"\n分块数量: {len(chunks)}")

    # 检查前5个分块的内容开头
    logger.info("\n[Step 6] 分块内容顺序检查")
    for i, chunk in enumerate(chunks[:5]):
        logger.info(f"\n  === Chunk[{i}] ===")
        logger.info(f"  ID: {chunk.chunk_id}")
        logger.info(f"  索引: {chunk.chunk_index}")
        logger.info(f"  内容长度: {len(chunk.content)}")
        logger.info(f"  内容开头（前200字符）:")
        logger.info(f"  {chunk.content[:200]}...")

        # 检查元数据
        if hasattr(chunk, 'metadata') and chunk.metadata:
            logger.info(f"  元数据:")
            meta = chunk.metadata.__dict__ if hasattr(chunk.metadata, '__dict__') else chunk.metadata
            for k, v in meta.items():
                if k in ['heading_path', 'section_title', 'chunk_type', 'position']:
                    logger.info(f"    {k}: {v}")

    # Step 7: 对比第一个分块与文档开头
    logger.info("\n[Step 7] 对比分析")
    if chunks:
        first_chunk_content = chunks[0].content[:100]
        doc_start_content = structured_doc.full_content[:100]

        logger.info(f"\n文档开头: {doc_start_content}")
        logger.info(f"第0分块开头: {first_chunk_content}")

        if first_chunk_content == doc_start_content:
            logger.success("✓ 第0分块内容与文档开头一致")
        else:
            logger.error("✗ 第0分块内容与文档开头不一致！")

            # 查找第0分块内容在文档中的位置
            pos = structured_doc.full_content.find(first_chunk_content[:50])
            if pos > 0:
                logger.warning(f"  第0分块内容出现在文档位置: {pos}")
                logger.warning(f"  文档前{pos}字符被丢失！")
            else:
                logger.warning("  第0分块内容不在文档中（可能来源于其他地方）")


def test_orchestrator_full_flow():
    """测试完整编排流程"""

    test_file = _get_test_file()
    if not test_file:
        return

    logger.info("\n" + "=" * 60)
    logger.info("完整编排流程测试")
    logger.info("=" * 60)

    # 使用编排器处理
    orchestrator = ChunkOrchestrator()

    chunks = orchestrator.process_document(
        file_path=test_file,
        base_metadata={"test": "orchestrator_test"},
        parser_override="docling",  # 强制使用Docling
        progress_callback=lambda c, t, m: logger.info(f"进度: {c}% - {m}")
    )

    logger.info(f"\n最终分块数: {len(chunks)}")

    # 检查前3个分块
    for i, chunk in enumerate(chunks[:3]):
        logger.info(f"\n=== Chunk[{i}] ===")
        logger.info(f"内容开头: {chunk.content[:150]}...")


if __name__ == "__main__":
    logger.info("Docling解析器分块测试开始")
    logger.info("=" * 60)

    # 测试1: 检查解析内容顺序
    test_docling_parse_content_order()

    # 测试2: 完整编排流程
    test_orchestrator_full_flow()

    logger.info("\n测试完成")