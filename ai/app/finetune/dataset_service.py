"""数据集管理服务 - Excel转JSON、数据校验清洗"""

import os
import json
import re
import hashlib
import pandas as pd
from typing import Dict, List, Any, Optional, Tuple
from pathlib import Path

from loguru import logger
from app.settings import settings


class DatasetService:
    """微调数据集管理服务

    功能:
    - Excel → JSON 转换（LLaMA-Factory 标准格式）
    - 数据集校验（格式、重复、矛盾检测）
    - 数据清洗降噪
    - 统计分析
    """

    # LLaMA-Factory SFT 标准字段
    REQUIRED_FIELDS = ["instruction", "output"]
    OPTIONAL_FIELDS = ["input", "system"]

    def __init__(self):
        self.dataset_dir = Path(settings.MODEL_BASE_PATH) / "datasets"
        self.dataset_dir.mkdir(parents=True, exist_ok=True)

    def upload_excel(
        self,
        file_content: bytes,
        filename: str,
        dataset_name: Optional[str] = None,
    ) -> Dict[str, Any]:
        """上传 Excel 文件并转换为 JSON 数据集

        Args:
            file_content: Excel 文件字节内容
            filename: 原始文件名
            dataset_name: 数据集名称（不指定则使用文件名）

        Returns:
            转换结果，包含 JSON 文件路径和统计信息
        """
        try:
            # 解析 Excel
            df = pd.read_excel(pd.io.common.BytesIO(file_content))

            # 校验列名
            column_mapping = self._normalize_columns(df.columns.tolist())
            if not column_mapping:
                raise ValueError(
                    f"Excel 列名不符合规范，需要包含: instruction, input(可选), output"
                )

            # 重命名列
            df = df.rename(columns=column_mapping)

            # 转换为 JSON
            records = []
            for idx, row in df.iterrows():
                record = {
                    "instruction": str(row.get("instruction", "")).strip(),
                    "input": str(row.get("input", "")).strip() if "input" in df.columns else "",
                    "output": str(row.get("output", "")).strip(),
                }
                # 跳过空记录
                if not record["instruction"] or not record["output"]:
                    continue
                records.append(record)

            if not records:
                raise ValueError("Excel 文件无有效数据行")

            # 数据集名称
            if not dataset_name:
                dataset_name = Path(filename).stem

            # 保存 JSON 文件
            json_filename = f"{dataset_name}.json"
            json_path = self.dataset_dir / json_filename

            with open(json_path, "w", encoding="utf-8") as f:
                json.dump(records, f, ensure_ascii=False, indent=2)

            # 统计信息
            stats = self._analyze_dataset(records)

            logger.info(
                f"Excel 转换完成: {filename} -> {json_filename}, "
                f"有效样本={len(records)}, 唯一问题={stats['unique_questions']}"
            )

            return {
                "success": True,
                "json_path": str(json_path),
                "dataset_name": dataset_name,
                "total_records": len(records),
                "stats": stats,
            }

        except Exception as e:
            logger.error(f"Excel 转换失败: {e}")
            return {"success": False, "error": str(e)}

    def upload_json(
        self,
        file_content: bytes,
        filename: str,
        dataset_name: Optional[str] = None,
    ) -> Dict[str, Any]:
        """直接上传 JSON 数据集文件

        Args:
            file_content: JSON 文件字节内容
            filename: 原始文件名
            dataset_name: 数据集名称

        Returns:
            上传结果
        """
        try:
            # 解析 JSON
            records = json.loads(file_content.decode("utf-8"))

            if not isinstance(records, list):
                raise ValueError("JSON 必须是数组格式")

            # 校验格式
            validation_result = self.validate_records(records)
            if not validation_result["valid"]:
                raise ValueError(validation_result["errors"][0])

            # 数据集名称
            if not dataset_name:
                dataset_name = Path(filename).stem

            # 保存文件
            json_filename = f"{dataset_name}.json"
            json_path = self.dataset_dir / json_filename

            with open(json_path, "w", encoding="utf-8") as f:
                json.dump(records, f, ensure_ascii=False, indent=2)

            stats = self._analyze_dataset(records)

            logger.info(f"JSON 数据集上传完成: {json_filename}, 样本数={len(records)}")

            return {
                "success": True,
                "json_path": str(json_path),
                "dataset_name": dataset_name,
                "total_records": len(records),
                "stats": stats,
            }

        except Exception as e:
            logger.error(f"JSON 上传失败: {e}")
            return {"success": False, "error": str(e)}

    def validate_records(self, records: List[Dict]) -> Dict[str, Any]:
        """校验数据集记录格式

        Args:
            records: 数据集记录列表

        Returns:
            校验结果
        """
        errors = []
        warnings = []

        for i, record in enumerate(records):
            # 必填字段检查
            for field in self.REQUIRED_FIELDS:
                if field not in record:
                    errors.append(f"第 {i+1} 条记录缺少必填字段: {field}")
                elif not str(record.get(field, "")).strip():
                    errors.append(f"第 {i+1} 条记录字段 {field} 为空")

            # 字段类型检查
            for field in record:
                if field not in self.REQUIRED_FIELDS + self.OPTIONAL_FIELDS:
                    warnings.append(f"第 {i+1} 条记录包含非标准字段: {field}")

        return {
            "valid": len(errors) == 0,
            "errors": errors,
            "warnings": warnings,
        }

    def validate_dataset(self, dataset_path: str) -> Dict[str, Any]:
        """完整数据集校验（格式+质量）

        包含:
        - 格式校验
        - 重复检测
        - 矛盾答案检测
        - 质量统计

        Args:
            dataset_path: 数据集文件路径

        Returns:
            校验报告
        """
        try:
            with open(dataset_path, "r", encoding="utf-8") as f:
                records = json.load(f)

            # 基础格式校验
            format_result = self.validate_records(records)

            # 重复检测
            duplicates = self._detect_duplicates(records)

            # 矛盾答案检测
            contradictions = self._detect_contradictions(records)

            # 质量分析
            quality = self._analyze_quality(records)

            return {
                "success": True,
                "dataset_path": dataset_path,
                "total_records": len(records),
                "format": format_result,
                "duplicates": duplicates,
                "contradictions": contradictions,
                "quality": quality,
                "passed": format_result["valid"]
                    and duplicates["count"] == 0
                    and contradictions["count"] == 0,
            }

        except Exception as e:
            return {"success": False, "error": str(e)}

    def list_datasets(self) -> List[Dict[str, Any]]:
        """列出所有数据集

        Returns:
            数据集列表
        """
        datasets = []
        for json_file in self.dataset_dir.glob("*.json"):
            try:
                with open(json_file, "r", encoding="utf-8") as f:
                    records = json.load(f)
                stats = self._analyze_dataset(records)
                datasets.append({
                    "name": json_file.stem,
                    "path": str(json_file),
                    "records": len(records),
                    "created_at": json_file.stat().st_ctime,
                    "stats": stats,
                })
            except Exception as e:
                logger.warning(f"读取数据集失败: {json_file}, {e}")

        return sorted(datasets, key=lambda x: x["created_at"], reverse=True)

    def delete_dataset(self, dataset_name: str) -> Dict[str, Any]:
        """删除数据集

        Args:
            dataset_name: 数据集名称

        Returns:
            删除结果
        """
        json_path = self.dataset_dir / f"{dataset_name}.json"
        if not json_path.exists():
            return {"success": False, "error": "数据集不存在"}

        try:
            json_path.unlink()
            logger.info(f"数据集已删除: {dataset_name}")
            return {"success": True, "deleted": dataset_name}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def _normalize_columns(self, columns: List[str]) -> Optional[Dict[str, str]]:
        """标准化 Excel 列名映射

        支持多种常见写法:
        - instruction: instruction/指令/问题/question
        - input: input/输入/场景/context
        - output: output/输出/答案/answer/response

        Args:
            columns: 原始列名列表

        Returns:
            列名映射字典，不符合规范返回 None
        """
        mapping = {}

        # 指令字段映射
        instruction_aliases = ["instruction", "指令", "问题", "question", "prompt"]
        for col in columns:
            col_lower = col.lower().strip()
            if col_lower in instruction_aliases or col.strip() in instruction_aliases:
                mapping[col] = "instruction"

        # 输入字段映射
        input_aliases = ["input", "输入", "场景", "context", "背景"]
        for col in columns:
            col_lower = col.lower().strip()
            if col_lower in input_aliases or col.strip() in input_aliases:
                mapping[col] = "input"

        # 输出字段映射
        output_aliases = ["output", "输出", "答案", "answer", "response", "回答"]
        for col in columns:
            col_lower = col.lower().strip()
            if col_lower in output_aliases or col.strip() in output_aliases:
                mapping[col] = "output"

        # 必须包含 instruction 和 output
        if "instruction" not in mapping or "output" not in mapping:
            return None

        return mapping

    def _detect_duplicates(self, records: List[Dict]) -> Dict[str, Any]:
        """检测重复样本

        Args:
            records: 数据集记录列表

        Returns:
            重复检测结果
        """
        seen = {}
        duplicates = []

        for i, record in enumerate(records):
            # 使用 instruction + input 作为唯一标识
            key = hashlib.md5(
                (record.get("instruction", "") + record.get("input", "")).encode()
            ).hexdigest()

            if key in seen:
                duplicates.append({
                    "index": i + 1,
                    "duplicate_of": seen[key] + 1,
                    "instruction": record.get("instruction", "")[:50],
                })
            else:
                seen[key] = i

        return {
            "count": len(duplicates),
            "details": duplicates[:10],  # 只返回前10条
        }

    def _detect_contradictions(self, records: List[Dict]) -> Dict[str, Any]:
        """检测矛盾答案（相同问题不同答案）

        Args:
            records: 数据集记录列表

        Returns:
            矛盾检测结果
        """
        question_outputs = {}

        for i, record in enumerate(records):
            question = record.get("instruction", "") + record.get("input", "")
            output = record.get("output", "")

            if question in question_outputs:
                if question_outputs[question]["output"] != output:
                    question_outputs[question]["contradictions"].append({
                        "index": i + 1,
                        "output": output[:100],
                    })
            else:
                question_outputs[question] = {
                    "first_index": i + 1,
                    "output": output,
                    "contradictions": [],
                }

        # 提取矛盾项
        contradictions = []
        for question, data in question_outputs.items():
            if data["contradictions"]:
                contradictions.append({
                    "question": question[:50],
                    "first_index": data["first_index"],
                    "contradictions": data["contradictions"],
                })

        return {
            "count": len(contradictions),
            "details": contradictions[:5],
        }

    def _analyze_dataset(self, records: List[Dict]) -> Dict[str, Any]:
        """数据集统计分析

        Args:
            records: 数据集记录列表

        Returns:
            统计信息
        """
        # 唯一问题数
        questions = set(
            r.get("instruction", "") + r.get("input", "") for r in records
        )

        # 平均长度
        avg_instruction_len = sum(
            len(r.get("instruction", "")) for r in records
        ) / len(records) if records else 0
        avg_output_len = sum(
            len(r.get("output", "")) for r in records
        ) / len(records) if records else 0

        # 有 input 的比例
        with_input = sum(1 for r in records if r.get("input", "")) / len(records)

        return {
            "unique_questions": len(questions),
            "avg_instruction_length": round(avg_instruction_len, 1),
            "avg_output_length": round(avg_output_len, 1),
            "with_input_ratio": round(with_input, 2),
        }

    def _analyze_quality(self, records: List[Dict]) -> Dict[str, Any]:
        """数据质量分析

        Args:
            records: 数据集记录列表

        Returns:
            质量分析结果
        """
        issues = []

        for i, record in enumerate(records):
            output = record.get("output", "")
            instruction = record.get("instruction", "")

            # 过短输出
            if len(output) < 10:
                issues.append({
                    "type": "short_output",
                    "index": i + 1,
                    "message": f"输出过短: {len(output)} 字符",
                })

            # 过长输出
            if len(output) > 2000:
                issues.append({
                    "type": "long_output",
                    "index": i + 1,
                    "message": f"输出过长: {len(output)} 字符",
                })

            # 口语化词汇检测（简单规则）
            casual_words = ["哈哈", "嗯嗯", "哎呀", "好吧", "随便"]
            for word in casual_words:
                if word in output:
                    issues.append({
                        "type": "casual_word",
                        "index": i + 1,
                        "message": f"包含口语化词汇: {word}",
                    })

        return {
            "score": max(0, 100 - len(issues) * 5),
            "issues": issues[:10],
            "total_issues": len(issues),
        }

    def get_template_path(self) -> Path:
        """获取模板文件路径"""
        return self.dataset_dir / "微调数据集模板.xlsx"

    def create_template(self) -> None:
        """创建 Excel 数据集模板文件

        模板包含:
        - 标准列名 (instruction, input, output)
        - 中文列名别名说明
        - 示例数据行
        """
        template_path = self.get_template_path()

        # 创建示例数据
        example_data = [
            {
                "instruction": "公司的年假政策是什么？",
                "input": "",
                "output": "根据公司规定：入职满1年不满10年，年假5天；满10年不满20年，年假10天；满20年以上，年假15天。年假需提前一周在OA系统申请。",
            },
            {
                "instruction": "如何处理客户投诉？",
                "input": "客户投诉产品质量问题",
                "output": '【客服标准话术】收到质量投诉后：1) 致歉安抚："非常抱歉给您带来不便"；2) 记录详情：产品型号、批次号、问题描述；3) 2小时内转交质检部门；4) 24小时内给出初步处理方案。',
            },
            {
                "instruction": "产品保修期是多久？",
                "input": "",
                "output": "公司产品保修期为12个月，从购买日期起计算。保修期内，因产品质量问题导致的故障可免费维修或更换。人为损坏不在保修范围内。",
            },
            {
                "instruction": "如何申请加班调休？",
                "input": "",
                "output": "加班调休申请流程：1) 在OA系统填写加班记录；2) 直属领导审批确认；3) 人事部门核算加班时长；4) 在排班系统申请调休时间；5) 部门主管批准后生效。",
            },
            {
                "instruction": "新员工入职流程是什么？",
                "input": "",
                "output": "新员工入职流程：1) 报到当天携带身份证、学历证书原件；2) 人事部门办理入职手续、签订劳动合同；3) 领取工牌、办公用品；4) 参加新员工培训；5) 分配工位、开通系统账号。",
            },
        ]

        # 创建 DataFrame
        df = pd.DataFrame(example_data)

        # 添加说明行（作为第二行）
        explanation_row = pd.DataFrame([
            {
                "instruction": "【列名说明】instruction=指令/问题 | input=输入场景(可选) | output=输出答案",
                "input": "【示例】填写具体业务场景",
                "output": "【示例】填写标准回答",
            }
        ])

        # 合并数据
        df_with_explanation = pd.concat([explanation_row, df], ignore_index=True)

        # 保存模板
        df_with_explanation.to_excel(template_path, index=False, engine="openpyxl")

        logger.info(f"数据集模板已创建: {template_path}")


# 全局数据集服务实例
dataset_service = DatasetService()