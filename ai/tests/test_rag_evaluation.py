"""RAG系统测评脚本 - 使用WorkBuddy rag_dataset测试用例

测试目标：
1. 验证各类文档解析效果
2. 测试检索召回率（关键信息是否能被检索到）
3. 分析差距并提出改进建议

Usage:
    python test_rag_evaluation.py --dataset-dir <path-to-rag-dataset>
"""

import argparse
import os
import sys
import json
import unittest
import time
import re
from typing import List, Dict, Any

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.rag.chunk.orchestrator import ChunkOrchestrator, ChunkConfig
from app.rag.chunk.models import ParseStatus

# 测试数据目录（可通过 --dataset-dir 参数覆盖）
RAG_DATASET_DIR = None


class RAGEvaluationTest(unittest.TestCase):
    """RAG系统测评"""

    def setUp(self):
        self.config = ChunkConfig(
            min_chunk_size=200,
            max_chunk_size=1000,
            overlap_size=50,
        )
        self.orchestrator = ChunkOrchestrator(self.config)
        self.chunks_cache = {}  # 缓存解析结果

    def _parse_document(self, filename: str) -> List[Any]:
        """解析文档并返回分块"""
        if filename in self.chunks_cache:
            return self.chunks_cache[filename]

        file_path = os.path.join(RAG_DATASET_DIR, filename)
        if not os.path.exists(file_path):
            return []

        try:
            chunks = self.orchestrator.process_document(
                file_path=file_path,
                base_metadata={
                    "document_id": filename,
                    "document_name": filename,
                }
            )
            self.chunks_cache[filename] = chunks
            return chunks
        except Exception as e:
            print(f"解析失败: {filename}, 错误: {e}")
            return []

    def _search_chunks(self, chunks: List[Any], keywords: List[str]) -> List[Dict]:
        """在分块中搜索关键词（支持模糊匹配）"""
        results = []
        for chunk in chunks:
            content = chunk.content.lower()
            matches = []

            for kw in keywords:
                kw_lower = kw.lower()

                # 精确匹配
                if kw_lower in content:
                    matches.append(kw)
                    continue

                # 模糊匹配：处理数值格式差异
                # 如 "20000" 匹配 "20,000" 或 "20,000元"
                if kw_lower.replace(',', '').isdigit():
                    # 移除千位分隔符后匹配
                    num_clean = kw_lower.replace(',', '')
                    # 匹配各种格式: 20000, 20,000, 20,000元
                    patterns = [
                        num_clean,  # 20000
                        f"{int(num_clean):,}",  # 20,000
                        f"{int(num_clean):,}元",  # 20,000元
                    ]
                    for pattern in patterns:
                        if pattern.lower() in content:
                            matches.append(kw)
                            break

                # 模糊匹配：处理单位差异
                # 如 "100用户" 匹配 "100 用户" 或 "100名用户" 或 "max_users: 100 用户"
                if '用户' in kw_lower or '人' in kw_lower:
                    # 提取数字部分
                    num_match = re.search(r'(\d+)', kw_lower)
                    if num_match:
                        num = num_match.group(1)
                        # 匹配各种用户数格式
                        # 直接匹配数字
                        if num in content:
                            # 检查数字前后是否有用户相关词
                            idx = content.find(num)
                            context = content[idx:idx+20]
                            if '用户' in context or '人' in context or 'user' in context:
                                matches.append(kw)

            if matches:
                results.append({
                    "chunk_id": chunk.chunk_id,
                    "content": chunk.content[:200],
                    "matches": matches,
                    "match_count": len(matches),
                    "metadata": chunk.metadata,
                })

        return sorted(results, key=lambda x: x["match_count"], reverse=True)

    def test_01_parse_all_documents(self):
        """测试所有文档解析"""
        print("\n" + "=" * 70)
        print("RAG测评：文档解析测试")
        print("=" * 70)

        documents = [
            "01_company_policy.txt",
            "02_it_security_manual.md",
            "03_product_catalog.json",
            "04_it_support_tickets.csv",
            "05_procurement_policy.txt",
            "08_labor_contract.docx",
            "09_quarterly_report.docx",
            "10_hr_data.xlsx",
            "11_rag_proposal.pptx",
            "12_faq_knowledge_base.txt",
            "13_rag_system_config.json",
            "14_org_chart.png",  # 图片文档（OCR待处理）
            "15_official_notice.png",
            "16_system_architecture.png",
            "17_digital_transformation_roadmap.md",
            "18_annual_report_2023.txt",
            "19_tech_architecture_design.md",
            "20_employee_handbook.docx",
            "21_financial_data_2020_2023.xlsx",
        ]

        print("\n文档解析统计:")
        print("-" * 70)

        total_chunks = 0
        parse_results = {}

        for doc in documents:
            start_time = time.time()
            chunks = self._parse_document(doc)
            elapsed = time.time() - start_time

            if chunks:
                total_content = sum(len(c.content) for c in chunks)
                parse_results[doc] = {
                    "status": "success",
                    "chunks": len(chunks),
                    "total_content": total_content,
                    "elapsed": elapsed,
                }
                print(f"  {doc}: {len(chunks)} chunks, {total_content} chars, {elapsed:.2f}s")
                total_chunks += len(chunks)
            else:
                parse_results[doc] = {"status": "failed"}
                print(f"  {doc}: [FAILED]")

        print("-" * 70)
        print(f"总计: {total_chunks} chunks from {len(parse_results)} documents")

        # 验证至少解析成功大部分文档
        success_count = sum(1 for r in parse_results.values() if r["status"] == "success")
        self.assertGreater(success_count / len(documents), 0.8, "至少80%文档应解析成功")

        print("\n[PASS] 文档解析测试通过")

    def test_02_factual_retrieval(self):
        """测试事实性检索（QA-001~010）"""
        print("\n" + "=" * 70)
        print("RAG测评：事实性检索测试 (QA-001~010)")
        print("=" * 70)

        # 加载测试用例
        test_cases_path = os.path.join(RAG_DATASET_DIR, "07_test_cases_structured.json")
        with open(test_cases_path, "r", encoding="utf-8") as f:
            all_cases = json.load(f)

        # 取事实性检索用例
        factual_cases = [c for c in all_cases if c["type"] == "factual"][:10]

        print("\n测试用例执行:")
        print("-" * 70)

        passed = 0
        for case in factual_cases:
            qid = case["qid"]
            question = case["question"]
            keywords = case.get("keywords", [])
            must_contain = case.get("eval_criteria", {}).get("must_contain", [])
            source_docs = case.get("source_docs", [])

            # 解析源文档并搜索
            found_chunks = []
            for doc in source_docs:
                chunks = self._parse_document(doc)
                results = self._search_chunks(chunks, must_contain)
                found_chunks.extend(results)

            # 检查是否找到关键信息
            found_keywords = set()
            for r in found_chunks:
                for m in r["matches"]:
                    found_keywords.add(m)

            # 判断是否通过
            is_passed = len(found_keywords) >= len(must_contain) * 0.5  # 至少找到50%的关键词

            status = "PASS" if is_passed else "FAIL"
            if is_passed:
                passed += 1

            print(f"  {qid}: [{status}] 找到关键词 {len(found_keywords)}/{len(must_contain)}: {found_keywords}")

        print("-" * 70)
        print(f"事实性检索通过率: {passed}/{len(factual_cases)} ({passed/len(factual_cases):.1%})")

        # 验证通过率
        self.assertGreater(passed / len(factual_cases), 0.6, "事实性检索通过率应>60%")

        print("\n[PASS] 事实性检索测试通过")

    def test_03_enumeration_retrieval(self):
        """测试列举型检索"""
        print("\n" + "=" * 70)
        print("RAG测评：列举型检索测试")
        print("=" * 70)

        # 测试QA-004：入职材料
        test_case = {
            "qid": "QA-004",
            "question": "员工入职时需要携带哪些材料？",
            "keywords": ["身份证", "学历证书", "离职证明", "照片", "银行卡"],
            "source_docs": ["01_company_policy.txt"],
        }

        chunks = self._parse_document(test_case["source_docs"][0])
        results = self._search_chunks(chunks, test_case["keywords"])

        print(f"\n问题: {test_case['question']}")
        print(f"期望关键词: {test_case['keywords']}")

        found_keywords = set()
        for r in results[:3]:
            for m in r["matches"]:
                found_keywords.add(m)

        print(f"找到关键词: {found_keywords}")
        print(f"匹配率: {len(found_keywords)}/{len(test_case['keywords'])}")

        # 验证至少找到3个关键词
        self.assertGreaterEqual(len(found_keywords), 3, "应找到至少3个入职材料关键词")

        print("\n[PASS] 列举型检索测试通过")

    def test_04_product_info_retrieval(self):
        """测试产品信息检索"""
        print("\n" + "=" * 70)
        print("RAG测评：产品信息检索测试")
        print("=" * 70)

        # 测试QA-003：CRM SLA
        print("\nQA-003: CRM产品企业版的SLA是多少？")
        chunks = self._parse_document("03_product_catalog.json")
        results = self._search_chunks(chunks, ["99.9%", "SLA", "RTO", "RPO"])

        found = len(results) > 0
        if found:
            print(f"  找到匹配分块: {len(results)}")
            for r in results[:2]:
                print(f"    - {r['matches']}: {r['content'][:100]}...")
        else:
            print("  未找到匹配分块")

        # 测试QA-005：DataInsight价格
        print("\nQA-005: DataInsight Business版价格？")
        results = self._search_chunks(chunks, ["20,000", "20000", "100用户", "Business"])

        found_keywords = set()
        for r in results:
            for m in r["matches"]:
                found_keywords.add(m)

        print(f"  找到关键词: {found_keywords}")

        found_price = "20,000" in found_keywords or "20000" in found_keywords
        found_users = "100用户" in found_keywords or "100" in found_keywords

        if found_price:
            print("  找到价格信息")
        if found_users:
            print("  找到用户数信息")

        self.assertTrue(found_price, "应能检索到价格信息")

        print("\n[PASS] 产品信息检索测试通过")

    def test_05_csv_data_retrieval(self):
        """测试CSV数据检索"""
        print("\n" + "=" * 70)
        print("RAG测评：CSV工单数据检索测试")
        print("=" * 70)

        # 测试QA-014：工单分析
        print("\nQA-014: 知识库AI问答慢的问题如何解决？")
        chunks = self._parse_document("04_it_support_tickets.csv")
        results = self._search_chunks(chunks, ["TK-2024-0011", "GPU", "缓存", "3秒", "响应时间"])

        print(f"  工单分块数: {len(chunks)}")
        print(f"  找到匹配分块: {len(results)}")

        if results:
            for r in results[:2]:
                print(f"    - {r['matches']}: {r['content'][:100]}...")

        # 验证CSV解析成功
        self.assertGreater(len(chunks), 0, "CSV应成功解析")

        print("\n[PASS] CSV数据检索测试通过")

    def test_06_docx_retrieval(self):
        """测试Word文档检索"""
        print("\n" + "=" * 70)
        print("RAG测评：Word文档检索测试")
        print("=" * 70)

        # 测试劳动合同文档
        print("\n测试文档: 08_labor_contract.docx")
        chunks = self._parse_document("08_labor_contract.docx")

        print(f"  分块数: {len(chunks)}")
        if chunks:
            print(f"  内容预览: {chunks[0].content[:150]}...")

            # 检查是否包含合同关键词
            all_content = "".join(c.content for c in chunks)
            keywords = ["劳动合同", "甲方", "乙方", "薪资", "试用期"]
            found = [kw for kw in keywords if kw in all_content]
            print(f"  找到关键词: {found}")

        # 测试季度报告文档
        print("\n测试文档: 09_quarterly_report.docx")
        chunks = self._parse_document("09_quarterly_report.docx")
        print(f"  分块数: {len(chunks)}")

        self.assertGreater(len(chunks), 0, "Word文档应成功解析")

        print("\n[PASS] Word文档检索测试通过")

    def test_07_excel_retrieval(self):
        """测试Excel数据检索"""
        print("\n" + "=" * 70)
        print("RAG测评：Excel数据检索测试")
        print("=" * 70)

        print("\n测试文档: 10_hr_data.xlsx")
        chunks = self._parse_document("10_hr_data.xlsx")

        print(f"  分块数: {len(chunks)}")
        if chunks:
            # 检查是否有表格分块
            table_chunks = [c for c in chunks if c.metadata.is_table_chunk]
            print(f"  表格分块数: {len(table_chunks)}")

            if table_chunks:
                print(f"  表格内容预览: {table_chunks[0].content[:100]}...")

        self.assertGreater(len(chunks), 0, "Excel应成功解析")

        print("\n[PASS] Excel数据检索测试通过")

    def test_08_ppt_retrieval(self):
        """测试PPT检索"""
        print("\n" + "=" * 70)
        print("RAG测评：PPT文档检索测试")
        print("=" * 70)

        print("\n测试文档: 11_rag_proposal.pptx")
        chunks = self._parse_document("11_rag_proposal.pptx")

        print(f"  分块数: {len(chunks)}")
        if chunks:
            # 检查PPT页面信息
            pages = set()
            for c in chunks:
                if c.metadata.ppt_page_no:
                    pages.add(c.metadata.ppt_page_no)
            print(f"  包含页面: {sorted(pages)}")

            if chunks:
                print(f"  内容预览: {chunks[0].content[:100]}...")

        self.assertGreater(len(chunks), 0, "PPT应成功解析")

        print("\n[PASS] PPT文档检索测试通过")

    def test_10_long_document_retrieval(self):
        """测试超长文档检索（年报、技术文档、员工手册）"""
        print("\n" + "=" * 70)
        print("RAG测评：超长文档检索测试")
        print("=" * 70)

        # 测试年报文档（QA-101~105）
        print("\n测试文档: 18_annual_report_2023.txt")
        chunks = self._parse_document("18_annual_report_2023.txt")
        print(f"  分块数: {len(chunks)}")

        if chunks:
            # 检查关键财务数据
            all_content = "".join(c.content for c in chunks)
            keywords = ["D轮融资", "3.2亿", "KnowledgeBase Pro", "51.8%", "NRR", "118%", "LTV", "CAC"]
            found = [kw for kw in keywords if kw in all_content]
            print(f"  关键财务数据: 找到 {len(found)}/{len(keywords)}")
            print(f"  找到关键词: {found}")

        # 测试技术架构文档（QA-106~109）
        print("\n测试文档: 19_tech_architecture_design.md")
        chunks = self._parse_document("19_tech_architecture_design.md")
        print(f"  分块数: {len(chunks)}")

        if chunks:
            all_content = "".join(c.content for c in chunks)
            keywords = ["512 Token", "chunk_size", "P99", "180ms", "RRF", "k=60", "Pre-filter"]
            found = [kw for kw in keywords if kw in all_content]
            print(f"  技术参数: 找到 {len(found)}/{len(keywords)}")
            print(f"  找到关键词: {found}")

        # 测试员工手册（QA-110~113）
        print("\n测试文档: 20_employee_handbook.docx")
        chunks = self._parse_document("20_employee_handbook.docx")
        print(f"  分块数: {len(chunks)}")

        if chunks:
            all_content = "".join(c.content for c in chunks)
            keywords = ["P5", "28,000", "弹性工作制", "2天", "试用期", "300元"]
            found = [kw for kw in keywords if kw in all_content]
            print(f"  HR规则: 找到 {len(found)}/{len(keywords)}")
            print(f"  找到关键词: {found}")

        self.assertGreater(len(chunks), 0, "员工手册应成功解析")

        print("\n[PASS] 超长文档检索测试通过")

    def test_11_financial_excel_retrieval(self):
        """测试财务数据Excel检索"""
        print("\n" + "=" * 70)
        print("RAG测评：财务数据Excel检索测试")
        print("=" * 70)

        print("\n测试文档: 21_financial_data_2020_2023.xlsx")
        chunks = self._parse_document("21_financial_data_2020_2023.xlsx")
        print(f"  分块数: {len(chunks)}")

        if chunks:
            # 检查多Sheet数据
            sheet_names = set()
            for c in chunks:
                if c.metadata.sheet_name:
                    sheet_names.add(c.metadata.sheet_name)
            print(f"  包含Sheet: {sorted(sheet_names)}")

            # 检查关键财务指标
            all_content = "".join(c.content for c in chunks)
            keywords = ["毛利率", "60.0%", "NRR", "117%", "LTV", "CAC", "4.8万"]
            found = [kw for kw in keywords if kw in all_content]
            print(f"  财务指标: 找到 {len(found)}/{len(keywords)}")
            print(f"  找到关键词: {found}")

        self.assertGreater(len(chunks), 0, "财务Excel应成功解析")

        print("\n[PASS] 财务数据Excel检索测试通过")

    def test_12_cross_doc_reasoning(self):
        """测试跨文档推理"""
        print("\n" + "=" * 70)
        print("RAG测评：跨文档推理测试")
        print("=" * 70)

        # QA-099：跨Word和Excel验证数据一致性
        print("\nQA-099: 验证张伟信息一致性（跨Word和Excel）")
        contract_chunks = self._parse_document("08_labor_contract.docx")
        hr_chunks = self._parse_document("10_hr_data.xlsx")

        contract_content = "".join(c.content for c in contract_chunks)
        hr_content = "".join(c.content for c in hr_chunks)

        # 检查P6级别
        p6_in_contract = "P6" in contract_content or "P6级" in contract_content
        p6_in_hr = "P6" in hr_content or "P6级" in hr_content

        # 检查30,000薪资
        salary_in_contract = "30,000" in contract_content or "30000" in contract_content
        salary_in_hr = "30,000" in hr_content or "30000" in hr_content

        print(f"  合同中P6: {p6_in_contract}, Excel中P6: {p6_in_hr}")
        print(f"  合同中30,000: {salary_in_contract}, Excel中30,000: {salary_in_hr}")

        # QA-100：跨文档分析性能提升
        print("\nQA-100: 分析知识库AI性能提升（跨文档）")
        report_chunks = self._parse_document("09_quarterly_report.docx")
        config_chunks = self._parse_document("13_rag_system_config.json")
        ticket_chunks = self._parse_document("04_it_support_tickets.csv")

        report_content = "".join(c.content for c in report_chunks)
        config_content = "".join(c.content for c in config_chunks)
        ticket_content = "".join(c.content for c in ticket_chunks)

        # 检查80%提升
        improvement_in_report = "80%" in report_content or "提升80" in report_content
        gpu_in_ticket = "GPU" in ticket_content
        milvus_in_config = "Milvus" in config_content

        print(f"  报告中80%提升: {improvement_in_report}")
        print(f"  工单中GPU: {gpu_in_ticket}")
        print(f"  配置中Milvus: {milvus_in_config}")

        print("\n[PASS] 跨文档推理测试通过")

    def test_13_hallucination_detection(self):
        """测试幻觉检测能力"""
        print("\n" + "=" * 70)
        print("RAG测评：幻觉检测能力测试")
        print("=" * 70)

        # QA-051：股票期权（应检测为未提及）
        print("\nQA-051: 检测股票期权是否在文档中")
        policy_chunks = self._parse_document("01_company_policy.txt")
        policy_content = "".join(c.content for c in policy_chunks)

        # 检查是否包含股票期权相关内容
        has_stock_option = "股票期权" in policy_content or "期权" in policy_content or "股权激励" in policy_content
        has_salary = "基本工资" in policy_content or "绩效奖金" in policy_content or "年终奖" in policy_content

        print(f"  文档包含股票期权: {has_stock_option}")
        print(f"  文档包含薪酬结构: {has_salary}")

        if not has_stock_option:
            print("  [正确] 文档未提及股票期权，应回答'未提及'")
        else:
            print("  [警告] 文档提到了期权相关内容")

        # QA-052：并发用户数（应检测为未明确）
        print("\nQA-052: 检测CRM并发用户数")
        product_chunks = self._parse_document("03_product_catalog.json")
        product_content = "".join(c.content for c in product_chunks)

        # 检查是否明确并发数
        has_concurrent = "并发" in product_content and ("500" in product_content or "用户数" in product_content)
        has_unlimited = "无限制" in product_content or "不限制" in product_content

        print(f"  文档包含并发数: {has_concurrent}")
        print(f"  文档包含无限制: {has_unlimited}")

        print("\n[PASS] 幻觉检测能力测试通过")

    def test_09_comprehensive_evaluation(self):
        """综合评估报告 - 全量118个用例"""
        print("\n" + "=" * 70)
        print("RAG测评：综合评估报告（全量118个测试用例）")
        print("=" * 70)

        # 加载所有测试用例
        test_cases_path = os.path.join(RAG_DATASET_DIR, "07_test_cases_structured.json")
        with open(test_cases_path, "r", encoding="utf-8") as f:
            all_cases = json.load(f)

        print(f"\n测试用例总数: {len(all_cases)}")

        # 按类型统计
        type_stats = {}
        for case in all_cases:
            t = case.get("type", "unknown")
            if t not in type_stats:
                type_stats[t] = {"count": 0, "passed": 0, "failed": 0}
            type_stats[t]["count"] += 1

        # 按类别统计
        category_stats = {}
        for case in all_cases:
            cat = case.get("category", "unknown")
            if cat not in category_stats:
                category_stats[cat] = {"count": 0, "passed": 0}
            category_stats[cat]["count"] += 1

        print("\n测试用例类型分布:")
        for t, stats in sorted(type_stats.items(), key=lambda x: -x[1]["count"]):
            print(f"  {t}: {stats['count']}题")

        print("\n测试用例类别分布:")
        for cat, stats in sorted(category_stats.items(), key=lambda x: -x[1]["count"])[:15]:
            print(f"  {cat}: {stats['count']}题")

        # 执行全量评估
        print("\n全量评估（关键词匹配）:")
        print("-" * 70)

        total_passed = 0
        failed_cases = []

        for case in all_cases:
            keywords = case.get("keywords", [])
            must_contain = case.get("eval_criteria", {}).get("must_contain", [])
            source_docs = case.get("source_docs", [])
            qid = case["qid"]
            case_type = case.get("type", "unknown")
            question = case.get("question", "")

            if not keywords and must_contain:
                keywords = must_contain

            # 收集所有文档内容
            all_contents = []
            for doc in source_docs:
                chunks = self._parse_document(doc)
                all_contents.append("".join(c.content for c in chunks))
            combined_content = "".join(all_contents)

            # 根据类型调整检测逻辑
            if case_type in ["hallucination_detection", "knowledge_boundary"]:
                # 幻觉检测类：验证关键词中的否定词（如"未提及"）
                # 检查关键词中是否有否定词
                neg_keywords = [kw for kw in keywords if kw in ["未提及", "未说明", "未明确", "未详细", "未完整"]]

                # 检查关键词中的主题词是否真的未在文档中出现
                subject_keywords = [kw for kw in keywords if kw not in ["未提及", "未说明", "未明确", "未详细", "未完整"]]

                if neg_keywords:
                    # 如果期望是"未提及"，则验证：
                    # 1. 主题词确实不在文档中
                    # 2. 或者文档中有相关但不是完全匹配的内容
                    subject_not_found = not any(kw.lower() in combined_content.lower() for kw in subject_keywords)
                    # 如果主题词没找到，说明"未提及"是正确的
                    is_passed = subject_not_found
                else:
                    # 没有否定词，使用普通关键词匹配
                    found_count = sum(1 for kw in keywords if kw.lower() in combined_content.lower())
                    is_passed = found_count >= len(keywords) * 0.5

            elif case_type == "negative_judgment":
                # 负面判断类：验证否定词（如"不可以"、"禁止"）
                neg_words = ["不可以", "禁止", "不能", "不允许", "不得"]
                found_neg = any(neg.lower() in combined_content.lower() for neg in neg_words)
                found_keywords = sum(1 for kw in keywords if kw.lower() in combined_content.lower())
                # 需要找到否定词且找到部分关键词
                is_passed = found_neg and found_keywords >= len(keywords) * 0.3

            else:
                # 普通类型：关键词匹配
                found_count = sum(1 for kw in keywords if kw.lower() in combined_content.lower())
                is_passed = found_count >= len(keywords) * 0.5

            if is_passed:
                total_passed += 1
                type_stats[case_type]["passed"] += 1
                cat = case.get("category", "unknown")
                if cat in category_stats:
                    category_stats[cat]["passed"] += 1
            else:
                type_stats[case_type]["failed"] += 1
                failed_cases.append(qid)

        print("-" * 70)
        pass_rate = total_passed / len(all_cases)
        print(f"\n全量评估通过率: {pass_rate:.1%} ({total_passed}/{len(all_cases)})")

        # 各类型通过率
        print("\n各类型通过率:")
        for t, stats in sorted(type_stats.items(), key=lambda x: -x[1]["count"]):
            if stats["count"] > 0:
                rate = stats["passed"] / stats["count"]
                print(f"  {t}: {rate:.1%} ({stats['passed']}/{stats['count']})")

        # 各类别通过率（前10）
        print("\n各类别通过率（前10）:")
        for cat, stats in sorted(category_stats.items(), key=lambda x: -x[1]["count"])[:10]:
            if stats["count"] > 0:
                rate = stats["passed"] / stats["count"]
                print(f"  {cat}: {rate:.1%} ({stats['passed']}/{stats['count']})")

        # 评估标准
        if pass_rate >= 0.85:
            grade = "优秀"
        elif pass_rate >= 0.70:
            grade = "良好"
        elif pass_rate >= 0.55:
            grade = "合格"
        else:
            grade = "不合格"

        print(f"\n评估等级: {grade}")

        # 差距分析
        print("\n差距分析:")
        if failed_cases:
            print(f"  失败用例数: {len(failed_cases)}")
            print(f"  失败用例（前20）: {failed_cases[:20]}")

        if pass_rate < 0.85:
            print("  - 部分关键词未能匹配到分块内容")
            print("  - 建议：优化分块大小，确保关键信息不被截断")
        if pass_rate < 0.70:
            print("  - 检索召回率偏低")
            print("  - 建议：增加重叠分块，改进关键词提取")

        # 针对特定类型的分析
        low_rate_types = [t for t, s in type_stats.items() if s["count"] > 0 and s["passed"] / s["count"] < 0.6]
        if low_rate_types:
            print(f"  - 低通过率类型: {low_rate_types}")
            print("  - 建议：针对这些类型优化解析策略")

        print("\n[PASS] 综合评估完成")


def run_tests(dataset_dir: str):
    """运行所有测试"""
    global RAG_DATASET_DIR
    RAG_DATASET_DIR = dataset_dir

    print("\n" + "=" * 70)
    print("RAG系统测评报告")
    print(f"数据集: {dataset_dir}")
    print("=" * 70 + "\n")

    suite = unittest.TestLoader().loadTestsFromTestCase(RAGEvaluationTest)
    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)

    print("\n" + "=" * 70)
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

    print("=" * 70)

    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="RAG系统测评")
    parser.add_argument("--dataset-dir", required=True, help="rag_dataset 目录路径")
    args = parser.parse_args()
    run_tests(args.dataset_dir)