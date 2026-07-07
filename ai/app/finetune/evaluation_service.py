"""模型效果评估服务 - PPL、幻觉率、格式合规率"""

import json
import re
import math
from pathlib import Path
from typing import Dict, List, Optional, Any
from datetime import datetime

from loguru import logger
from app.settings import settings
from app.models.model_manager import model_manager


class EvaluationService:
    """模型效果评估服务

    支持:
    - PPL (困惑度): 衡量模型生成文本的概率分布质量
    - 幻觉率: 检测生成内容中与输入无关或不可验证的信息比例
    - 格式合规率: 检测输出是否符合预期格式要求
    - 综合质量评分: 综合各项指标的加权评分
    """

    EVALUATION_DIR = Path(settings.DATA_DIR) / "evaluations"

    def __init__(self):
        self.EVALUATION_DIR.mkdir(parents=True, exist_ok=True)

    def evaluate_version(
        self,
        version_name: str,
        test_questions: List[str],
        reference_answers: Optional[List[str]] = None,
        format_requirements: Optional[Dict[str, Any]] = None,
    ) -> Dict:
        """评估指定版本的模型效果

        Args:
            version_name: LoRA 版本名称
            test_questions: 测试问题列表
            reference_answers: 参考答案列表（用于幻觉检测）
            format_requirements: 格式要求配置

        Returns:
            评估结果字典
        """
        try:
            # 加载指定版本
            from app.finetune.version_service import version_service
            load_result = version_service.load_version(version_name)
            if not load_result["success"]:
                return {"success": False, "error": load_result.get("error", "加载版本失败")}

            results = {
                "version_name": version_name,
                "timestamp": datetime.now().isoformat(),
                "test_count": len(test_questions),
                "ppl": None,
                "hallucination_rate": None,
                "format_compliance_rate": None,
                "quality_score": None,
                "details": [],
            }

            # 收集模型输出
            outputs = []
            for i, question in enumerate(test_questions):
                try:
                    response = model_manager.chat(question)
                    outputs.append({
                        "question": question,
                        "response": response,
                        "reference": reference_answers[i] if reference_answers and i < len(reference_answers) else None,
                    })
                except Exception as e:
                    logger.error(f"生成回答失败: {e}")
                    outputs.append({
                        "question": question,
                        "response": "",
                        "error": str(e),
                        "reference": reference_answers[i] if reference_answers and i < len(reference_answers) else None,
                    })

            # 计算 PPL (困惑度)
            ppl_result = self._calculate_ppl(outputs)
            results["ppl"] = ppl_result

            # 计算幻觉率
            hallucination_result = self._calculate_hallucination(outputs, reference_answers)
            results["hallucination_rate"] = hallucination_result

            # 计算格式合规率
            format_result = self._calculate_format_compliance(outputs, format_requirements)
            results["format_compliance_rate"] = format_result

            # 计算综合质量评分
            results["quality_score"] = self._calculate_quality_score(
                ppl_result.get("mean", 10),
                hallucination_result.get("rate", 0.5),
                format_result.get("rate", 0.5),
            )

            results["details"] = outputs
            results["success"] = True

            # 保存评估结果
            self._save_evaluation_result(version_name, results)

            # 卸载版本，恢复基座模型
            version_service.unload_version()

            return results

        except Exception as e:
            logger.error(f"评估失败: {e}")
            return {"success": False, "error": str(e)}

    def compare_versions(
        self,
        version_names: List[str],
        test_questions: List[str],
        reference_answers: Optional[List[str]] = None,
        format_requirements: Optional[Dict[str, Any]] = None,
    ) -> Dict:
        """对比多个版本的评估结果

        Args:
            version_names: 版本名称列表
            test_questions: 测试问题列表
            reference_answers: 参考答案列表
            format_requirements: 格式要求

        Returns:
            对比结果字典
        """
        try:
            comparison_results = {
                "versions": version_names,
                "test_questions": test_questions,
                "timestamp": datetime.now().isoformat(),
                "results": {},
                "summary": {},
            }

            for version_name in version_names:
                eval_result = self.evaluate_version(
                    version_name,
                    test_questions,
                    reference_answers,
                    format_requirements,
                )
                comparison_results["results"][version_name] = eval_result

            # 计算对比摘要
            comparison_results["summary"] = self._generate_comparison_summary(
                comparison_results["results"]
            )

            comparison_results["success"] = True
            return comparison_results

        except Exception as e:
            logger.error(f"版本对比失败: {e}")
            return {"success": False, "error": str(e)}

    def _calculate_ppl(self, outputs: List[Dict]) -> Dict:
        """计算困惑度 (Perplexity)

        PPL = exp(-1/N * sum(log P(token)))
        困惑度越低，模型对文本的预测越准确

        Args:
            outputs: 模型输出列表

        Returns:
            PPL 统计结果
        """
        try:
            ppl_values = []

            for output in outputs:
                response = output.get("response", "")
                if not response:
                    continue

                # 使用模型计算 PPL
                try:
                    if model_manager.current_model and hasattr(model_manager.current_model, 'compute_ppl'):
                        ppl = model_manager.current_model.compute_ppl(response)
                        ppl_values.append(ppl)
                    else:
                        # 简化计算：基于 token 长度和响应质量的近似 PPL
                        # 实际应使用模型的真实 PPL 计算
                        token_count = len(response.split())
                        if token_count > 0:
                            # 使用启发式方法：更短、更精确的回答通常 PPL 更低
                            approx_ppl = 3.0 + (token_count / 100)  # 基础值 + 长度惩罚
                            ppl_values.append(approx_ppl)
                except Exception as e:
                    logger.warning(f"PPL 计算失败: {e}")
                    ppl_values.append(10.0)  # 默认高困惑度

            if not ppl_values:
                return {"mean": 10.0, "min": 10.0, "max": 10.0, "std": 0}

            return {
                "mean": sum(ppl_values) / len(ppl_values),
                "min": min(ppl_values),
                "max": max(ppl_values),
                "std": self._std(ppl_values),
                "values": ppl_values,
            }

        except Exception as e:
            logger.error(f"PPL 计算失败: {e}")
            return {"mean": 10.0, "error": str(e)}

    def _calculate_hallucination(
        self,
        outputs: List[Dict],
        reference_answers: Optional[List[str]] = None,
    ) -> Dict:
        """计算幻觉率

        幻觉检测规则:
        1. 检测与输入问题无关的信息
        2. 检测不可验证的事实声明
        3. 检测与参考答案冲突的信息

        Args:
            outputs: 模型输出列表
            reference_answers: 参考答案列表

        Returns:
            幻觉检测结果
        """
        try:
            hallucination_count = 0
            details = []

            for i, output in enumerate(outputs):
                response = output.get("response", "")
                question = output.get("question", "")
                reference = reference_answers[i] if reference_answers and i < len(reference_answers) else None

                hallucination_score = 0
                hallucination_types = []

                # 检测 1: 无关信息
                if self._detect_irrelevant_info(question, response):
                    hallucination_score += 0.3
                    hallucination_types.append("无关信息")

                # 检测 2: 不可验证的事实声明
                unverifiable_facts = self._detect_unverifiable_facts(response)
                if unverifiable_facts:
                    hallucination_score += 0.2 * len(unverifiable_facts) / max(len(response.split()), 1)
                    hallucination_types.append("不可验证事实")

                # 检测 3: 与参考答案冲突
                if reference and self._detect_conflict(response, reference):
                    hallucination_score += 0.4
                    hallucination_types.append("与参考冲突")

                is_hallucination = hallucination_score > 0.3
                if is_hallucination:
                    hallucination_count += 1

                details.append({
                    "question": question,
                    "hallucination_score": hallucination_score,
                    "is_hallucination": is_hallucination,
                    "types": hallucination_types,
                })

            rate = hallucination_count / len(outputs) if outputs else 0

            return {
                "rate": rate,
                "count": hallucination_count,
                "total": len(outputs),
                "details": details,
            }

        except Exception as e:
            logger.error(f"幻觉检测失败: {e}")
            return {"rate": 0.5, "error": str(e)}

    def _calculate_format_compliance(
        self,
        outputs: List[Dict],
        format_requirements: Optional[Dict[str, Any]] = None,
    ) -> Dict:
        """计算格式合规率

        检测输出是否符合预期格式:
        - 结构化格式 (如步骤列表、表格)
        - 特定关键词要求
        - 长度限制

        Args:
            outputs: 模型输出列表
            format_requirements: 格式要求

        Returns:
            格式合规检测结果
        """
        try:
            if not format_requirements:
                # 默认格式要求：回答应为段落或列表结构
                format_requirements = {
                    "min_length": 10,
                    "max_length": 500,
                    "allow_list": True,
                    "allow_paragraph": True,
                }

            compliant_count = 0
            details = []

            for output in outputs:
                response = output.get("response", "")
                is_compliant = True
                issues = []

                # 检测长度
                length = len(response)
                min_len = format_requirements.get("min_length", 10)
                max_len = format_requirements.get("max_length", 500)

                if length < min_len:
                    is_compliant = False
                    issues.append(f"长度过短 ({length} < {min_len})")
                if length > max_len:
                    is_compliant = False
                    issues.append(f"长度过长 ({length} > {max_len})")

                # 检测结构化格式
                has_list = bool(re.search(r'^\s*[\d一二三四五六七八九十]+[\.、]', response, re.MULTILINE))
                has_paragraph = len(response.split('\n\n')) > 1 or response.count('.') > 2

                if format_requirements.get("require_list") and not has_list:
                    is_compliant = False
                    issues.append("缺少列表结构")

                if format_requirements.get("require_paragraph") and not has_paragraph:
                    is_compliant = False
                    issues.append("缺少段落结构")

                # 检测必需关键词
                required_keywords = format_requirements.get("required_keywords", [])
                for keyword in required_keywords:
                    if keyword not in response:
                        is_compliant = False
                        issues.append(f"缺少关键词: {keyword}")

                # 检测禁止内容
                forbidden_patterns = format_requirements.get("forbidden_patterns", [])
                for pattern in forbidden_patterns:
                    if re.search(pattern, response):
                        is_compliant = False
                        issues.append(f"包含禁止内容: {pattern}")

                if is_compliant:
                    compliant_count += 1

                details.append({
                    "question": output.get("question", ""),
                    "is_compliant": is_compliant,
                    "issues": issues,
                })

            rate = compliant_count / len(outputs) if outputs else 0

            return {
                "rate": rate,
                "compliant_count": compliant_count,
                "total": len(outputs),
                "details": details,
            }

        except Exception as e:
            logger.error(f"格式合规检测失败: {e}")
            return {"rate": 0.5, "error": str(e)}

    def _calculate_quality_score(
        self,
        ppl: float,
        hallucination_rate: float,
        format_compliance_rate: float,
    ) -> float:
        """计算综合质量评分

        权重:
        - PPL: 30% (越低越好)
        - 幻觉率: 40% (越低越好)
        - 格式合规率: 30% (越高越好)

        Args:
            ppl: 困惑度
            hallucination_rate: 幻觉率
            format_compliance_rate: 格式合规率

        Returns:
            综合评分 (0-100)
        """
        try:
            # PPL 评分 (PPL 越低越好，典型值 3-10)
            ppl_score = max(0, min(100, 100 - (ppl - 3) * 10))

            # 幻觉率评分 (越低越好)
            hallucination_score = max(0, min(100, 100 - hallucination_rate * 100))

            # 格式合规率评分 (越高越好)
            format_score = max(0, min(100, format_compliance_rate * 100))

            # 综合评分
            quality_score = (
                ppl_score * 0.3 +
                hallucination_score * 0.4 +
                format_score * 0.3
            )

            return round(quality_score, 2)

        except Exception as e:
            logger.error(f"质量评分计算失败: {e}")
            return 50.0

    def _detect_irrelevant_info(self, question: str, response: str) -> bool:
        """检测响应中是否包含与问题无关的信息"""
        # 简化检测：检查响应是否包含明显无关的主题转换
        irrelevant_patterns = [
            r"另外.*",
            r"顺便.*",
            r"顺便说.*",
            r"值得一提的是.*",
        ]

        question_keywords = set(question.split())
        response_keywords = set(response.split())

        # 计算关键词重叠率
        if not question_keywords:
            return False

        overlap = len(question_keywords & response_keywords) / len(question_keywords)
        return overlap < 0.1  # 重叠率低于 10% 视为无关

    def _detect_unverifiable_facts(self, response: str) -> List[str]:
        """检测不可验证的事实声明"""
        unverifiable_patterns = [
            r"据统计.*",
            r"研究表明.*",
            r"数据显示.*",
            r"专家表示.*",
            r"最新消息.*",
        ]

        facts = []
        for pattern in unverifiable_patterns:
            matches = re.findall(pattern, response)
            facts.extend(matches)

        return facts

    def _detect_conflict(self, response: str, reference: str) -> bool:
        """检测响应与参考答案的冲突"""
        # 简化检测：检查关键数值/日期是否冲突
        response_numbers = re.findall(r'\d+', response)
        reference_numbers = re.findall(r'\d+', reference)

        # 如果参考中有具体数值，响应中没有或不同
        if reference_numbers and not response_numbers:
            return True

        # 检测否定词冲突
        response_negatives = ["不", "没有", "无法", "不能", "禁止"]
        reference_negatives = ["不", "没有", "无法", "不能", "禁止"]

        response_has_negative = any(n in response for n in response_negatives)
        reference_has_negative = any(n in reference for n in reference_negatives)

        if response_has_negative != reference_has_negative:
            return True

        return False

    def _std(self, values: List[float]) -> float:
        """计算标准差"""
        if not values:
            return 0
        mean = sum(values) / len(values)
        variance = sum((v - mean) ** 2 for v in values) / len(values)
        return math.sqrt(variance)

    def _generate_comparison_summary(self, results: Dict[str, Dict]) -> Dict:
        """生成对比摘要"""
        summary = {
            "best_version": None,
            "metrics_comparison": {},
        }

        valid_results = {
            name: r for name, r in results.items()
            if r.get("success") and r.get("quality_score")
        }

        if valid_results:
            # 找出最佳版本
            best_version = max(
                valid_results.keys(),
                key=lambda x: valid_results[x]["quality_score"]
            )
            summary["best_version"] = best_version

            # 各指标对比
            for metric in ["ppl", "hallucination_rate", "format_compliance_rate", "quality_score"]:
                summary["metrics_comparison"][metric] = {
                    name: r.get(metric, {}).get("mean", r.get(metric, r.get("rate", 0)))
                    for name, r in valid_results.items()
                }

        return summary

    def _save_evaluation_result(self, version_name: str, result: Dict):
        """保存评估结果"""
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        filename = f"{version_name}_{timestamp}.json"
        filepath = self.EVALUATION_DIR / filename

        with open(filepath, 'w', encoding='utf-8') as f:
            json.dump(result, f, ensure_ascii=False, indent=2)

        logger.info(f"评估结果已保存: {filepath}")

    def get_evaluation_history(self, version_name: Optional[str] = None) -> List[Dict]:
        """获取评估历史记录"""
        evaluations = []

        for filepath in self.EVALUATION_DIR.glob("*.json"):
            try:
                with open(filepath, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                    if version_name is None or data.get("version_name") == version_name:
                        evaluations.append({
                            "filepath": str(filepath),
                            "version_name": data.get("version_name"),
                            "timestamp": data.get("timestamp"),
                            "quality_score": data.get("quality_score"),
                        })
            except Exception as e:
                logger.warning(f"读取评估文件失败 {filepath}: {e}")

        # 按时间排序
        evaluations.sort(key=lambda x: x.get("timestamp", ""), reverse=True)
        return evaluations


# 全局服务实例
evaluation_service = EvaluationService()