"""
RAG服务工厂 - 根据RAG_MODE创建对应组件

核心设计原则:
- 核心能力（分块、元数据、校验、检索）100%统一
- 四项差异化（向量底座、模型规格、重排、引擎）通过配置切换

LLM 推理已迁移至 Java Spring AI ChatModel，此工厂仅提供 Embedding 和 Reranker。
"""

from typing import Optional, Any, Dict

from loguru import logger
from app.settings import (
    ModeConfig,
    get_config,
    get_mode_name,
)
from app.quantized_loader import QuantizedModelLoader


class RAGServiceFactory:
    """RAG服务工厂"""

    def __init__(self):
        self._config: Optional[ModeConfig] = None
        self._embedding_model: Optional[Any] = None
        self._reranker: Optional[Any] = None
        self._initialized = False

    def _ensure_initialized(self):
        if not self._initialized:
            self._config = get_config()
            self._initialized = True

    def get_config(self) -> ModeConfig:
        self._ensure_initialized()
        return self._config

    def get_mode_name(self) -> str:
        return get_mode_name()

    def get_embedding_model(self) -> Optional[Any]:
        self._ensure_initialized()
        if self._embedding_model is None:
            self._embedding_model = QuantizedModelLoader.load_embedding_model(
                model_path=self._config.embedding_model,
                quantization=self._config.embedding_quantization
            )
        return self._embedding_model

    def get_reranker(self) -> Optional[Any]:
        self._ensure_initialized()
        if not self._config.enable_reranker:
            return None
        if self._reranker is None:
            self._reranker = QuantizedModelLoader.load_reranker(
                model_path=self._config.reranker_model,
                quantization="int8"
            )
        return self._reranker

    def get_status(self) -> Dict[str, Any]:
        self._ensure_initialized()
        return {
            "mode": self.get_mode_name(),
            "config": self._config.to_dict(),
            "embedding_loaded": self._embedding_model is not None,
            "reranker_loaded": self._reranker is not None,
        }

    def reset(self):
        self._embedding_model = None
        self._reranker = None
        self._initialized = False
        logger.info("RAG服务工厂已重置")


# 全局工厂实例
rag_factory = RAGServiceFactory()


__all__ = ["RAGServiceFactory", "rag_factory"]
