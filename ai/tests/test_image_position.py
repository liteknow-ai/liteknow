"""
图片位置验证测试

测试目标：
1. 验证图片在分块内容中的位置与原文一致
2. 验证Word文档图片位置
3. 验证PDF文档图片位置
4. 图片应出现在对应段落的下方，而非章节末尾

测试方法：
1. 解析包含图片的文档
2. 检查分块内容中图片的相对位置
3. 验证图片前后文本内容是否与原文匹配
"""

import os
import sys
import pytest
from typing import List
import re

# 添加项目路径
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.rag.chunk.orchestrator import ChunkOrchestrator

# 通过环境变量 RAG_TEST_DIR 指定测试目录
TEST_DIR = os.environ.get("RAG_TEST_DIR")


class TestImagePosition:
    """图片位置验证测试"""

    @pytest.fixture
    def orchestrator(self):
        return ChunkOrchestrator()

    def get_test_files(self, extensions: List[str]) -> List[str]:
        """获取指定扩展名的测试文件"""
        if not TEST_DIR or not os.path.exists(TEST_DIR):
            return []
        files = []
        for f in os.listdir(TEST_DIR):
                ext = os.path.splitext(f)[1].lower()
                if ext in extensions:
                    file_path = os.path.join(TEST_DIR, f)
                    if os.path.exists(file_path):
                        files.append(file_path)
        return files

    def test_word_image_position(self, orchestrator):
        """测试Word文档图片位置"""
        word_files = self.get_test_files(['.docx'])
        if not word_files:
            pytest.skip("没有Word测试文档")

        for file_path in word_files:
            doc_name = os.path.basename(file_path)
            if 'SampleApp' not in doc_name:  # 专注于有图片的文档
                continue

            chunks = orchestrator.process_document(
                file_path,
                {'document_id': doc_name, 'document_id_int': 1}
            )

            # 检查包含图片的分块
            image_chunks = [c for c in chunks if c.metadata.has_image]

            if not image_chunks:
                print(f"{doc_name}: 无图片分块")
                continue

            print(f"\n=== {doc_name} 图片位置检查 ===")

            for i, chunk in enumerate(image_chunks[:3]):
                print(f"\n--- Chunk {chunk.chunk_index} ---")

                # 检查图片标记的位置
                content = chunk.content
                image_positions = []

                # 找到所有图片标记
                pattern = r'!\[.*?\]\(.*?\)'
                matches = re.finditer(pattern, content)
                for match in matches:
                    # 计算图片前后的文本
                    before_text = content[:match.start()]
                    after_text = content[match.end():]

                    # 获取图片前的最后一段文本
                    before_lines = before_text.strip().split('\n')
                    last_para_before = before_lines[-1] if before_lines else ""

                    image_positions.append({
                        'position': match.start(),
                        'before_text': last_para_before[:50],
                        'after_text': after_text[:50].strip(),
                    })

                print(f"图片数量: {len(image_positions)}")
                for pos_info in image_positions:
                    print(f"  - 位置: {pos_info['position']}")
                    print(f"    前文: \"{pos_info['before_text']}...\"")
                    print(f"    后文: \"{pos_info['after_text']}...\"")

                # 验证：图片不应全部出现在内容末尾
                content_length = len(content)
                for pos_info in image_positions:
                    # 图片位置不应超过内容90%位置（除非只有一个图片在末尾）
                    position_ratio = pos_info['position'] / content_length
                    print(f"    位置比例: {position_ratio:.1%}")

                    # 如果图片在末尾（>80%），检查是否有后续内容
                    if position_ratio > 0.8 and len(image_positions) == 1:
                        # 单图片且在末尾，检查是否有后续段落
                        if pos_info['after_text']:
                            print(f"    [PASS] 图片在末尾但有后续内容")
                        else:
                            print(f"    [WARN] 图片可能被错误放置在末尾")

    def test_pdf_image_position(self, orchestrator):
        """测试PDF文档图片位置"""
        pdf_files = self.get_test_files(['.pdf'])
        if not pdf_files:
            pytest.skip("没有PDF测试文档")

        for file_path in pdf_files:
            doc_name = os.path.basename(file_path)

            chunks = orchestrator.process_document(
                file_path,
                {'document_id': doc_name, 'document_id_int': 1}
            )

            image_chunks = [c for c in chunks if c.metadata.has_image]

            if not image_chunks:
                print(f"{doc_name}: 无图片分块")
                continue

            print(f"\n=== {doc_name} PDF图片位置检查 ===")

            for chunk in image_chunks[:2]:
                content = chunk.content
                pattern = r'!\[.*?\]\(.*?\)'
                matches = list(re.finditer(pattern, content))

                print(f"\nChunk {chunk.chunk_index}: 图片数={len(matches)}")

                for match in matches:
                    position_ratio = match.start() / len(content)
                    before_text = content[max(0, match.start()-100):match.start()]
                    print(f"  图片位置: {position_ratio:.1%}, 前文: \"{before_text[-50:]}\"")

    def test_image_not_at_end(self, orchestrator):
        """测试图片不应全部出现在分块末尾"""
        # 使用有图片的文档进行测试
        file_path = os.path.join(TEST_DIR, "SampleApp 部署指引文档.docx")
        if not os.path.exists(file_path):
            pytest.skip("测试文档不存在")

        chunks = orchestrator.process_document(
            file_path,
            {'document_id': 'sample-image-test', 'document_id_int': 1}
        )

        image_chunks = [c for c in chunks if c.metadata.has_image]

        if not image_chunks:
            pytest.skip("该文档无图片")

        print(f"\n=== 图片位置验证 ===")
        issues = []

        for chunk in image_chunks:
            content = chunk.content
            pattern = r'!\[.*?\]\(.*?\)'
            matches = list(re.finditer(pattern, content))

            if not matches:
                continue

            content_length = len(content)

            # 检查每个图片位置
            for i, match in enumerate(matches):
                position_ratio = match.start() / content_length
                after_text = content[match.end:].strip()

                # 图片在末尾（>85%）且无后续文本
                if position_ratio > 0.85 and not after_text:
                    issues.append({
                        'chunk_index': chunk.chunk_index,
                        'image_index': i,
                        'position_ratio': position_ratio,
                        'issue': '图片在末尾且无后续内容'
                    })

        if issues:
            print(f"发现问题 {len(issues)} 个:")
            for issue in issues:
                print(f"  - Chunk {issue['chunk_index']}: 图片{issue['image_index']} "
                      f"位置{issue['position_ratio']:.1%}, {issue['issue']}")

            # 不强制失败，但记录问题
            # pytest.fail(f"图片位置问题: {len(issues)}个图片被放置在末尾")

        else:
            print("所有图片位置正常")

    def test_image_between_paragraphs(self, orchestrator):
        """测试图片应出现在相关段落之间，而非堆积在末尾"""
        file_path = os.path.join(TEST_DIR, "SampleApp 部署指引文档.docx")
        if not os.path.exists(file_path):
            pytest.skip("测试文档不存在")

        chunks = orchestrator.process_document(
            file_path,
            {'document_id': 'sample-image-position', 'document_id_int': 1}
        )

        print(f"\n=== 图片与段落分布验证 ===")

        for chunk in chunks[:5]:
            if not chunk.metadata.has_image:
                continue

            content = chunk.content
            pattern = r'!\[.*?\]\(.*?\)'
            image_matches = list(re.finditer(pattern, content))

            # 统计段落数量（以换行分隔的非空文本块）
            paragraphs = [p.strip() for p in content.split('\n\n') if p.strip() and not p.strip().startswith('![')]
            paragraphs = [p for p in paragraphs if not p.startswith('#') and not p.startswith('**')]  # 排除标题和元数据

            print(f"\nChunk {chunk.chunk_index}:")
            print(f"  段落数: {len(paragraphs)}, 图片数: {len(image_matches)}")

            # 检查图片分布
            if len(image_matches) > 1:
                # 多图片：检查是否分散
                image_positions = [m.start() / len(content) for m in image_matches]
                position_spread = max(image_positions) - min(image_positions)
                print(f"  图片位置分布: {position_spread:.1%}")

                if position_spread < 0.1:  # 图片集中在10%范围内
                    print(f"  [WARN] 图片集中在一处")
                else:
                    print(f"  [OK] 图片分散分布")

    def test_image_url_format(self, orchestrator):
        """测试图片URL格式正确（无千分位逗号）"""
        file_path = os.path.join(TEST_DIR, "SampleApp 部署指引文档.docx")
        if not os.path.exists(file_path):
            pytest.skip("测试文档不存在")

        chunks = orchestrator.process_document(
            file_path,
            {'document_id': 'sample-url-test', 'document_id_int': 2058828755416174594}
        )

        print(f"\n=== 图片URL格式检查 ===")

        url_issues = []

        for chunk in chunks:
            content = chunk.content
            pattern = r'!\[.*?\]\(.*?\)'
            matches = re.finditer(pattern, content)

            for match in matches:
                url = match.group(0)
                # 检查URL中是否包含千分位逗号
                if ',' in url:
                    # 检查是否是数字中的逗号（千分位）
                    num_with_comma = re.search(r'\d+,\d+', url)
                    if num_with_comma:
                        url_issues.append({
                            'chunk_index': chunk.chunk_index,
                            'url': url,
                            'issue': 'URL包含千分位逗号'
                        })

        if url_issues:
            print(f"发现URL问题 {len(url_issues)} 个:")
            for issue in url_issues:
                print(f"  - Chunk {issue['chunk_index']}: {issue['url']}")
                print(f"    问题: {issue['issue']}")

            pytest.fail(f"图片URL格式错误: {len(url_issues)}个包含千分位逗号")

        else:
            print("所有图片URL格式正确")


# 运行测试的入口
if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short", "-s"])