"""LoRA训练器 - 使用peft库实现LoRA微调"""

import os
import json
import time
from typing import Dict, Any, Optional

from loguru import logger
from app.utils import TaskInfo, task_manager, TaskStatus
from app.settings import settings


class LoRATrainer:
    """LoRA微调训练器"""

    def __init__(self):
        self._current_task: Optional[TaskInfo] = None

    def train(
        self,
        task_info: TaskInfo,
        dataset_path: str,
        model_path: str,
        output_dir: str,
        train_params: Dict[str, Any],
    ) -> Dict[str, Any]:
        """执行LoRA微调训练

        Args:
            task_info: 任务信息(用于更新进度和状态)
            dataset_path: 数据集路径
            model_path: 基座模型路径
            output_dir: 输出路径
            train_params: 训练参数

        Returns:
            训练结果信息
        """
        logger.info(f"开始LoRA训练: dataset={dataset_path}, model={model_path}")

        # 检查数据集
        if not os.path.exists(dataset_path):
            raise FileNotFoundError(f"数据集不存在: {dataset_path}")

        # 确保输出目录存在
        os.makedirs(output_dir, exist_ok=True)

        # 解析训练参数
        learning_rate = train_params.get("learning_rate", 2e-4)
        epochs = train_params.get("epochs", 3)
        batch_size = train_params.get("batch_size", 4)
        lora_rank = train_params.get("lora_rank", settings.FINETUNE_LORA_R)
        lora_alpha = train_params.get("lora_alpha", settings.FINETUNE_LORA_ALPHA)
        max_seq_length = train_params.get("max_seq_length", 512)
        gradient_accumulation_steps = train_params.get("gradient_accumulation_steps", 4)

        try:
            from transformers import (
                AutoModelForCausalLM,
                AutoTokenizer,
                TrainingArguments,
                Trainer,
                DataCollatorForSeq2Seq,
            )
            from peft import LoraConfig, get_peft_model, TaskType
            from torch.utils.data import Dataset as TorchDataset
        except ImportError as e:
            raise ImportError(f"缺少必要的依赖库: {e}")

        # 加载tokenizer
        logger.info(f"加载Tokenizer: {model_path}")
        tokenizer = AutoTokenizer.from_pretrained(
            model_path,
            trust_remote_code=True,
        )
        if tokenizer.pad_token is None:
            tokenizer.pad_token = tokenizer.eos_token

        # 加载基座模型
        logger.info(f"加载基座模型: {model_path}")
        task_info.update_progress(5)

        model = AutoModelForCausalLM.from_pretrained(
            model_path,
            trust_remote_code=True,
            device_map="auto",
        )

        # 配置LoRA
        logger.info(f"配置LoRA: rank={lora_rank}, alpha={lora_alpha}")
        task_info.update_progress(10)

        lora_config = LoraConfig(
            task_type=TaskType.CAUSAL_LM,
            r=lora_rank,
            lora_alpha=lora_alpha,
            lora_dropout=0.1,
            target_modules=["q_proj", "k_proj", "v_proj", "o_proj"],
        )

        model = get_peft_model(model, lora_config)
        model.print_trainable_parameters()

        # 加载和处理数据集
        logger.info(f"加载数据集: {dataset_path}")
        task_info.update_progress(15)

        train_dataset = self._load_dataset(dataset_path, tokenizer, max_seq_length)

        # 配置训练参数
        logger.info("配置训练参数")
        training_args = TrainingArguments(
            output_dir=output_dir,
            learning_rate=learning_rate,
            num_train_epochs=epochs,
            per_device_train_batch_size=batch_size,
            gradient_accumulation_steps=gradient_accumulation_steps,
            save_strategy="epoch",
            logging_strategy="steps",
            logging_steps=10,
            warmup_ratio=0.1,
            fp16=True,
            gradient_checkpointing=True,
            report_to="none",
            remove_unused_columns=False,
        )

        # Data collator
        data_collator = DataCollatorForSeq2Seq(
            tokenizer=tokenizer,
            model=model,
            padding=True,
        )

        # 创建Trainer
        trainer = Trainer(
            model=model,
            args=training_args,
            train_dataset=train_dataset,
            data_collator=data_collator,
        )

        # 开始训练
        logger.info("开始训练...")
        task_info.update_progress(20)

        total_steps = len(train_dataset) // (batch_size * gradient_accumulation_steps) * epochs
        step_counter = 0

        # 自定义训练循环以支持进度更新和停止检查
        train_result = trainer.train()

        task_info.update_progress(90)

        # 保存模型
        logger.info(f"保存微调模型到: {output_dir}")
        model.save_pretrained(output_dir)
        tokenizer.save_pretrained(output_dir)

        # 保存训练日志
        train_log = {
            "dataset_path": dataset_path,
            "model_path": model_path,
            "output_dir": output_dir,
            "train_params": {
                "learning_rate": learning_rate,
                "epochs": epochs,
                "batch_size": batch_size,
                "lora_rank": lora_rank,
                "lora_alpha": lora_alpha,
                "max_seq_length": max_seq_length,
            },
            "train_result": {
                "global_step": train_result.global_step,
                "training_loss": train_result.training_loss,
            },
        }

        log_path = os.path.join(output_dir, "train_log.json")
        with open(log_path, "w", encoding="utf-8") as f:
            json.dump(train_log, f, ensure_ascii=False, indent=2)

        task_info.update_progress(100)

        logger.info(f"训练完成: loss={train_result.training_loss:.4f}, steps={train_result.global_step}")
        return train_log

    def _load_dataset(self, dataset_path: str, tokenizer, max_seq_length: int):
        """加载和预处理数据集

        支持JSON格式数据集，格式为:
        [{"instruction": "...", "input": "...", "output": "..."}]

        Args:
            dataset_path: 数据集文件路径
            tokenizer: tokenizer实例
            max_seq_length: 最大序列长度

        Returns:
            处理后的数据集
        """
        from torch.utils.data import Dataset as TorchDataset

        # 加载JSON数据集
        with open(dataset_path, "r", encoding="utf-8") as f:
            raw_data = json.load(f)

        if not isinstance(raw_data, list):
            raise ValueError("数据集必须是JSON数组格式")

        logger.info(f"数据集包含 {len(raw_data)} 条样本")

        # 构建prompt
        processed_data = []
        for item in raw_data:
            instruction = item.get("instruction", "")
            input_text = item.get("input", "")
            output_text = item.get("output", "")

            if input_text:
                prompt = f"指令: {instruction}\n输入: {input_text}\n输出: "
            else:
                prompt = f"指令: {instruction}\n输出: "

            full_text = prompt + output_text

            # Tokenize
            tokenized = tokenizer(
                full_text,
                max_length=max_seq_length,
                truncation=True,
                padding=False,
            )

            # 构建labels：只对output部分计算loss
            prompt_len = len(tokenizer.encode(prompt, add_special_tokens=False))
            labels = [-100] * prompt_len + tokenized["input_ids"][prompt_len:]
            # 截断labels到与input_ids相同的长度
            labels = labels[:len(tokenized["input_ids"])]

            processed_data.append({
                "input_ids": tokenized["input_ids"],
                "attention_mask": tokenized["attention_mask"],
                "labels": labels,
            })

        class FinetuneDataset(TorchDataset):
            def __init__(self, data):
                self.data = data

            def __len__(self):
                return len(self.data)

            def __getitem__(self, idx):
                return self.data[idx]

        return FinetuneDataset(processed_data)


# 全局LoRA训练器实例
lora_trainer = LoRATrainer()