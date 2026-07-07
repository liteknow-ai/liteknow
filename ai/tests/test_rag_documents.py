"""
RAG文档分块全格式测试用例

测试目标：
1. 验证全格式文档分块（PDF、Word、PPT、Markdown、Excel、CSV）
2. 验证分块质量：无碎片化、内容完整、元数据完整
3. 验证层级结构：标题检测、父子关系、title_path正确
4. 验证设计文档合规性

设置测试目录: set RAG_TEST_DIR=<path> 或 export RAG_TEST_DIR=<path>
"""

import os
import sys
import pytest
from typing import List
import statistics

# 添加项目路径
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.rag.chunk.orchestrator import ChunkOrchestrator
from app.rag.chunk.config.chunk_config import ChunkConfig

# 通过环境变量 RAG_TEST_DIR 指定测试目录
TEST_DIR = os.environ.get("RAG_TEST_DIR")
if not TEST_DIR:
    pytest.skip("请设置 RAG_TEST_DIR 环境变量指定测试目录", allow_module_level=True)


class TestDocumentChunking:
    """全格式文档分块测试"""

    @pytest.fixture
    def orchestrator(self):
        return ChunkOrchestrator()

    def get_test_files(self, extensions: List[str]) -> List[str]:
        """获取指定扩展名的测试文件"""
        files = []
        if not os.path.exists(TEST_DIR):
            return files
        for f in os.listdir(TEST_DIR):
                ext = os.path.splitext(f)[1].lower()
                if ext in extensions:
                    # 使用完整路径，避免编码问题
                    file_path = os.path.join(TEST_DIR, f)
                    if os.path.exists(file_path):
                        files.append(file_path)
        return files

    # ========== Word文档测试 ==========

    def test_word_documents_chunking(self, orchestrator):
        """测试Word文档分块质量"""
        word_files = self.get_test_files(['.docx', '.doc'])
        if not word_files:
            pytest.skip("没有Word测试文档")

        passed_files = []
        failed_files = []

        for file_path in word_files:
            doc_name = os.path.basename(file_path)
            try:
                chunks = orchestrator.process_document(file_path, {'document_id': doc_name})

                # 验证分块数量
                if len(chunks) == 0:
                    failed_files.append((doc_name, "未产生任何分块"))
                    continue

                # 验证无碎片化（小于200字符的分块应很少）
                sizes = [len(c.content) for c in chunks]
                avg_size = sum(sizes) / len(sizes) if sizes else 0

                print(f"\n{doc_name}: chunks={len(chunks)}, avg_size={avg_size:.1f}")

                # 平均大小应>=200字符
                if avg_size < 200:
                    failed_files.append((doc_name, f"平均分块大小过小 {avg_size}"))
                    continue

                # 验证元数据完整性
                metadata_ok = True
                for chunk in chunks:
                    if chunk.metadata.title is None:
                        metadata_ok = False
                        break

                if not metadata_ok:
                    failed_files.append((doc_name, "元数据不完整"))
                    continue

                passed_files.append(doc_name)

            except Exception as e:
                failed_files.append((doc_name, str(e)[:50]))

        # 打印结果汇总
        print(f"\n=== Word文档测试汇总 ===")
        print(f"通过: {len(passed_files)}, 失败: {len(failed_files)}")

        for name, reason in failed_files:
            print(f"失败: {name} - {reason}")

        # 至少一半的Word文档应通过（允许部分文档损坏）
        pass_rate = len(passed_files) / len(word_files) if word_files else 0
        assert pass_rate >= 0.5, f"Word文档通过率过低: {pass_rate:.1%}"

    def test_word_sample_deployment(self, orchestrator):
        """测试产品部署指引文档（重点测试）"""
        file_path = os.path.join(TEST_DIR, "SampleApp 部署指引文档.docx")
        if not os.path.exists(file_path):
            pytest.skip("产品部署指引文档不存在")

        chunks = orchestrator.process_document(file_path, {'document_id': 'sample-deploy'})

        # 验证分块质量
        sizes = [len(c.content) for c in chunks]
        avg_size = sum(sizes) / len(sizes)

        print(f"\n=== 产品部署指引文档 ===")
        print(f"总分块: {len(chunks)}, 平均大小: {avg_size:.1f}")
        print(f"最小: {min(sizes)}, 最大: {max(sizes)}, 中位数: {statistics.median(sizes)}")

        # 验证：应该检测到层级结构
        levels = set(c.metadata.title_level for c in chunks)
        print(f"层级分布: {sorted(levels)}")

        # 验证核心指标
        assert avg_size >= 400, "平均分块大小应>=400字符"
        assert min(sizes) >= 150, "最小分块应>=150字符（允许少量小分块）"
        assert len(levels) >= 2, "应有多个层级标题"

        # 打印分块详情
        for i, chunk in enumerate(chunks):
            print(f"Chunk {i}: level={chunk.metadata.title_level}, "
                  f"title=\"{chunk.metadata.title[:30]}\", "
                  f"path=\"{chunk.metadata.title_path[:50]}\"")

    def test_word_sample_maintenance(self, orchestrator):
        """测试SampleApp运维知识手册"""
        file_path = os.path.join(TEST_DIR, "SampleApp 运维知识手册.docx")
        if not os.path.exists(file_path):
            pytest.skip("SampleApp运维知识手册不存在")

        chunks = orchestrator.process_document(file_path, {'document_id': 'sample-maint'})

        sizes = [len(c.content) for c in chunks]
        avg_size = sum(sizes) / len(sizes)

        print(f"\n=== SampleApp运维知识手册 ===")
        print(f"总分块: {len(chunks)}, 平均大小: {avg_size:.1f}")

        assert avg_size >= 400, "平均分块大小应>=400字符"

    # ========== PDF文档测试 ==========

    def test_pdf_documents_chunking(self, orchestrator):
        """测试PDF文档分块质量"""
        pdf_files = self.get_test_files(['.pdf'])
        if not pdf_files:
            pytest.skip("没有PDF测试文档")

        for file_path in pdf_files:
            doc_name = os.path.basename(file_path)
            chunks = orchestrator.process_document(file_path, {'document_id': doc_name})

            assert len(chunks) > 0, f"{doc_name}: 未产生任何分块"

            sizes = [len(c.content) for c in chunks]
            avg_size = sum(sizes) / len(sizes) if sizes else 0
            small_count = len([s for s in sizes if s < 200])

            print(f"\n{doc_name}: chunks={len(chunks)}, avg_size={avg_size:.1f}, small(<200)={small_count}")

            assert avg_size >= 200, f"{doc_name}: 平均分块大小过小 {avg_size}"

    def test_pdf_ollama_manual(self, orchestrator):
        """测试Ollama使用手册PDF"""
        file_path = os.path.join(TEST_DIR, "Ollama 极速使用手册.pdf")
        if not os.path.exists(file_path):
            pytest.skip("Ollama使用手册PDF不存在")

        chunks = orchestrator.process_document(file_path, {'document_id': 'ollama-pdf'})

        sizes = [len(c.content) for c in chunks]
        avg_size = sum(sizes) / len(sizes)

        print(f"\n=== Ollama使用手册PDF ===")
        print(f"总分块: {len(chunks)}, 平均大小: {avg_size:.1f}")
        print(f"最小: {min(sizes)}, 最大: {max(sizes)}")

        # 验证层级检测
        for i, chunk in enumerate(chunks[:5]):
            print(f"Chunk {i}: level={chunk.metadata.title_level}, "
                  f"title=\"{chunk.metadata.title[:30]}\"")

        assert avg_size >= 400, "平均分块大小应>=400字符"

    # ========== PPT文档测试 ==========

    def test_ppt_documents_chunking(self, orchestrator):
        """测试PPT文档分块质量"""
        ppt_files = self.get_test_files(['.pptx', '.ppt'])
        if not ppt_files:
            pytest.skip("没有PPT测试文档")

        for file_path in ppt_files:
            doc_name = os.path.basename(file_path)
            chunks = orchestrator.process_document(file_path, {'document_id': doc_name})

            assert len(chunks) > 0, f"{doc_name}: 未产生任何分块"

            sizes = [len(c.content) for c in chunks]
            avg_size = sum(sizes) / len(sizes) if sizes else 0

            print(f"\n{doc_name}: chunks={len(chunks)}, avg_size={avg_size:.1f}")

            # PPT每页应为独立分块
            assert avg_size >= 100, f"{doc_name}: PPT分块过小"

    def test_ppt_work_report(self, orchestrator):
        """测试年度工作汇报PPT"""
        file_path = os.path.join(TEST_DIR, "年度工作汇报.pptx")
        if not os.path.exists(file_path):
            pytest.skip("工作汇报PPT不存在")

        chunks = orchestrator.process_document(file_path, {'document_id': 'ppt-test'})

        print(f"\n=== 年度工作汇报PPT ===")
        print(f"总分块: {len(chunks)}")

        for i, chunk in enumerate(chunks[:5]):
            print(f"Slide {i}: size={len(chunk.content)}, "
                  f"title=\"{chunk.metadata.title[:30]}\"")

    # ========== Markdown文档测试 ==========

    def test_markdown_documents_chunking(self, orchestrator):
        """测试Markdown文档分块质量"""
        md_files = self.get_test_files(['.md', '.markdown'])
        if not md_files:
            pytest.skip("没有Markdown测试文档")

        for file_path in md_files:
            doc_name = os.path.basename(file_path)
            chunks = orchestrator.process_document(file_path, {'document_id': doc_name})

            assert len(chunks) > 0, f"{doc_name}: 未产生任何分块"

            sizes = [len(c.content) for c in chunks]
            avg_size = sum(sizes) / len(sizes) if sizes else 0

            print(f"\n{doc_name}: chunks={len(chunks)}, avg_size={avg_size:.1f}")

            # Markdown应该正确解析标题层级
            levels = set(c.metadata.title_level for c in chunks)
            print(f"层级分布: {sorted(levels)}")

    # ========== Excel文档测试 ==========

    def test_excel_documents_chunking(self, orchestrator):
        """测试Excel文档分块质量"""
        excel_files = self.get_test_files(['.xlsx', '.xls'])
        if not excel_files:
            pytest.skip("没有Excel测试文档")

        for file_path in excel_files:
            doc_name = os.path.basename(file_path)
            chunks = orchestrator.process_document(file_path, {'document_id': doc_name})

            assert len(chunks) > 0, f"{doc_name}: 未产生任何分块"

            sizes = [len(c.content) for c in chunks]
            avg_size = sum(sizes) / len(sizes) if sizes else 0

            print(f"\n{doc_name}: chunks={len(chunks)}, avg_size={avg_size:.1f}")

            # Excel表格分块应有表格标记
            table_chunks = [c for c in chunks if c.metadata.is_table_chunk]
            print(f"表格分块数: {len(table_chunks)}")

    def test_excel_mounting_list(self, orchestrator):
        """测试产品挂载清单Excel"""
        file_path = os.path.join(TEST_DIR, "产品适配挂载清单.xlsx")
        if not os.path.exists(file_path):
            pytest.skip("挂载清单Excel不存在")

        chunks = orchestrator.process_document(file_path, {'document_id': 'excel-test'})

        print(f"\n=== 产品适配挂载清单Excel ===")
        print(f"总分块: {len(chunks)}")

        for i, chunk in enumerate(chunks[:3]):
            print(f"Chunk {i}: size={len(chunk.content)}, "
                  f"is_table={chunk.metadata.is_table_chunk}")

    # ========== CSV文档测试 ==========

    def test_csv_documents_chunking(self, orchestrator):
        """测试CSV文档分块质量"""
        csv_files = self.get_test_files(['.csv'])
        if not csv_files:
            pytest.skip("没有CSV测试文档")

        for file_path in csv_files:
            doc_name = os.path.basename(file_path)
            chunks = orchestrator.process_document(file_path, {'document_id': doc_name})

            assert len(chunks) > 0, f"{doc_name}: 未产生任何分块"

            sizes = [len(c.content) for c in chunks]
            avg_size = sum(sizes) / len(sizes) if sizes else 0

            print(f"\n{doc_name}: chunks={len(chunks)}, avg_size={avg_size:.1f}")

    # ========== 综合质量测试 ==========

    def test_all_documents_quality(self, orchestrator):
        """测试所有文档的分块质量"""
        all_files = self.get_test_files(
            ['.docx', '.doc', '.pdf', '.pptx', '.ppt', '.md', '.xlsx', '.xls', '.csv']
        )

        if not all_files:
            pytest.skip("没有测试文档")

        results = []

        for file_path in all_files:
            doc_name = os.path.basename(file_path)
            ext = os.path.splitext(doc_name)[1].lower()

            try:
                chunks = orchestrator.process_document(file_path, {'document_id': doc_name})

                sizes = [len(c.content) for c in chunks]
                avg_size = sum(sizes) / len(sizes) if sizes else 0
                small_count = len([s for s in sizes if s < 200])
                min_size = min(sizes) if sizes else 0
                max_size = max(sizes) if sizes else 0

                results.append({
                    'name': doc_name,
                    'type': ext,
                    'chunks': len(chunks),
                    'avg_size': avg_size,
                    'min_size': min_size,
                    'max_size': max_size,
                    'small_count': small_count,
                    'quality': avg_size >= 200 and small_count < len(chunks) * 0.3
                })
            except Exception as e:
                results.append({
                    'name': doc_name,
                    'type': ext,
                    'chunks': 0,
                    'error': str(e),
                    'quality': False
                })

        # 打印汇总报告
        print("\n" + "=" * 60)
        print("RAG文档分块质量汇总报告")
        print("=" * 60)

        for r in results:
            if 'error' in r:
                print(f"{r['name']}: ERROR - {r['error']}")
            else:
                status = "PASS" if r['quality'] else "FAIL"
                print(f"{r['name']}: {status} | chunks={r['chunks']}, "
                      f"avg={r['avg_size']:.0f}, small={r['small_count']}")

        # 验证总体质量
        passed = [r for r in results if r.get('quality', False)]
        failed = [r for r in results if not r.get('quality', False)]

        print(f"\n通过: {len(passed)}/{len(results)}")

        # 至少80%的文档应通过
        pass_rate = len(passed) / len(results) if results else 0
        assert pass_rate >= 0.8, f"文档通过率过低: {pass_rate:.1%}"


class TestMetadataQuality:
    """元数据质量测试"""

    @pytest.fixture
    def orchestrator(self):
        return ChunkOrchestrator()

    def test_metadata_completeness(self, orchestrator):
        """测试元数据完整性"""
        # 测试一个典型文档
        file_path = os.path.join(TEST_DIR, "SampleApp 部署指引文档.docx")
        if not os.path.exists(file_path):
            pytest.skip("测试文档不存在")

        chunks = orchestrator.process_document(file_path, {'document_id': 'meta-test'})

        required_fields = [
            'document_id', 'document_name', 'chunk_id', 'chunk_index',
            'title', 'title_level', 'title_path', 'content_length'
        ]

        for chunk in chunks:
            for field in required_fields:
                value = getattr(chunk.metadata, field, None)
                assert value is not None, f"元数据字段缺失: {field}"
                if field == 'title_level':
                    assert 1 <= value <= 6, f"title_level超出范围: {value}"

    def test_title_path_no_document_name(self, orchestrator):
        """测试title_path不含文档名"""
        word_files = self.get_test_files(['.docx'])
        if not word_files:
            pytest.skip("没有Word测试文档")

        for file_path in word_files:
            doc_name = os.path.basename(file_path)
            chunks = orchestrator.process_document(file_path, {'document_id': doc_name})

            doc_name_clean = os.path.splitext(doc_name)[0]
            for chunk in chunks:
                if chunk.metadata.title_path:
                    # title_path不应以完整文档名开头
                    assert not chunk.metadata.title_path.startswith(doc_name), \
                        f"title_path包含完整文档名: {chunk.metadata.title_path}"
                    # 也不应以不含扩展名的文档名开头
                    assert not chunk.metadata.title_path.startswith(doc_name_clean + " >"), \
                        f"title_path以文档名开头: {chunk.metadata.title_path}"

    def test_parent_titles_format(self, orchestrator):
        """测试parent_titles格式正确"""
        file_path = os.path.join(TEST_DIR, "SampleApp 部署指引文档.docx")
        if not os.path.exists(file_path):
            pytest.skip("测试文档不存在")

        chunks = orchestrator.process_document(file_path, {'document_id': 'parent-test'})

        for chunk in chunks:
            if chunk.metadata.parent_titles:
                # parent_titles应该是字符串，不是列表
                assert isinstance(chunk.metadata.parent_titles, str), \
                    f"parent_titles应为字符串: {type(chunk.metadata.parent_titles)}"

    def get_test_files(self, extensions: List[str]) -> List[str]:
        """获取测试文件"""
        files = []
        if os.path.exists(TEST_DIR):
            for f in os.listdir(TEST_DIR):
                ext = os.path.splitext(f)[1].lower()
                if ext in extensions:
                    files.append(os.path.join(TEST_DIR, f))
        return files


class TestHierarchyStructure:
    """层级结构测试"""

    @pytest.fixture
    def orchestrator(self):
        return ChunkOrchestrator()

    def test_heading_level_distribution(self, orchestrator):
        """测试标题层级分布"""
        file_path = os.path.join(TEST_DIR, "SampleApp 部署指引文档.docx")
        if not os.path.exists(file_path):
            pytest.skip("测试文档不存在")

        chunks = orchestrator.process_document(file_path, {'document_id': 'hierarchy-test'})

        levels = {}
        for chunk in chunks:
            level = chunk.metadata.title_level
            levels[level] = levels.get(level, 0) + 1

        print(f"\n层级分布: {dict(sorted(levels.items()))}")

        # 应有多个层级
        assert len(levels) >= 2, "层级分布单一，标题检测可能有问题"

    def test_title_path_hierarchy(self, orchestrator):
        """测试title_path层级正确性"""
        file_path = os.path.join(TEST_DIR, "SampleApp 部署指引文档.docx")
        if not os.path.exists(file_path):
            pytest.skip("测试文档不存在")

        chunks = orchestrator.process_document(file_path, {'document_id': 'path-test'})

        for chunk in chunks:
            if chunk.metadata.title_path:
                # title_path应包含 > 分隔符（表示层级）
                level = chunk.metadata.title_level
                if level >= 2:
                    # 二级及以上标题应有父级
                    has_parent = ">" in chunk.metadata.title_path
                    assert has_parent or chunk.metadata.parent_titles, \
                        f"level={level}的title_path应有父级: {chunk.metadata.title_path}"

    def get_test_files(self, extensions: List[str]) -> List[str]:
        """获取测试文件"""
        files = []
        if os.path.exists(TEST_DIR):
            for f in os.listdir(TEST_DIR):
                ext = os.path.splitext(f)[1].lower()
                if ext in extensions:
                    files.append(os.path.join(TEST_DIR, f))
        return files


# 运行测试的入口
if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short", "-s"])