"""Native解析器分块测试 - 验证元数据层级绑定

问题: 标题 + 目录层级丢失，没有绑定到每个分片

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

from app.rag.chunk.orchestrator import ChunkOrchestrator
from app.rag.chunk.config.chunk_config import ChunkConfig


def test_native_parser_chunking():
    """测试native解析器分块并验证元数据"""

    base_dir = os.environ.get("RAG_TEST_DIR")
    if not base_dir:
        logger.error("请设置 RAG_TEST_DIR 环境变量指定测试目录")
        return
    test_file = os.path.join(base_dir, "SampleApp 部署指引文档.pdf")

    if not os.path.exists(test_file):
        logger.error(f"测试文件不存在: {test_file}")
        return

    logger.info(f"开始测试文件: {test_file}")
    logger.info("=" * 60)

    # 使用编排器处理（强制使用native解析器）
    orchestrator = ChunkOrchestrator()

    chunks = orchestrator.process_document(
        file_path=test_file,
        base_metadata={
            "document_id": "test-doc-001",
            "document_name": "SampleApp 部署指引文档",
            "knowledge_base_id": "test-kb-001",
        },
        parser_override="native",  # 强制使用native解析器
        progress_callback=lambda c, t, m: logger.info(f"进度: {c}% - {m}")
    )

    logger.info(f"\n最终分块数: {len(chunks)}")
    logger.info("=" * 60)

    # 验证元数据完整性
    logger.info("\n[元数据完整性验证]")
    logger.info("-" * 40)

    required_fields = [
        "document_id", "document_name", "knowledge_base_id",
        "chunk_id", "chunk_index",
        "title", "title_level", "title_path", "parent_titles",
        "document_title",
        "content_type", "content_length",
        "page_number", "section_index",
    ]

    missing_stats = {}
    for field in required_fields:
        missing_count = 0
        for chunk in chunks:
            meta = chunk.metadata.__dict__ if hasattr(chunk.metadata, '__dict__') else chunk.metadata
            if field not in meta or meta.get(field) is None or meta.get(field) == "":
                missing_count += 1
        missing_stats[field] = missing_count
        if missing_count > 0:
            logger.warning(f"  {field}: {missing_count}/{len(chunks)} 分块缺失")
        else:
            logger.success(f"  {field}: ✓ 全部存在")

    # 详细检查前5个分块的元数据
    logger.info("\n[分块元数据详情]")
    logger.info("-" * 40)

    for i, chunk in enumerate(chunks[:5]):
        meta = chunk.metadata.__dict__ if hasattr(chunk.metadata, '__dict__') else chunk.metadata

        logger.info(f"\n=== Chunk[{i}] ===")
        logger.info(f"  内容开头（前100字符）:")
        logger.info(f"  {chunk.content[:100]}...")
        logger.info(f"  内容长度: {len(chunk.content)}")

        # 层级上下文（核心检查）
        logger.info(f"\n  [层级上下文 - 核心验证]")
        logger.info(f"    document_title: {meta.get('document_title', 'N/A')}")
        logger.info(f"    title: {meta.get('title', 'N/A')}")
        logger.info(f"    title_level: {meta.get('title_level', 'N/A')}")
        logger.info(f"    title_path: {meta.get('title_path', 'N/A')}")
        logger.info(f"    parent_titles: {meta.get('parent_titles', 'N/A')}")

        # 基础标识
        logger.info(f"\n  [基础标识]")
        logger.info(f"    document_id: {meta.get('document_id', 'N/A')}")
        logger.info(f"    document_name: {meta.get('document_name', 'N/A')}")
        logger.info(f"    knowledge_base_id: {meta.get('knowledge_base_id', 'N/A')}")
        logger.info(f"    chunk_id: {meta.get('chunk_id', 'N/A')}")
        logger.info(f"    chunk_index: {meta.get('chunk_index', 'N/A')}")

        # 内容属性
        logger.info(f"\n  [内容属性]")
        logger.info(f"    content_type: {meta.get('content_type', 'N/A')}")
        logger.info(f"    content_length: {meta.get('content_length', 'N/A')}")

        # 位置信息
        logger.info(f"\n  [位置信息]")
        logger.info(f"    page_number: {meta.get('page_number', 'N/A')}")
        logger.info(f"    section_index: {meta.get('section_index', 'N/A')}")
        logger.info(f"    start_offset: {meta.get('start_offset', 'N/A')}")
        logger.info(f"    end_offset: {meta.get('end_offset', 'N/A')}")

        # 表格/图片标记
        logger.info(f"\n  [结构化元素标记]")
        logger.info(f"    has_table: {meta.get('has_table', 'N/A')}")
        logger.info(f"    has_image: {meta.get('has_image', 'N/A')}")
        logger.info(f"    has_equation: {meta.get('has_equation', 'N/A')}")

    # 对标飞书知识库要求：验证是否满足技术文档规范
    logger.info("\n" + "=" * 60)
    logger.info("[对标技术文档4.3元数据规范验证]")
    logger.info("-" * 40)

    critical_fields = ["title", "title_path", "parent_titles", "document_title"]
    critical_missing = sum(1 for f in critical_fields if missing_stats.get(f, 0) > 0)

    if critical_missing == 0:
        logger.success("✓ 核心层级元数据全部存在，符合技术文档规范")
    else:
        logger.error(f"✗ 核心层级元数据缺失，不符合技术文档规范！")
        logger.error(f"  缺失字段: {[f for f in critical_fields if missing_stats.get(f, 0) > 0]}")

    # 验证内容是否包含Markdown层级标题（技术文档6.2要求）
    logger.info("\n[内容Markdown格式验证]")
    logger.info("-" * 40)

    md_heading_count = 0
    for chunk in chunks[:5]:
        if chunk.content.strip().startswith("#"):
            md_heading_count += 1
            logger.info(f"  Chunk[{chunks.index(chunk)}] 包含Markdown标题: {chunk.content[:50]}...")

    if md_heading_count > 0:
        logger.success(f"✓ {md_heading_count}个分块包含Markdown层级标题")
    else:
        logger.warning("✗ 无分块包含Markdown层级标题，可能丢失目录结构")

    return chunks


if __name__ == "__main__":
    logger.info("Native解析器分块测试开始")
    logger.info("=" * 60)

    chunks = test_native_parser_chunking()

    logger.info("\n测试完成")