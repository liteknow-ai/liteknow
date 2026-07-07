"""
统一配置管理 - 从 YAML 文件加载所有配置

核心功能:
- 从 settings.yaml 加载主配置
- 根据 rag_mode 自动选择轻量化/企业级配置
- 支持环境变量覆盖
- 提向后兼容的 Settings 类接口

配置文件结构:
├── config/
│   ├── settings.yaml              # 主配置（RAG模式、模型、向量库）
│   ├── agent/                     # Agent 相关配置
│   └── query/                     # Query 相关配置
"""

import os
from typing import Dict, Any, Optional
from dataclasses import dataclass, field

from app.config_loader import load_settings, get_nested_config
from loguru import logger


@dataclass
class ModeConfig:
    """模式配置数据类 - 支持轻量化/企业级双模式"""

    # ── 向量底座 ──
    vector_store: str = "chroma"
    vector_config: Dict[str, Any] = field(default_factory=dict)

    # ── Embedding模型 ──
    embedding_model: str = ""
    embedding_dim: int = 1024
    embedding_quantization: str = "int8"

    # ── LLM模型 ──
    llm_model: str = ""
    llm_quantization: str = "gptq_int4"
    inference_engine: str = "ollama"

    # ── 推理引擎配置 ──
    ollama_host: str = "http://localhost:11434"
    vllm_gpu_memory_utilization: float = 0.9
    model_base_path: str = "./models"

    # ── API模型配置（inference_engine=api 时生效，从 Java 后端 DB 拉取）──
    api_key: str = ""
    api_base: str = ""
    api_model: str = ""

    # ── 重排 ──
    enable_reranker: bool = False
    reranker_model: str = ""

    # ── 检索配置 ──
    retrieval_config: Dict[str, Any] = field(default_factory=dict)

    # ── 混合检索权重（直接属性，避免从 retrieval_config 提取）──
    bm25_weight: float = 0.4
    vector_weight: float = 0.6
    rrf_k: int = 60
    top_k: int = 10
    similarity_threshold: float = 0.75
    chunk_size: int = 512
    chunk_overlap: int = 64

    # ── 硬件约束 ──
    hardware: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        """转换为字典格式"""
        return {
            "vector_store": self.vector_store,
            "embedding_model": self.embedding_model,
            "embedding_dim": self.embedding_dim,
            "llm_model": self.llm_model,
            "enable_reranker": self.enable_reranker,
            "inference_engine": self.inference_engine,
            "ollama_host": self.ollama_host,
            "model_base_path": self.model_base_path,
            "vllm_gpu_memory_utilization": self.vllm_gpu_memory_utilization,
            "api_key": self.api_key,
            "api_base": self.api_base,
            "api_model": self.api_model,
            "bm25_weight": self.bm25_weight,
            "vector_weight": self.vector_weight,
            "rrf_k": self.rrf_k,
            "top_k": self.top_k,
            "similarity_threshold": self.similarity_threshold,
            "chunk_size": self.chunk_size,
            "chunk_overlap": self.chunk_overlap,
        }


def _get_config_from_yaml() -> Dict[str, Any]:
    """从 YAML 加载配置"""
    config = load_settings()
    if not config:
        logger.warning("[Settings] YAML 配置加载失败，使用环境变量")
    return config


def _resolve_path(path: str) -> str:
    """解析路径，相对路径基于 ai-service 目录"""
    if os.path.isabs(path):
        return os.path.normpath(path)
    # ai-service 目录
    base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    return os.path.normpath(os.path.join(base_dir, path))


def _get_mode_config(yaml_config: Dict[str, Any]) -> ModeConfig:
    """根据 rag_mode 从 YAML 配置构建 ModeConfig"""
    rag_mode = yaml_config.get("rag_mode", "lightweight")

    # 向量库配置
    vector_store_type = yaml_config.get("vector_store", {}).get("type", "chroma")
    vector_config = yaml_config.get("vector_store", {}).get(vector_store_type, {})

    # Embedding 配置
    embedding = yaml_config.get("embedding", {})

    # LLM 配置
    llm = yaml_config.get("llm", {})

    # 重排配置
    reranker = yaml_config.get("reranker", {})

    # 检索配置
    retrieval = yaml_config.get("retrieval", {})

    # 硬件配置
    hardware = yaml_config.get("hardware", {})

    # 存储配置
    storage = yaml_config.get("storage", {})

    return ModeConfig(
        vector_store=vector_store_type,
        vector_config=vector_config,
        embedding_model=embedding.get("model", ""),
        embedding_dim=embedding.get("dimension", 1024),
        embedding_quantization=embedding.get("quantization", "int8"),
        llm_model=llm.get("model", ""),
        llm_quantization=llm.get("quantization", "gptq_int4"),
        inference_engine=llm.get("inference_engine", "ollama"),
        ollama_host=llm.get("ollama_host", "http://localhost:11434"),
        vllm_gpu_memory_utilization=llm.get("vllm_gpu_memory_utilization", 0.9),
        api_key=llm.get("api_key", ""),
        api_base=llm.get("api_base", ""),
        api_model=llm.get("api_model", ""),
        model_base_path=storage.get("model_base_path", "./models"),
        enable_reranker=reranker.get("enabled", False),
        reranker_model=reranker.get("model", ""),
        retrieval_config=retrieval,
        # 检索参数直接加载
        bm25_weight=retrieval.get("bm25_weight", 0.4),
        vector_weight=retrieval.get("vector_weight", 0.6),
        rrf_k=retrieval.get("rrf_k", 60),
        top_k=retrieval.get("top_k", 10),
        similarity_threshold=retrieval.get("similarity_threshold", 0.75),
        chunk_size=retrieval.get("chunk_size", 512),
        chunk_overlap=retrieval.get("chunk_overlap", 64),
        hardware=hardware,
    )


class Settings:
    """统一配置类 - 整合 YAML 配置和环境变量"""

    def __init__(self):
        self._yaml_config = _get_config_from_yaml()
        self._mode_config = _get_mode_config(self._yaml_config)

    # ── 服务基础配置 ──

    @property
    def APP_NAME(self) -> str:
        return self._yaml_config.get("service", {}).get("name", "LiteKnow AI Service")

    @property
    def APP_VERSION(self) -> str:
        return self._yaml_config.get("service", {}).get("version", "1.0.0")

    @property
    def DEBUG(self) -> bool:
        return os.getenv("DEBUG", "false").lower() == "true"

    @property
    def HOST(self) -> str:
        return os.getenv("AI_SERVICE_HOST", self._yaml_config.get("service", {}).get("host", "0.0.0.0"))

    @property
    def PORT(self) -> int:
        return int(os.getenv("AI_SERVICE_PORT", self._yaml_config.get("service", {}).get("port", "8000")))

    # ── RAG 模式配置 ──

    @property
    def RAG_MODE(self) -> str:
        return os.getenv("RAG_MODE", self._yaml_config.get("rag_mode", "lightweight"))

    @property
    def VECTOR_STORE_TYPE(self) -> str:
        env_val = os.getenv("VECTOR_STORE_TYPE")
        if env_val:
            return env_val
        return self._mode_config.vector_store

    @property
    def EMBEDDING_MODEL_PATH(self) -> str:
        return self._mode_config.embedding_model

    @property
    def EMBEDDING_DIM(self) -> int:
        return self._mode_config.embedding_dim

    @property
    def EMBEDDING_QUANTIZATION(self) -> str:
        return self._mode_config.embedding_quantization

    @property
    def LLM_MODEL_PATH(self) -> str:
        return self._mode_config.llm_model

    @property
    def INFERENCE_ENGINE(self) -> str:
        return self._mode_config.inference_engine

    @property
    def ENABLE_RERANKER(self) -> bool:
        return self._mode_config.enable_reranker

    @property
    def RERANKER_MODEL(self) -> str:
        return self._mode_config.reranker_model

    # ── 检索配置 ──

    @property
    def CHUNK_SIZE(self) -> int:
        return self._mode_config.retrieval_config.get("chunk_size", 512)

    @property
    def CHUNK_OVERLAP(self) -> int:
        return self._mode_config.retrieval_config.get("chunk_overlap", 64)

    @property
    def BM25_WEIGHT(self) -> float:
        return self._mode_config.retrieval_config.get("bm25_weight", 0.4)

    @property
    def VECTOR_WEIGHT(self) -> float:
        return self._mode_config.retrieval_config.get("vector_weight", 0.6)

    @property
    def RRF_K(self) -> int:
        return self._mode_config.retrieval_config.get("rrf_k", 60)

    @property
    def TOP_K(self) -> int:
        env_val = os.getenv("TOP_K")
        if env_val:
            return int(env_val)
        return self._mode_config.retrieval_config.get("top_k", 10)

    @property
    def SIMILARITY_THRESHOLD(self) -> float:
        env_val = os.getenv("SIMILARITY_THRESHOLD")
        if env_val:
            return float(env_val)
        return self._mode_config.retrieval_config.get("similarity_threshold", 0.75)

    # ── 向量库连接配置 ──

    @property
    def CHROMA_PERSIST_DIR(self) -> str:
        env_val = os.getenv("CHROMA_PERSIST_DIR")
        if env_val:
            return _resolve_path(env_val)
        return _resolve_path(self._mode_config.vector_config.get("persist_dir", "./data/chroma"))

    @property
    def MILVUS_HOST(self) -> str:
        env_val = os.getenv("MILVUS_HOST")
        if env_val:
            return env_val
        return self._mode_config.vector_config.get("host", "localhost")

    @property
    def MILVUS_PORT(self) -> int:
        env_val = os.getenv("MILVUS_PORT")
        if env_val:
            return int(env_val)
        return self._mode_config.vector_config.get("port", 19530)

    @property
    def MILVUS_COLLECTION_PREFIX(self) -> str:
        return self._mode_config.vector_config.get("collection_prefix", "ailite_")

    # ── 推理引擎配置 ──

    @property
    def OLLAMA_HOST(self) -> str:
        env_val = os.getenv("OLLAMA_HOST")
        if env_val:
            return env_val
        return self._yaml_config.get("llm", {}).get("ollama_host", "http://localhost:11434")

    @property
    def OLLAMA_MIRROR(self) -> str:
        """Ollama 下载镜像地址"""
        env_val = os.getenv("OLLAMA_MIRROR")
        if env_val:
            return env_val
        return self._yaml_config.get("llm", {}).get("ollama_mirror", "") or ""

    @property
    def VLLM_GPU_MEMORY_UTILIZATION(self) -> float:
        env_val = os.getenv("VLLM_GPU_MEMORY_UTILIZATION")
        if env_val:
            return float(env_val)
        return self._yaml_config.get("llm", {}).get("vllm_gpu_memory_utilization", 0.9)

    # ── API 模型配置 ──

    @property
    def API_KEY(self) -> str:
        env_val = os.getenv("API_KEY")
        if env_val:
            return env_val
        return self._yaml_config.get("llm", {}).get("api_key", "")

    @property
    def API_BASE(self) -> str:
        env_val = os.getenv("API_BASE")
        if env_val:
            return env_val
        return self._yaml_config.get("llm", {}).get("api_base", "")

    @property
    def API_MODEL(self) -> str:
        env_val = os.getenv("API_MODEL")
        if env_val:
            return env_val
        return self._yaml_config.get("llm", {}).get("api_model", "")

    # ── 硬件配置 ──

    @property
    def GPU_MEMORY_GB(self) -> float:
        return self._mode_config.hardware.get("gpu_memory", 4.0)

    @property
    def MAX_CHUNKS(self) -> int:
        return self._mode_config.hardware.get("max_chunks", 100000)

    # ── 存储路径配置 ──

    @property
    def DATA_DIR(self) -> str:
        env_val = os.getenv("DATA_DIR")
        if env_val:
            return _resolve_path(env_val)
        return _resolve_path(self._yaml_config.get("storage", {}).get("data_dir", "./data"))

    @property
    def UPLOAD_DIR(self) -> str:
        env_val = os.getenv("UPLOAD_DIR")
        if env_val:
            return _resolve_path(env_val)
        return _resolve_path(self._yaml_config.get("storage", {}).get("upload_dir", "./uploads"))

    @property
    def MODEL_BASE_PATH(self) -> str:
        env_val = os.getenv("MODEL_BASE_PATH")
        if env_val:
            return _resolve_path(env_val)
        return _resolve_path(self._yaml_config.get("storage", {}).get("model_base_path", "./models"))

    @property
    def FINETUNE_OUTPUT_DIR(self) -> str:
        env_val = os.getenv("FINETUNE_OUTPUT_DIR")
        if env_val:
            return _resolve_path(env_val)
        return _resolve_path(self._yaml_config.get("storage", {}).get("finetune_output_dir", "./finetune_output"))

    @property
    def DATASET_DIR(self) -> str:
        env_val = os.getenv("DATASET_DIR")
        if env_val:
            return _resolve_path(env_val)
        return _resolve_path(self._yaml_config.get("storage", {}).get("dataset_dir", "./datasets"))

    @property
    def TRAIN_LOG_DIR(self) -> str:
        env_val = os.getenv("TRAIN_LOG_DIR")
        if env_val:
            return _resolve_path(env_val)
        return _resolve_path(self._yaml_config.get("storage", {}).get("train_log_dir", "./train_logs"))

    @property
    def STORAGE_SERVICE_URL(self) -> str:
        """Java存储服务地址（用于图片上传）"""
        env_val = os.getenv("STORAGE_SERVICE_URL")
        if env_val:
            return env_val
        return self._yaml_config.get("storage", {}).get("storage_service_url", "http://localhost:8080")

    @property
    def BACKEND_API_URL(self) -> str:
        """Java后端API基础地址（用于智能体模板等）"""
        env_val = os.getenv("BACKEND_API_URL")
        if env_val:
            return env_val
        return self._yaml_config.get("backend", {}).get("api_url", "http://localhost:8080")

    # ── 分块策略 ──

    @property
    def CHUNK_STRATEGY(self) -> str:
        env_val = os.getenv("CHUNK_STRATEGY")
        if env_val:
            return env_val
        return self._yaml_config.get("chunker", {}).get("default_strategy", "smart")

    @property
    def TABLE_ROW_OVERLAP(self) -> int:
        env_val = os.getenv("TABLE_ROW_OVERLAP")
        if env_val:
            return int(env_val)
        return self._yaml_config.get("chunker", {}).get("table_row_overlap", 2)

    # ── 微调配置 ──

    @property
    def FINETUNE_LORA_R(self) -> int:
        env_val = os.getenv("FINETUNE_LORA_R")
        if env_val:
            return int(env_val)
        return self._yaml_config.get("finetune", {}).get("lora_r", 8)

    @property
    def FINETUNE_LORA_ALPHA(self) -> int:
        env_val = os.getenv("FINETUNE_LORA_ALPHA")
        if env_val:
            return int(env_val)
        return self._yaml_config.get("finetune", {}).get("lora_alpha", 16)

    # ── 模型加载配置 ──

    @property
    def AUTO_LOAD_MODEL(self) -> bool:
        return self._yaml_config.get("service", {}).get("auto_load_model", False)

    @property
    def AUTO_LOAD_ADAPTER_PATH(self) -> str:
        return self._yaml_config.get("service", {}).get("auto_load_adapter_path", "")

    # ── 文件上传配置 ──

    @property
    def MAX_UPLOAD_SIZE(self) -> int:
        env_val = os.getenv("MAX_UPLOAD_SIZE")
        if env_val:
            return int(env_val)
        return self._yaml_config.get("service", {}).get("max_upload_size", 104857600)

    def get_mode_config(self) -> ModeConfig:
        """获取完整的模式配置"""
        return self._mode_config

    def print_config_summary(self):
        """打印配置摘要"""
        mode = "企业级" if self.RAG_MODE == "enterprise" else "轻量化"
        reranker = "有" if self.ENABLE_RERANKER else "无"
        logger.info(f"""
╔══════════════════════════════════════════════════╗
║  RAG 默认配置 (settings.yaml 兜底)                  ║
║  模式: {mode:12s}                               ║
║  向量库: {self.VECTOR_STORE_TYPE:10s}                            ║
║  推理引擎: {self.INFERENCE_ENGINE:8s}                                ║
║  重排: {reranker:12s}                               ║
║  Embedding: {self.EMBEDDING_MODEL_PATH:30s}        ║
║  LLM: {self.LLM_MODEL_PATH:30s}                    ║
╚══════════════════════════════════════════════════╝
""")


# 全局配置实例
settings = Settings()

# 启动时打印配置摘要
settings.print_config_summary()


# ========== 兼容旧接口 ==========

def get_config() -> ModeConfig:
    """兼容旧接口：获取模式配置"""
    return settings.get_mode_config()


def get_mode_name() -> str:
    """兼容旧接口：获取当前模式名称"""
    return "企业级" if settings.RAG_MODE == "enterprise" else "轻量化"


def print_config_summary():
    """兼容旧接口：打印配置摘要"""
    settings.print_config_summary()


__all__ = [
    "ModeConfig",
    "Settings",
    "settings",
    "get_config",
    "get_mode_name",
    "print_config_summary",
]