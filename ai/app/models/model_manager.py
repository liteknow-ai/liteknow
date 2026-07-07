"""模型管理器 - 加载/卸载模型、管理LoRA adapters、推理接口"""

import os
import glob
import threading
import json
from typing import Dict, Any, Optional, List, Generator

from loguru import logger
from app.settings import settings


class ModelManager:
    """模型管理器 - 管理LLM模型的加载、推理和LoRA adapter"""

    def __init__(self):
        self._model = None
        self._tokenizer = None
        self._current_model_path: Optional[str] = None
        self._current_adapter: Optional[str] = None
        self._available_adapters: Dict[str, str] = {}
        self._model_lock = threading.Lock()
        self._device = "cuda" if self._check_cuda_available() else "cpu"
        self._status: str = "idle"  # idle, loading, ready, error
        # 注册表数据从 Java 后端 DB 拉取，由 EngineManager 通过 set_registry() 设置
        self._registry: Dict[str, Dict[str, Any]] = {}
        self._registry_loaded = False

    def set_registry(self, entries: List[Dict[str, Any]]):
        """设置模型注册表数据（由 EngineManager 在初始化时调用）

        Args:
            entries: RegistryEntry 转 dict 后的列表（由 ModelConfigFetcher.fetch_registry() 返回）
        """
        registry = {}
        for entry in entries:
            model_id = entry.get("model_id", "")
            if not model_id:
                continue
            registry[model_id] = {
                "name": entry.get("name", ""),
                "hf_id": entry.get("pull_name", ""),
                "model_type": entry.get("model_type", ""),
                "size": entry.get("size_label", ""),
                "context_length": entry.get("context_length", 0),
                "vram_requirement": self._compute_vram_requirement(entry.get("vram_required_gb", 0)),
                "description": entry.get("description", ""),
                "recommended_for": [
                    s.strip()
                    for s in (entry.get("recommended_for", "") or "").split(",")
                    if s.strip()
                ],
            }
        self._registry = registry
        self._registry_loaded = True
        logger.info(f"模型注册表已设置: {len(registry)} 个模型")

    @staticmethod
    def _compute_vram_requirement(vram_gb: float) -> Dict[str, str]:
        """根据 VRAM 需求估算各精度的显存要求"""
        return {
            "fp16": f"~{vram_gb:.0f}GB" if vram_gb >= 1 else "~?GB",
            "4bit": f"~{max(vram_gb * 0.4, 1):.0f}GB",
            "8bit": f"~{max(vram_gb * 0.65, 1):.0f}GB",
        }

    def _check_cuda_available(self) -> bool:
        """检查CUDA是否可用"""
        try:
            import torch
            return torch.cuda.is_available()
        except (ImportError, OSError, Exception):
            # ImportError: torch未安装
            # OSError: torch DLL加载失败（如缺少Visual C++运行库）
            return False

    def get_status(self) -> Dict[str, Any]:
        """获取当前模型状态

        Returns:
            状态信息字典
        """
        return {
            "status": self._status,
            "model_path": self._current_model_path,
            "current_adapter": self._current_adapter,
            "available_adapters": list(self._available_adapters.keys()),
            "device": self._device,
        }

    def list_available_models(self) -> List[Dict[str, Any]]:
        """列出可用模型

        在MODEL_BASE_PATH目录下搜索可用的模型目录

        Returns:
            模型列表
        """
        models = []
        model_base_path = settings.MODEL_BASE_PATH

        if not os.path.exists(model_base_path):
            logger.warning(f"模型目录不存在: {model_base_path}")
            return models

        # 搜索模型目录
        for item in os.listdir(model_base_path):
            model_dir = os.path.join(model_base_path, item)
            if not os.path.isdir(model_dir):
                continue

            # 检查是否包含模型文件(config.json)
            config_path = os.path.join(model_dir, "config.json")
            if os.path.exists(config_path):
                try:
                    import json
                    with open(config_path, "r", encoding="utf-8") as f:
                        config = json.load(f)

                    model_info = {
                        "name": item,
                        "path": model_dir,
                        "model_type": config.get("model_type", "unknown"),
                        "architectures": config.get("architectures", []),
                        "vocab_size": config.get("vocab_size", 0),
                        "num_hidden_layers": config.get("num_hidden_layers", 0),
                    }
                    models.append(model_info)
                except Exception as e:
                    logger.warning(f"读取模型配置失败: {model_dir}, {e}")

        # 如果配置了LLM_MODEL_PATH，添加当前配置的模型
        if settings.LLM_MODEL_PATH:
            llm_path = settings.LLM_MODEL_PATH
            if os.path.exists(llm_path) and not any(m["path"] == llm_path for m in models):
                config_path = os.path.join(llm_path, "config.json")
                if os.path.exists(config_path):
                    try:
                        import json
                        with open(config_path, "r", encoding="utf-8") as f:
                            config = json.load(f)
                        model_name = os.path.basename(llm_path)
                        models.append({
                            "name": model_name,
                            "path": llm_path,
                            "model_type": config.get("model_type", "unknown"),
                            "architectures": config.get("architectures", []),
                        })
                    except Exception as e:
                        logger.warning(f"读取配置模型失败: {llm_path}, {e}")

        logger.info(f"发现 {len(models)} 个可用模型")
        return models

    def load_model(self, model_path: str, adapter_path: Optional[str] = None) -> Dict[str, Any]:
        """加载模型

        Args:
            model_path: 模型路径
            adapter_path: 可选的LoRA adapter路径

        Returns:
            加载结果信息
        """
        with self._model_lock:
            if self._status == "loading":
                return {"status": "loading", "message": "模型正在加载中，请稍后"}

            self._status = "loading"
            logger.info(f"开始加载模型: {model_path}")

            try:
                from transformers import AutoModelForCausalLM, AutoTokenizer

                # 加载tokenizer
                self._tokenizer = AutoTokenizer.from_pretrained(
                    model_path,
                    trust_remote_code=True,
                )
                if self._tokenizer.pad_token is None:
                    self._tokenizer.pad_token = self._tokenizer.eos_token

                # 加载模型
                self._model = AutoModelForCausalLM.from_pretrained(
                    model_path,
                    trust_remote_code=True,
                    device_map="auto",
                )

                self._current_model_path = model_path

                # 加载LoRA adapter(如果指定)
                if adapter_path:
                    self._load_adapter(adapter_path)

                # 扫描可用的adapter
                self._scan_adapters()

                self._status = "ready"
                logger.info(f"模型加载完成: {model_path}, device={self._device}")

                return {
                    "status": "ready",
                    "model_path": model_path,
                    "current_adapter": self._current_adapter,
                    "available_adapters": list(self._available_adapters.keys()),
                    "device": self._device,
                }
            except Exception as e:
                self._status = "error"
                logger.error(f"模型加载失败: {e}")
                self._model = None
                self._tokenizer = None
                raise

    def _load_adapter(self, adapter_path: str):
        """加载LoRA adapter

        Args:
            adapter_path: adapter路径
        """
        try:
            from peft import PeftModel

            if self._model is None:
                raise ValueError("必须先加载基座模型才能加载adapter")

            logger.info(f"加载LoRA adapter: {adapter_path}")
            self._model = PeftModel.from_pretrained(self._model, adapter_path)
            self._current_adapter = adapter_path
            logger.info(f"adapter加载完成: {adapter_path}")
        except Exception as e:
            logger.error(f"加载adapter失败: {e}")
            raise

    def unload_adapter(self) -> Dict[str, Any]:
        """卸载当前LoRA adapter，恢复基座模型

        Returns:
            操作结果信息
        """
        if self._current_adapter is None:
            return {"status": "no_adapter", "message": "当前没有加载adapter"}

        try:
            from peft import PeftModel

            # 重新加载基座模型(卸载adapter最可靠的方式)
            model_path = self._current_model_path
            from transformers import AutoModelForCausalLM

            self._model = AutoModelForCausalLM.from_pretrained(
                model_path,
                trust_remote_code=True,
                device_map="auto",
            )
            self._current_adapter = None
            logger.info("adapter已卸载，恢复基座模型")

            return {
                "status": "success",
                "message": "adapter已卸载",
                "current_adapter": None,
            }
        except Exception as e:
            logger.error(f"卸载adapter失败: {e}")
            raise

    def _scan_adapters(self):
        """扫描可用的LoRA adapter"""
        output_dir = settings.FINETUNE_OUTPUT_DIR
        self._available_adapters = {}

        if not os.path.exists(output_dir):
            return

        # 搜索adapter_config.json文件来识别adapter
        for root, dirs, files in os.walk(output_dir):
            if "adapter_config.json" in files:
                adapter_path = root
                adapter_name = os.path.basename(root)
                self._available_adapters[adapter_name] = adapter_path
                logger.info(f"发现adapter: {adapter_name} -> {adapter_path}")

    def switch_adapter(self, adapter_name: str) -> Dict[str, Any]:
        """切换到指定的LoRA adapter

        Args:
            adapter_name: adapter名称

        Returns:
            操作结果信息
        """
        adapter_path = self._available_adapters.get(adapter_name)
        if adapter_path is None:
            raise ValueError(f"adapter '{adapter_name}' 不存在")

        # 先卸载当前adapter
        self.unload_adapter()

        # 加载新adapter
        self._load_adapter(adapter_path)

        return {
            "status": "success",
            "current_adapter": adapter_path,
        }

    def unload_model(self) -> Dict[str, Any]:
        """卸载当前模型

        Returns:
            操作结果信息
        """
        with self._model_lock:
            if self._model is None:
                return {"status": "idle", "message": "当前没有加载模型"}

            try:
                # 清理模型和tokenizer
                self._model = None
                self._tokenizer = None
                self._current_model_path = None
                self._current_adapter = None
                self._status = "idle"

                # 尝试释放GPU内存
                try:
                    import torch
                    if torch.cuda.is_available():
                        torch.cuda.empty_cache()
                        logger.info("GPU内存已释放")
                except ImportError:
                    pass

                logger.info("模型已卸载")
                return {"status": "idle", "message": "模型已卸载"}
            except Exception as e:
                logger.error(f"卸载模型失败: {e}")
                raise

    def generate(
        self,
        prompt: str,
        max_new_tokens: int = 512,
        temperature: float = 0.7,
        top_p: float = 0.9,
        repetition_penalty: float = 1.1,
    ) -> str:
        """模型推理(非流式)

        Args:
            prompt: 输入prompt
            max_new_tokens: 最大生成token数
            temperature: 温度参数
            top_p: top_p参数
            repetition_penalty: 重复惩罚

        Returns:
            生成的文本
        """
        if self._model is None or self._tokenizer is None:
            raise ValueError("模型未加载，请先加载模型")

        try:
            import torch

            # Tokenize输入
            inputs = self._tokenizer(prompt, return_tensors="pt")
            # 将输入移到模型所在设备
            inputs = {k: v.to(self._model.device) for k, v in inputs.items()}

            # 生成
            with torch.no_grad():
                outputs = self._model.generate(
                    **inputs,
                    max_new_tokens=max_new_tokens,
                    temperature=temperature,
                    top_p=top_p,
                    repetition_penalty=repetition_penalty,
                    do_sample=True if temperature > 0 else False,
                    pad_token_id=self._tokenizer.pad_token_id,
                    eos_token_id=self._tokenizer.eos_token_id,
                )

            # 解码输出(只取生成的部分)
            input_length = inputs["input_ids"].shape[1]
            generated_ids = outputs[0][input_length:]
            response = self._tokenizer.decode(
                generated_ids,
                skip_special_tokens=True,
            )

            return response.strip()
        except Exception as e:
            logger.error(f"推理失败: {e}")
            raise

    def generate_stream(
        self,
        prompt: str,
        max_new_tokens: int = 512,
        temperature: float = 0.7,
        top_p: float = 0.9,
        repetition_penalty: float = 1.1,
    ) -> Generator[str, None, None]:
        """模型推理(流式)

        使用TextIteratorStreamer实现流式输出

        Args:
            prompt: 输入prompt
            max_new_tokens: 最大生成token数
            temperature: 温度参数
            top_p: top_p参数
            repetition_penalty: 重复惩罚

        Yields:
            生成的token文本块
        """
        if self._model is None or self._tokenizer is None:
            raise ValueError("模型未加载，请先加载模型")

        try:
            import torch
            from transformers import TextIteratorStreamer

            # 创建streamer
            streamer = TextIteratorStreamer(
                self._tokenizer,
                skip_prompt=True,
                skip_special_tokens=True,
            )

            # Tokenize输入
            inputs = self._tokenizer(prompt, return_tensors="pt")
            inputs = {k: v.to(self._model.device) for k, v in inputs.items()}

            # 在后台线程中执行生成
            generation_kwargs = {
                **inputs,
                "max_new_tokens": max_new_tokens,
                "temperature": temperature,
                "top_p": top_p,
                "repetition_penalty": repetition_penalty,
                "do_sample": True if temperature > 0 else False,
                "pad_token_id": self._tokenizer.pad_token_id,
                "eos_token_id": self._tokenizer.eos_token_id,
                "streamer": streamer,
            }

            thread = threading.Thread(target=self._model.generate, kwargs=generation_kwargs, daemon=True)
            thread.start()

            # 流式输出
            for new_text in streamer:
                if new_text:
                    yield new_text

            thread.join()
        except Exception as e:
            logger.error(f"流式推理失败: {e}")
            raise

    def get_registered_models(self) -> List[Dict[str, Any]]:
        """获取注册表中的模型列表

        数据来源: 从 Java 后端 DB (model_download_registry) 拉取,
        由 EngineManager 初始化时通过 set_registry() 设置。

        Returns:
            注册模型列表，包含详细配置信息
        """
        if not self._registry_loaded:
            logger.warning("模型注册表尚未加载（后端不可用或未初始化）")
            return []

        registered = []
        for model_id, config in self._registry.items():
            registered.append({
                "id": model_id,
                "name": config["name"],
                "hf_id": config["hf_id"],
                "model_type": config["model_type"],
                "size": config["size"],
                "context_length": config["context_length"],
                "vram_requirement": config["vram_requirement"],
                "description": config["description"],
                "recommended_for": config["recommended_for"],
                "is_local": self._check_model_local(model_id),
            })
        return registered

    def _check_model_local(self, model_id: str) -> bool:
        """检查模型是否已下载到本地"""
        config = self._registry.get(model_id)
        if not config:
            return False

        # 检查 MODEL_BASE_PATH 下是否存在
        model_base_path = settings.MODEL_BASE_PATH
        if model_base_path:
            # 检查多种可能的本地命名
            possible_names = [
                model_id,
                config["name"],
                config["hf_id"].replace("/", "_"),
                config["hf_id"].split("/")[-1],
            ]
            for name in possible_names:
                model_path = os.path.join(model_base_path, name)
                if os.path.exists(os.path.join(model_path, "config.json")):
                    return True

        # 检查 LLM_MODEL_PATH
        if settings.LLM_MODEL_PATH:
            if os.path.exists(os.path.join(settings.LLM_MODEL_PATH, "config.json")):
                return True

        return False

    def get_local_model_path(self, model_id: str) -> Optional[str]:
        """获取模型的本地路径

        Args:
            model_id: 模型ID (如 qwen2.5-7b-ollama)

        Returns:
            本地模型路径，如果不存在返回 None
        """
        config = self._registry.get(model_id)
        if not config:
            return None

        model_base_path = settings.MODEL_BASE_PATH
        if model_base_path:
            possible_names = [
                model_id,
                config["name"],
                config["hf_id"].replace("/", "_"),
                config["hf_id"].split("/")[-1],
            ]
            for name in possible_names:
                model_path = os.path.join(model_base_path, name)
                if os.path.exists(os.path.join(model_path, "config.json")):
                    return model_path

        return None

    def get_model_config(self, model_id: str) -> Optional[Dict[str, Any]]:
        """获取指定模型的配置信息

        Args:
            model_id: 模型ID

        Returns:
            模型配置字典（来自 Java 后端 DB model_download_registry）
        """
        return self._registry.get(model_id)

    def chat(
        self,
        message: str,
        history: Optional[List[Dict[str, str]]] = None,
        max_new_tokens: int = 512,
        temperature: float = 0.7,
        top_p: float = 0.9,
    ) -> str:
        """对话接口

        Args:
            message: 用户消息
            history: 对话历史
            max_new_tokens: 最大生成token数
            temperature: 温度参数
            top_p: top_p参数

        Returns:
            模型回复
        """
        if self._model is None or self._tokenizer is None:
            raise ValueError("模型未加载，请先加载模型")

        try:
            # 构建对话prompt
            if hasattr(self._tokenizer, 'apply_chat_template'):
                messages = history or []
                messages.append({"role": "user", "content": message})
                prompt = self._tokenizer.apply_chat_template(
                    messages,
                    tokenize=False,
                    add_generation_prompt=True,
                )
            else:
                # 简单的对话格式
                prompt = ""
                if history:
                    for turn in history:
                        prompt += f"<|user|>\n{turn.get('content', '')}\n<|assistant|>\n{turn.get('assistant', '')}\n"
                prompt += f"<|user|>\n{message}\n<|assistant|>\n"

            return self.generate(
                prompt,
                max_new_tokens=max_new_tokens,
                temperature=temperature,
                top_p=top_p,
            )
        except Exception as e:
            logger.error(f"对话失败: {e}")
            raise

    @property
    def current_model(self):
        """获取当前模型对象"""
        return self._model

    @property
    def current_tokenizer(self):
        """获取当前tokenizer对象"""
        return self._tokenizer


# 全局模型管理器实例
model_manager = ModelManager()