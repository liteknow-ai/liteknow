"""RAG Evaluation Test Suite

Enterprise-RAG-Eval-Dataset v3.0 test runner

Usage:
    python -m tests.rag_eval_test --kb-id=test_kb_001 --docs-dir=<path> --cases-file=<path>
    python -m tests.rag_eval_test --help

Features:
- Load documents into knowledge base
- Run 64 test cases from structured JSON
- Evaluate answers against expected results
- Report metrics (accuracy, keyword coverage, hallucination detection)
"""

import os
import sys
import json
import argparse
import time
from typing import List, Dict, Any, Optional, Tuple
from pathlib import Path
from datetime import datetime
import re

# Add project path
project_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ai_service_path = os.path.join(project_root, "ai-service")
sys.path.insert(0, ai_service_path)

from loguru import logger
from app.rag.service import rag_service, SUPPORTED_EXTENSIONS
from app.rag.vector_store import vector_store
from app.rag.generator import generator
from app.rag.factory import rag_factory


# ==================== Evaluation Helpers ====================

def normalize_text(text: str) -> str:
    """Normalize text for comparison"""
    text = text.replace('​', '').strip()  # Remove zero-width spaces
    text = re.sub(r'[\s]+', ' ', text)  # Normalize whitespace
    return text.lower()


def check_keywords(response: str, keywords: List[str]) -> Dict[str, Any]:
    """Check if response contains expected keywords

    Returns:
        Dict with matched_keywords, missing_keywords, coverage_rate
    """
    response_lower = normalize_text(response)
    matched = []
    missing = []

    for kw in keywords:
        kw_lower = normalize_text(kw)
        if kw_lower in response_lower:
            matched.append(kw)
        else:
            missing.append(kw)

    coverage_rate = len(matched) / len(keywords) if keywords else 0.0

    return {
        "matched_keywords": matched,
        "missing_keywords": missing,
        "coverage_rate": coverage_rate,
        "matched_count": len(matched),
        "total_keywords": len(keywords),
    }


def check_must_contain(response: str, must_contain: List[str]) -> Tuple[bool, List[str]]:
    """Check if response contains all must_contain items"""
    response_lower = normalize_text(response)
    missing = []

    for item in must_contain:
        item_lower = normalize_text(item)
        if item_lower not in response_lower:
            missing.append(item)

    return len(missing) == 0, missing


def check_penalty(response: str, penalize: List[str]) -> Tuple[bool, List[str]]:
    """Check if response contains penalized content (should NOT be present)"""
    response_lower = normalize_text(response)
    found = []

    for item in penalize:
        item_lower = normalize_text(item)
        if item_lower in response_lower:
            found.append(item)

    return len(found) == 0, found


def evaluate_response(
    response: str,
    expected_answer: str,
    eval_criteria: Dict[str, Any],
) -> Dict[str, Any]:
    """Evaluate a single response

    Args:
        response: Generated response
        expected_answer: Expected answer
        eval_criteria: Evaluation criteria from test case

    Returns:
        Evaluation result dict
    """
    result = {
        "passed": False,
        "score": 0.0,
        "details": {},
    }

    details = {}
    score_components = []

    # 1. Check must_contain (required)
    must_contain = eval_criteria.get("must_contain", [])
    if must_contain:
        must_passed, must_missing = check_must_contain(response, must_contain)
        details["must_contain"] = {
            "passed": must_passed,
            "matched": [m for m in must_contain if m not in must_missing],
            "missing": must_missing,
        }
        if not must_passed:
            result["passed"] = False
            result["score"] = 0.0
            result["details"] = details
            return result
        score_components.append(0.4)  # 40% weight for must_contain

    # 2. Check bonus keywords (optional)
    bonus = eval_criteria.get("bonus", [])
    if bonus:
        bonus_check = check_keywords(response, bonus)
        details["bonus"] = bonus_check
        score_components.append(0.3 * bonus_check["coverage_rate"])  # 30% weight

    # 3. Check penalty (should NOT be present)
    penalize = eval_criteria.get("penalize", [])
    if penalize:
        penalty_passed, penalty_found = check_penalty(response, penalize)
        details["penalty"] = {
            "passed": penalty_passed,
            "found": penalty_found,
        }
        if not penalty_passed:
            score_components.append(-0.5)  # Heavy penalty for hallucination
    else:
        score_components.append(0.2)  # 20% weight for no penalty

    # 4. Semantic similarity (simple overlap-based)
    expected_words = set(normalize_text(expected_answer).split())
    response_words = set(normalize_text(response).split())
    overlap = len(expected_words & response_words) / len(expected_words) if expected_words else 0
    details["semantic_overlap"] = {
        "overlap_rate": overlap,
        "expected_word_count": len(expected_words),
        "response_word_count": len(response_words),
    }
    score_components.append(0.1 * overlap)  # 10% weight

    # Calculate final score
    final_score = sum(score_components)
    result["passed"] = final_score >= 0.5
    result["score"] = max(0.0, min(1.0, final_score))
    result["details"] = details

    return result


# ==================== Test Runner ====================

class RAGEvaluationRunner:
    """RAG Evaluation Test Runner"""

    def __init__(
        self,
        kb_id: str,
        docs_dir: str,
        cases_file: str,
        output_dir: str = None,
    ):
        self.kb_id = kb_id
        self.docs_dir = docs_dir
        self.cases_file = cases_file
        self.output_dir = output_dir or os.path.join(os.path.dirname(__file__), "results")

        self.test_cases = []
        self.results = []
        self.stats = {
            "total": 0,
            "passed": 0,
            "failed": 0,
            "by_difficulty": {"easy": {"total": 0, "passed": 0}, "medium": {"total": 0, "passed": 0}, "hard": {"total": 0, "passed": 0}},
            "by_category": {},
            "by_type": {},
        }

        # Initialize LLM engine
        self._init_llm_engine()

    def _init_llm_engine(self):
        """Initialize LLM inference engine"""
        try:
            inference_engine = rag_factory.get_llm_engine()
            if inference_engine:
                generator.set_inference_engine(inference_engine)
                logger.info(f"[RAG Eval] LLM引擎已初始化")
            else:
                logger.warning("[RAG Eval] LLM引擎未初始化，部分测试可能失败")
        except Exception as e:
            logger.warning(f"[RAG Eval] LLM引擎初始化失败: {e}")

    def load_test_cases(self) -> List[Dict[str, Any]]:
        """Load test cases from JSON file"""
        with open(self.cases_file, 'r', encoding='utf-8') as f:
            self.test_cases = json.load(f)
        logger.info(f"[RAG Eval] 加载测试用例: {len(self.test_cases)} 条")
        return self.test_cases

    def load_documents(self, limit: int = None) -> Dict[str, Any]:
        """Load documents into knowledge base

        Args:
            limit: Limit number of documents to load (for quick testing)

        Returns:
            Loading result
        """
        docs_path = Path(self.docs_dir)
        supported_files = []

        # Priority order: load text-based files first, then images
        priority_extensions = ['.txt', '.md', '.json', '.csv', '.docx', '.xlsx', '.pptx']
        other_extensions = [e for e in SUPPORTED_EXTENSIONS if e not in priority_extensions]

        for ext in priority_extensions:
            supported_files.extend(docs_path.glob(f"*{ext}"))

        for ext in other_extensions:
            supported_files.extend(docs_path.glob(f"*{ext}"))

        # Filter out test case files
        supported_files = [f for f in supported_files if f.name not in ['06_test_cases.md', '07_test_cases_structured.json', 'README.md']]

        if limit:
            supported_files = supported_files[:limit]

        logger.info(f"[RAG Eval] 发现文档: {len(supported_files)} 个")

        # Check if KB exists
        try:
            existing = vector_store.get_collection_info(self.kb_id)
            if existing:
                logger.info(f"[RAG Eval] 知识库已存在: {self.kb_id}, 跳过文档加载")
                return {"status": "exists", "files": len(supported_files)}
        except Exception:
            pass

        loaded_count = 0
        total_chunks = 0

        for file_path in supported_files:
            try:
                logger.info(f"[RAG Eval] 处理文档: {file_path.name}")

                # Parse document
                result = rag_service.parse_document(
                    file_path=str(file_path),
                    filename=file_path.name,
                    document_id=file_path.stem,
                    document_id_int=0,
                    knowledge_base_id=self.kb_id,
                )

                chunks = result["chunks"]

                if chunks:
                    # Create index
                    rag_service.create_index(
                        knowledge_base_id=self.kb_id,
                        chunks=chunks,
                        source=file_path.stem,
                    )
                    loaded_count += 1
                    total_chunks += len(chunks)
                    logger.info(f"[RAG Eval] 文档已索引: {file_path.name}, chunks={len(chunks)}")

            except Exception as e:
                logger.warning(f"[RAG Eval] 文档处理失败: {file_path.name}, {e}")

        return {
            "status": "loaded",
            "files_loaded": loaded_count,
            "total_files": len(supported_files),
            "total_chunks": total_chunks,
        }

    def run_single_test(self, test_case: Dict[str, Any]) -> Dict[str, Any]:
        """Run a single test case

        Args:
            test_case: Test case dict

        Returns:
            Test result dict
        """
        qid = test_case["qid"]
        question = test_case["question"]
        expected_answer = test_case["expected_answer"]
        eval_criteria = test_case.get("eval_criteria", {})
        difficulty = test_case.get("difficulty", "unknown")
        category = test_case.get("category", "unknown")
        type_ = test_case.get("type", "unknown")

        logger.info(f"[RAG Eval] 运行测试: {qid} [{difficulty}] [{category}]")

        start_time = time.time()

        try:
            # Search
            search_results = rag_service.search(
                knowledge_base_id=self.kb_id,
                query=question,
                top_k=5,
                similarity_threshold=0.0,
                search_mode="hybrid",
                enable_reranker=False,
            )

            # Generate response
            if search_results:
                # Build context
                contexts = [r.get("content", "") for r in search_results[:3]]
                context_text = "\n\n---\n\n".join(contexts)

                # Generate answer using LLM
                generation_params = {
                    "max_new_tokens": 512,
                    "temperature": 0.1,
                    "top_p": 0.8,
                }

                response = generator.generate(
                    query=question,
                    search_results=[{"content": c, "score": 0.8} for c in contexts],
                    generation_params=generation_params,
                )
            else:
                response = "知识库中未找到相关内容。"

            elapsed_time = time.time() - start_time

            # Evaluate response
            eval_result = evaluate_response(
                response=response,
                expected_answer=expected_answer,
                eval_criteria=eval_criteria,
            )

            result = {
                "qid": qid,
                "question": question,
                "expected_answer": expected_answer,
                "actual_response": response,
                "passed": eval_result["passed"],
                "score": eval_result["score"],
                "details": eval_result["details"],
                "difficulty": difficulty,
                "category": category,
                "type": type_,
                "retrieved_chunks": len(search_results),
                "elapsed_seconds": elapsed_time,
                "source_docs": test_case.get("source_docs", []),
            }

            # Update stats
            self.stats["total"] += 1
            if eval_result["passed"]:
                self.stats["passed"] += 1
            else:
                self.stats["failed"] += 1

            # By difficulty
            if difficulty in self.stats["by_difficulty"]:
                self.stats["by_difficulty"][difficulty]["total"] += 1
                if eval_result["passed"]:
                    self.stats["by_difficulty"][difficulty]["passed"] += 1

            # By category
            if category not in self.stats["by_category"]:
                self.stats["by_category"][category] = {"total": 0, "passed": 0}
            self.stats["by_category"][category]["total"] += 1
            if eval_result["passed"]:
                self.stats["by_category"][category]["passed"] += 1

            # By type
            if type_ not in self.stats["by_type"]:
                self.stats["by_type"][type_] = {"total": 0, "passed": 0}
            self.stats["by_type"][type_]["total"] += 1
            if eval_result["passed"]:
                self.stats["by_type"][type_]["passed"] += 1

            return result

        except Exception as e:
            logger.error(f"[RAG Eval] 测试失败: {qid}, {e}")
            return {
                "qid": qid,
                "question": question,
                "expected_answer": expected_answer,
                "actual_response": f"测试执行失败: {str(e)}",
                "passed": False,
                "score": 0.0,
                "details": {"error": str(e)},
                "difficulty": difficulty,
                "category": category,
                "type": type_,
                "retrieved_chunks": 0,
                "elapsed_seconds": time.time() - start_time,
                "source_docs": test_case.get("source_docs", []),
            }

    def run_all_tests(
        self,
        case_ids: List[str] = None,
        categories: List[str] = None,
        difficulties: List[str] = None,
        limit: int = None,
    ) -> List[Dict[str, Any]]:
        """Run all test cases (or filtered subset)

        Args:
            case_ids: Specific test case IDs to run
            categories: Filter by categories
            difficulties: Filter by difficulty levels
            limit: Limit number of cases to run

        Returns:
            List of test results
        """
        if not self.test_cases:
            self.load_test_cases()

        cases_to_run = self.test_cases

        # Apply filters
        if case_ids:
            cases_to_run = [c for c in cases_to_run if c["qid"] in case_ids]

        if categories:
            cases_to_run = [c for c in cases_to_run if c.get("category") in categories]

        if difficulties:
            cases_to_run = [c for c in cases_to_run if c.get("difficulty") in difficulties]

        if limit:
            cases_to_run = cases_to_run[:limit]

        logger.info(f"[RAG Eval] 运行测试: {len(cases_to_run)} 条")

        self.results = []
        for case in cases_to_run:
            result = self.run_single_test(case)
            self.results.append(result)

            # Log progress
            status = "PASS" if result["passed"] else "FAIL"
            logger.info(f"[RAG Eval] {result['qid']}: {status} (score={result['score']:.2f})")

        return self.results

    def generate_report(self) -> Dict[str, Any]:
        """Generate evaluation report"""
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

        report = {
            "timestamp": timestamp,
            "knowledge_base_id": self.kb_id,
            "summary": {
                "total_cases": self.stats["total"],
                "passed": self.stats["passed"],
                "failed": self.stats["failed"],
                "pass_rate": self.stats["passed"] / self.stats["total"] if self.stats["total"] > 0 else 0,
                "avg_score": sum(r["score"] for r in self.results) / len(self.results) if self.results else 0,
            },
            "by_difficulty": self.stats["by_difficulty"],
            "by_category": self.stats["by_category"],
            "by_type": self.stats["by_type"],
            "results": self.results,
        }

        # Save report
        os.makedirs(self.output_dir, exist_ok=True)
        report_file = os.path.join(self.output_dir, f"rag_eval_report_{timestamp}.json")

        with open(report_file, 'w', encoding='utf-8') as f:
            json.dump(report, f, ensure_ascii=False, indent=2)

        logger.info(f"[RAG Eval] 报告已保存: {report_file}")

        # Print summary
        print("\n" + "=" * 60)
        print("RAG Evaluation Report Summary")
        print("=" * 60)
        print(f"Knowledge Base: {self.kb_id}")
        print(f"Total Cases: {report['summary']['total_cases']}")
        print(f"Passed: {report['summary']['passed']} ({report['summary']['pass_rate']*100:.1f}%)")
        print(f"Failed: {report['summary']['failed']}")
        print(f"Average Score: {report['summary']['avg_score']:.2f}")
        print("\nBy Difficulty:")
        for diff, stats in report["by_difficulty"].items():
            rate = stats["passed"] / stats["total"] * 100 if stats["total"] > 0 else 0
            print(f"  {diff}: {stats['passed']}/{stats['total']} ({rate:.1f}%)")
        print("\nBy Category (Top 5):")
        top_categories = sorted(report["by_category"].items(), key=lambda x: x[1]["total"], reverse=True)[:5]
        for cat, stats in top_categories:
            rate = stats["passed"] / stats["total"] * 100 if stats["total"] > 0 else 0
            print(f"  {cat}: {stats['passed']}/{stats['total']} ({rate:.1f}%)")
        print("=" * 60)

        return report


def main():
    """Main entry point"""
    parser = argparse.ArgumentParser(description="RAG Evaluation Test Runner")

    parser.add_argument("--kb-id", default="rag_eval_test_kb", help="Knowledge base ID")
    parser.add_argument("--docs-dir", required=True, help="Documents directory path")
    parser.add_argument("--cases-file", required=True, help="Test cases JSON file path")
    parser.add_argument("--output-dir", default=None, help="Output directory for reports")

    # Filters
    parser.add_argument("--case-ids", nargs="*", default=None, help="Specific case IDs to run (e.g., QA-001 QA-002)")
    parser.add_argument("--categories", nargs="*", default=None, help="Filter by categories")
    parser.add_argument("--difficulties", nargs="*", default=None, help="Filter by difficulty (easy medium hard)")
    parser.add_argument("--limit", type=int, default=None, help="Limit number of cases")

    # Actions
    parser.add_argument("--skip-load", action="store_true", help="Skip document loading (KB already exists)")
    parser.add_argument("--load-limit", type=int, default=None, help="Limit documents to load")

    args = parser.parse_args()

    # Initialize runner
    runner = RAGEvaluationRunner(
        kb_id=args.kb_id,
        docs_dir=args.docs_dir,
        cases_file=args.cases_file,
        output_dir=args.output_dir,
    )

    # Load test cases first
    runner.load_test_cases()

    # Load documents (unless skipped)
    if not args.skip_load:
        logger.info("[RAG Eval] 开始加载文档...")
        load_result = runner.load_documents(limit=args.load_limit)
        logger.info(f"[RAG Eval] 文档加载完成: {load_result}")

    # Run tests
    case_ids = args.case_ids if args.case_ids else None
    runner.run_all_tests(
        case_ids=case_ids,
        categories=args.categories,
        difficulties=args.difficulties,
        limit=args.limit,
    )

    # Generate report
    runner.generate_report()


if __name__ == "__main__":
    main()