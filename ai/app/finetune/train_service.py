"""训练服务 - LLaMA-Factory 封装"""

import os
import json
import time
import subprocess
import threading
import re
import shutil
from pathlib import Path
from typing import Dict, List, Any, Optional
from datetime import datetime

from loguru import logger
from app.utils import TaskInfo, task_manager, TaskStatus
from app.settings import settings


class TrainService:
    """微调训练服务 - LLaMA-Factory 封装

    功能:
    - 调用 llamafactory CLI/API 进行训练
    - 实时进度解析（从训练日志）
    - 训练参数配置
    - 支持多种训练模式（LoRA/QLoRA）
    """

    # 支持的训练模式
    TRAIN_METHODS = ["lora", "qlora_4bit", "qlora_8bit", "full"]

    # 默认训练参数
    DEFAULT_PARAMS = {
        "learning_rate": 5e-5,
        "epochs": 3,
        "batch_size": 4,
        "gradient_accumulation_steps": 4,
        "lora_rank": 8,
        "lora_alpha": 16,
        "max_seq_length": 512,
        "warmup_ratio": 0.1,
        "logging_steps": 10,
    }

    def __init__(self):
        self.output_dir = Path(settings.FINETUNE_OUTPUT_DIR)
        self.output_dir.mkdir(parents=True, exist_ok=True)

        # 训练任务状态缓存
        self._active_tasks: Dict[str, Dict] = {}

        # 训练日志缓存
        self._log_buffers: Dict[str, List[str]] = {}

    def start_train(
        self,
        task_id: str,
        dataset_path: str,
        model_path: str,
        output_name: str,
        train_params: Dict[str, Any],
        method: str = "lora",
    ) -> Dict[str, Any]:
        """启动微调训练任务

        Args:
            task_id: 任务ID
            dataset_path: 数据集路径
            model_path: 基座模型路径
            output_name: 输出模型名称
            train_params: 训练参数
            method: 训练方法（lora/qlora_4bit/qlora_8bit）

        Returns:
            启动结果
        """
        # 校验训练方法
        if method not in self.TRAIN_METHODS:
            return {
                "success": False,
                "error": f"不支持的训练方法: {method}, 支持: {self.TRAIN_METHODS}",
            }

        # 校验数据集
        if not os.path.exists(dataset_path):
            return {"success": False, "error": f"数据集不存在: {dataset_path}"}

        # 校验模型
        if not os.path.exists(model_path):
            return {"success": False, "error": f"基座模型不存在: {model_path}"}

        # 输出路径
        output_path = self.output_dir / output_name
        output_path.mkdir(parents=True, exist_ok=True)

        # 合并训练参数
        params = {**self.DEFAULT_PARAMS, **train_params}

        # 构建训练配置
        config = self._build_train_config(
            dataset_path=dataset_path,
            model_path=model_path,
            output_path=str(output_path),
            params=params,
            method=method,
        )

        # 保存配置文件
        config_path = output_path / "train_config.yaml"
        self._save_config(config, config_path)

        # 记录任务状态
        self._active_tasks[task_id] = {
            "config_path": str(config_path),
            "output_path": str(output_path),
            "method": method,
            "status": "running",
            "progress": 0,
            "current_epoch": 0,
            "current_step": 0,
            "total_steps": 0,
            "loss": None,
            "started_at": time.time(),
        }

        # 初始化日志缓存
        self._log_buffers[task_id] = []

        # 在后台线程启动训练
        thread = threading.Thread(
            target=self._run_train_thread,
            args=(task_id, str(config_path)),
            daemon=True,
        )
        thread.start()

        logger.info(
            f"训练任务已启动: task_id={task_id}, method={method}, "
            f"dataset={dataset_path}, model={model_path}"
        )

        return {
            "success": True,
            "task_id": task_id,
            "config_path": str(config_path),
            "output_path": str(output_path),
            "method": method,
        }

    def get_progress(self, task_id: str) -> Dict[str, Any]:
        """获取训练进度

        Args:
            task_id: 任务ID

        Returns:
            进度信息
        """
        if task_id not in self._active_tasks:
            return {
                "success": False,
                "error": "任务不存在",
            }

        task_info = self._active_tasks[task_id]

        # 从日志解析最新进度
        self._parse_progress_from_logs(task_id)

        return {
            "success": True,
            "task_id": task_id,
            "status": task_info["status"],
            "progress": task_info["progress"],
            "current_epoch": task_info["current_epoch"],
            "current_step": task_info["current_step"],
            "total_steps": task_info["total_steps"],
            "loss": task_info["loss"],
            "elapsed_time": time.time() - task_info["started_at"],
            "logs": self._log_buffers.get(task_id, [])[-50:],  # 最近50条日志
        }

    def stop_train(self, task_id: str) -> Dict[str, Any]:
        """停止训练任务

        Args:
            task_id: 任务ID

        Returns:
            停止结果
        """
        if task_id not in self._active_tasks:
            return {"success": False, "error": "任务不存在"}

        # 更新状态为已停止
        self._active_tasks[task_id]["status"] = "stopped"

        logger.info(f"训练任务已停止: {task_id}")
        return {"success": True, "task_id": task_id, "stopped": True}

    def list_output_models(self) -> List[Dict[str, Any]]:
        """列出已训练输出的模型版本

        Returns:
            模型版本列表
        """
        models = []
        for model_dir in self.output_dir.iterdir():
            if not model_dir.is_dir():
                continue

            # 检查是否有 LoRA 参数
            adapter_file = model_dir / "adapter_config.json"
            if not adapter_file.exists():
                continue

            try:
                with open(adapter_file, "r", encoding="utf-8") as f:
                    adapter_config = json.load(f)

                # 训练日志
                train_log_path = model_dir / "train_log.json"
                train_log = None
                if train_log_path.exists():
                    with open(train_log_path, "r", encoding="utf-8") as f:
                        train_log = json.load(f)

                models.append({
                    "name": model_dir.name,
                    "path": str(model_dir),
                    "adapter_config": adapter_config,
                    "train_log": train_log,
                    "created_at": model_dir.stat().st_ctime,
                    "size_mb": sum(
                        f.stat().st_size for f in model_dir.rglob("*") if f.is_file()
                    ) / (1024 * 1024),
                })
            except Exception as e:
                logger.warning(f"读取模型版本失败: {model_dir}, {e}")

        return sorted(models, key=lambda x: x["created_at"], reverse=True)

    def _build_train_config(
        self,
        dataset_path: str,
        model_path: str,
        output_path: str,
        params: Dict[str, Any],
        method: str,
    ) -> Dict[str, Any]:
        """构建 LLaMA-Factory 训练配置

        Args:
            dataset_path: 数据集路径
            model_path: 基座模型路径
            output_path: 输出路径
            params: 训练参数
            method: 训练方法

        Returns:
            配置字典
        """
        config = {
            # 模型配置
            "model_name_or_path": model_path,
            "output_dir": output_path,

            # 数据配置
            "dataset": "custom",
            "dataset_dir": os.path.dirname(dataset_path),
            "cutoff_len": params["max_seq_length"],
            "preprocessing_num_workers": 4,

            # 训练配置
            "stage": "sft",
            "do_train": True,
            "finetuning_type": "lora",
            "num_train_epochs": params["epochs"],
            "per_device_train_batch_size": params["batch_size"],
            "gradient_accumulation_steps": params["gradient_accumulation_steps"],
            "learning_rate": params["learning_rate"],
            "lr_scheduler_type": "cosine",
            "warmup_ratio": params["warmup_ratio"],
            "logging_steps": params["logging_steps"],
            "save_steps": 500,
            "save_strategy": "epoch",

            # LoRA 配置
            "lora_rank": params["lora_rank"],
            "lora_alpha": params["lora_alpha"],
            "lora_dropout": 0.1,
            "lora_target": "q_proj,v_proj,k_proj,o_proj",

            # 系统配置
            "bf16": True,  # 使用 BF16（GPU 支持）
            "gradient_checkpointing": True,
            "optim": "adamw_torch",
            "report_to": "none",  # 禁用 wandb 等报告

            # 私有化配置
            "use_hf_hub": False,  # 禁用 Hub 上传
            "hub_token": None,
        }

        # QLoRA 量化配置
        if method == "qlora_4bit":
            config["quantization_bit"] = 4
            config["quantization_method"] = "bitsandbytes"
        elif method == "qlora_8bit":
            config["quantization_bit"] = 8
            config["quantization_method"] = "bitsandbytes"

        # 数据集文件名（LLaMA-Factory 格式）
        config["dataset_dir"] = os.path.dirname(dataset_path)
        config["dataset"] = os.path.splitext(os.path.basename(dataset_path))[0]

        return config

    def _save_config(self, config: Dict[str, Any], config_path: Path) -> None:
        """保存训练配置为 YAML 文件

        Args:
            config: 配置字典
            config_path: 配置文件路径
        """
        import yaml

        with open(config_path, "w", encoding="utf-8") as f:
            yaml.dump(config, f, default_flow_style=False, allow_unicode=True)

        logger.info(f"训练配置已保存: {config_path}")

    def _run_train_thread(self, task_id: str, config_path: str) -> None:
        """训练线程执行函数

        Args:
            task_id: 任务ID
            config_path: 配置文件路径
        """
        try:
            # 设置离线模式环境变量
            os.environ["HF_HUB_OFFLINE"] = "1"
            os.environ["TRANSFORMERS_OFFLINE"] = "1"

            # 调用 llamafactory CLI
            cmd = [
                "llamafactory-cli",
                "train",
                config_path,
            ]

            logger.info(f"启动 llamafactory: {cmd}")

            # 使用 subprocess 实时读取输出
            process = subprocess.Popen(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                encoding="utf-8",
                bufsize=1,  # 行缓冲
            )

            # 实时读取输出
            for line in iter(process.stdout.readline, ""):
                if task_id not in self._active_tasks:
                    break  # 任务已停止

                line = line.strip()
                if line:
                    # 记录日志
                    self._log_buffers[task_id].append(line)

                    # 解析进度
                    self._parse_log_line(task_id, line)

                    logger.debug(f"[{task_id}] {line}")

            process.wait()

            # 更新状态
            if process.returncode == 0:
                self._active_tasks[task_id]["status"] = "completed"
                self._active_tasks[task_id]["progress"] = 100

                # 保存训练完成日志
                self._save_train_log(task_id)

                logger.info(f"训练完成: {task_id}")
            else:
                self._active_tasks[task_id]["status"] = "failed"
                logger.error(f"训练失败: {task_id}, returncode={process.returncode}")

        except Exception as e:
            self._active_tasks[task_id]["status"] = "failed"
            self._log_buffers[task_id].append(f"ERROR: {str(e)}")
            logger.error(f"训练异常: {task_id}, {e}")

    def _parse_log_line(self, task_id: str, line: str) -> None:
        """解析训练日志行，提取进度信息

        Args:
            task_id: 任务ID
            line: 日志行
        """
        task_info = self._active_tasks[task_id]

        # 解析 epoch 进度
        # 格式: "Epoch 1/3"
        epoch_match = re.search(r"Epoch\s+(\d+)/(\d+)", line)
        if epoch_match:
            task_info["current_epoch"] = int(epoch_match.group(1))
            total_epochs = int(epoch_match.group(2))
            task_info["progress"] = task_info["current_epoch"] / total_epochs * 100

        # 解析 step 进度
        # 格式: "Step 100/500"
        step_match = re.search(r"Step\s+(\d+)/(\d+)", line)
        if step_match:
            task_info["current_step"] = int(step_match.group(1))
            task_info["total_steps"] = int(step_match.group(2))

        # 解析 loss
        # 格式: "loss=0.123"
        loss_match = re.search(r"loss[=:]\s*([\d.]+)", line)
        if loss_match:
            task_info["loss"] = float(loss_match.group(1))

        # transformers 格式: "{'loss': 0.123, 'learning_rate': ...}"
        if "loss" in line and "{" in line:
            try:
                # 提取 loss 值
                loss_val = re.search(r"'loss':\s*([\d.]+)", line)
                if loss_val:
                    task_info["loss"] = float(loss_val.group(1))
            except Exception:
                pass

    def _parse_progress_from_logs(self, task_id: str) -> None:
        """从日志缓存解析进度

        Args:
            task_id: 任务ID
        """
        logs = self._log_buffers.get(task_id, [])
        if not logs:
            return

        # 从最近日志中提取进度
        for line in reversed(logs[-20:]):
            self._parse_log_line(task_id, line)

    def _save_train_log(self, task_id: str) -> None:
        """保存训练日志

        Args:
            task_id: 任务ID
        """
        task_info = self._active_tasks[task_id]
        output_path = Path(task_info["output_path"])

        train_log = {
            "task_id": task_id,
            "method": task_info["method"],
            "started_at": task_info["started_at"],
            "finished_at": time.time(),
            "elapsed_time": time.time() - task_info["started_at"],
            "final_progress": task_info["progress"],
            "final_loss": task_info["loss"],
            "logs": self._log_buffers.get(task_id, []),
        }

        log_path = output_path / "train_log.json"
        with open(log_path, "w", encoding="utf-8") as f:
            json.dump(train_log, f, ensure_ascii=False, indent=2)

        logger.info(f"训练日志已保存: {log_path}")


# 全局训练服务实例
train_service = TrainService()