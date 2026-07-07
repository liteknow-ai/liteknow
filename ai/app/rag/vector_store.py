"""
向量存储模块 - 支持多种向量数据库后端

支持的向量数据库:
- Milvus-Lite: 本地开发环境，无需 Docker，数据存储在本地文件
- Milvus: 测试/生产环境，需要独立部署，高性能分布式
- ChromaDB: 本地开发环境，轻量级，支持持久化

向量嵌入:
- 默认模型: bge-small-zh-v1.5 (中文优化，384维)

核心功能:
- create_collection: 创建知识库对应的向量集合
- insert_vectors: 批量插入文档向量
- search: 语义检索 (向量相似度搜索)
- delete_collection: 删除整个集合
- delete_by_source: 按文档来源删除向量

配置项 (config.py):
- VECTOR_STORE_TYPE: 向量存储类型 (milvus-lite/milvus/chroma)
- EMBEDDING_MODEL_PATH: embedding 模型路径
- MILVUS_HOST/MILVUS_PORT: Milvus 服务地址
- MILVUS_LITE_PATH: Milvus-Lite 数据目录
- CHROMA_PERSIST_DIR: ChromaDB 持久化目录
"""

import os
import re
import math
import torch
from typing import List, Dict, Any, Optional, Tuple, Callable

# NLTK 数据预下载（bm25-chroma 内部依赖）
# 必须在 bm25_chroma 导入前完成，否则会因网络超时阻塞
try:
    import nltk
    # 使用用户目录存储 NLTK 数据（持久化）
    nltk_data_path = os.path.expanduser('~/.nltk_data')
    os.makedirs(nltk_data_path, exist_ok=True)
    if nltk_data_path not in nltk.data.path:
        nltk.data.path.insert(0, nltk_data_path)

    # bm25_chroma 需要的资源列表
    required_resources = ['wordnet', 'averaged_perceptron_tagger', 'omw-1.4', 'punkt']
    for resource in required_resources:
        try:
            nltk.data.find(f'tokenizers/{resource}' if resource == 'punkt' else f'corpora/{resource}')
        except LookupError:
            try:
                # 设置超时避免阻塞
                import socket
                socket.setdefaulttimeout(15)
                nltk.download(resource, download_dir=nltk_data_path, quiet=True)
                socket.setdefaulttimeout(None)
            except Exception:
                pass  # 网络错误忽略
except ImportError:
    pass  # NLTK 未安装时跳过
except Exception:
    pass  # 其他错误忽略，不影响核心功能
from abc import ABC, abstractmethod

from loguru import logger
from app.settings import settings


class BaseVectorStore(ABC):
    """
    向量存储抽象基类 - 定义统一的向量操作接口

    所有向量数据库实现都应继承此基类并实现所有抽象方法。
    这确保了不同向量数据库之间的可替换性。
    """

    @abstractmethod
    def create_collection(self, knowledge_base_id: str) -> Dict[str, Any]: ...

    @abstractmethod
    def insert_vectors(
        self,
        knowledge_base_id: str,
        chunks: List[Dict[str, Any]],
        embeddings: Optional[List[List[float]]] = None,
    ) -> Dict[str, Any]: ...

    @abstractmethod
    def search(
        self,
        knowledge_base_id: str,
        query: str,
        top_k: int = settings.TOP_K,
        similarity_threshold: float = 0.0,
    ) -> List[Dict[str, Any]]: ...

    @abstractmethod
    def hybrid_search(
        self,
        knowledge_base_id: str,
        query: str,
        top_k: int = settings.TOP_K,
        similarity_threshold: float = 0.0,
        bm25_weight: Optional[float] = None,
        vector_weight: Optional[float] = None,
        rrf_k: Optional[int] = None,
    ) -> List[Dict[str, Any]]: ...

    @abstractmethod
    def delete_collection(self, knowledge_base_id: str) -> Dict[str, Any]: ...

    @abstractmethod
    def get_collection_info(self, knowledge_base_id: str) -> Optional[Dict[str, Any]]: ...

    @abstractmethod
    def delete_by_source(
        self,
        knowledge_base_id: str,
        source: str,
    ) -> Dict[str, Any]: ...

    @abstractmethod
    def _encode_texts(self, texts: List[str]) -> List[List[float]]: ...


class EmbeddingMixin:
    """
    共享的 Embedding 能力

    功能:
    - 加载 sentence-transformers 模型
    - 批量文本向量化 (_encode_texts)
    - 单文本向量化 (_encode_query)

    注意: 模型加载失败时会抛出异常，不支持降级
    """

    def __init__(self):
        self._embedding_model = None
        self._embedding_dim: Optional[int] = None
        self._device: str = "cpu"
        # 从配置读取 embedding 模型路径
        self.embedding_model_path: str = settings.EMBEDDING_MODEL_PATH

    @property
    def embedding_batch_size(self) -> int:
        """GPU 用大批次充分利用并行算力，CPU 用小批次避免 OOM"""
        return 64 if self._device == "cuda" else 16

    def _get_embedding_model(self):
        if self._embedding_model is not None:
            return self._embedding_model

        # 加载 sentence-transformers 模型
        from sentence_transformers import SentenceTransformer
        import os as _os
        import concurrent.futures

        # 设置离线模式
        _os.environ["HF_HUB_OFFLINE"] = "1"
        _os.environ["TRANSFORMERS_OFFLINE"] = "1"
        _os.environ["HF_DATASETS_OFFLINE"] = "1"

        logger.info(f"开始加载Embedding模型: {self.embedding_model_path}")

        # 尝试多种方式加载模型
        model_path = self.embedding_model_path

        # 方式1: 尝试从本地缓存路径加载
        cache_dir = _os.path.expanduser("~/.cache/huggingface/hub")
        model_cache_name = "models--" + model_path.replace("/", "--")
        cache_path = _os.path.join(cache_dir, model_cache_name, "snapshots")

        if _os.path.exists(cache_path):
            # 找到最新的 snapshot
            snapshots = _os.listdir(cache_path)
            if snapshots:
                # 选择有完整文件的 snapshot
                for snap in snapshots:
                    snap_path = _os.path.join(cache_path, snap)
                    if _os.path.exists(_os.path.join(snap_path, "config.json")):
                        model_path = snap_path
                        logger.info(f"使用本地缓存路径: {model_path}")
                        break

        # 使用线程池+超时加载模型
        logger.info("正在加载模型文件...")
        try:
            # 检测 GPU 可用性，加速向量化
            self._device = "cuda" if torch.cuda.is_available() else "cpu"
            if self._device == "cuda":
                logger.info("GPU 可用，使用 CUDA 加速向量化")
            else:
                logger.info("GPU 不可用，使用 CPU 向量化")

            with concurrent.futures.ThreadPoolExecutor(max_workers=1) as executor:
                future = executor.submit(SentenceTransformer, model_path, device=self._device)
                self._embedding_model = future.result(timeout=120)  # 120秒超时

            logger.info("模型加载完成，正在测试...")
            # 测试embedding
            with concurrent.futures.ThreadPoolExecutor(max_workers=1) as executor:
                future = executor.submit(self._embedding_model.encode, "测试")
                test_embedding = future.result(timeout=30)

            self._embedding_dim = len(test_embedding)
            logger.info(f"Embedding模型加载成功, 维度: {self._embedding_dim}")
            return self._embedding_model
        except concurrent.futures.TimeoutError:
            raise RuntimeError(f"加载Embedding模型超时(120秒)，请检查模型文件: {model_path}")
        except Exception as e:
            raise RuntimeError(f"加载Embedding模型失败: {e}，请检查模型路径: {model_path}")

    def _encode_texts(self, texts: List[str]) -> List[List[float]]:
        """批量文本向量化 - 支持分批处理避免内存溢出

        返回全量列表（兼容现有调用方）。
        流式调用请使用 _encode_texts_generator。
        """
        return [vec for batch in self._encode_texts_generator(texts) for vec in batch]

    def _encode_texts_generator(self, texts: List[str]):
        """批量文本向量化 generator - 逐批产出向量，不累积

        Args:
            texts: 待向量化文本列表

        Yields:
            每批的向量列表 (List[List[float]])
        """
        self._get_embedding_model()

        import numpy as np

        batch_size = self.embedding_batch_size
        total_batches = (len(texts) - 1) // batch_size + 1

        logger.info(f"Embedding计算: {len(texts)}条文本, {total_batches}批次, "
                     f"批大小={batch_size}, 设备={self._device}")

        for i in range(0, len(texts), batch_size):
            batch_texts = texts[i:i + batch_size]
            batch_embeddings = self._embedding_model.encode(
                batch_texts, show_progress_bar=False
            )
            if isinstance(batch_embeddings, np.ndarray):
                batch_embeddings = batch_embeddings.tolist()
            yield batch_embeddings

        logger.info(f"Embedding计算完成: {len(texts)}条向量, 设备={self._device}")

    def _encode_query(self, query: str) -> List[float]:
        self._get_embedding_model()
        import numpy as np
        embedding = self._embedding_model.encode(query, show_progress_bar=False)
        if isinstance(embedding, np.ndarray):
            embedding = embedding.tolist()
        return embedding


# ============================================================
# BM25 全文检索索引 (jieba 中文分词 + pickle 持久化)
# ============================================================

class SimpleBM25:
    """纯 Python BM25 实现 - 不依赖 NLTK，使用 jieba 中文分词

    基于 BM25 算法实现关键词检索，支持中文分词。

    内存优化：移除 _corpus（不在搜索路径中使用），只保留倒排索引和文档长度。
    chunk 原始内容已存储在向量数据库中，BM25 不重复持有。
    """

    def __init__(self, k1: float = 1.5, b: float = 0.75):
        self.k1 = k1
        self.b = b
        self._doc_tokens: Dict[str, List[str]] = {}  # chunk_id -> tokens
        self._doc_lengths: Dict[str, int] = {}  # chunk_id -> token count
        self._avg_doc_length: float = 0.0
        self._doc_count: int = 0
        self._inverted_index: Dict[str, Dict[str, int]] = {}  # term -> {doc_id: freq}
        self._pending_additions: Dict[str, str] = {}

    def _tokenize(self, text: str) -> List[str]:
        """jieba 中文分词"""
        if not text:
            return []
        import jieba
        en_words = re.findall(r'[a-zA-Z0-9]+', text.lower())
        zh_words = list(jieba.cut_for_search(text))
        return list(set(en_words + [w for w in zh_words if len(w.strip()) > 1]))

    def add_chunk(self, chunk_id: str, content: str, auto_flush: bool = True):
        """添加文档"""
        self._pending_additions[chunk_id] = content
        if auto_flush:
            self._flush()

    def _flush(self):
        """批量处理待添加文档"""
        for chunk_id, content in self._pending_additions.items():
            tokens = self._tokenize(content)
            self._doc_tokens[chunk_id] = tokens
            self._doc_lengths[chunk_id] = len(tokens)
            self._doc_count += 1

            # 更新倒排索引
            term_freqs = {}
            for token in tokens:
                term_freqs[token] = term_freqs.get(token, 0) + 1
                if token not in self._inverted_index:
                    self._inverted_index[token] = {}
                self._inverted_index[token][chunk_id] = term_freqs[token]

        # 更新平均文档长度
        if self._doc_count > 0:
            self._avg_doc_length = sum(self._doc_lengths.values()) / self._doc_count
        self._pending_additions.clear()

    def remove_chunk(self, chunk_id: str):
        """删除文档"""
        if chunk_id not in self._doc_tokens:
            return
        tokens = self._doc_tokens.get(chunk_id, [])
        for token in tokens:
            if token in self._inverted_index and chunk_id in self._inverted_index[token]:
                del self._inverted_index[token][chunk_id]
                if not self._inverted_index[token]:
                    del self._inverted_index[token]
        del self._doc_tokens[chunk_id]
        del self._doc_lengths[chunk_id]
        self._doc_count -= 1
        if self._doc_count > 0:
            self._avg_doc_length = sum(self._doc_lengths.values()) / self._doc_count

    def search(self, query: str, top_k: int = 10) -> List[Tuple[str, float]]:
        """BM25 搜索"""
        query_tokens = self._tokenize(query)
        if not query_tokens:
            return []

        scores: Dict[str, float] = {}
        for token in query_tokens:
            if token not in self._inverted_index:
                continue
            # IDF 计算
            df = len(self._inverted_index[token])
            idf = math.log((self._doc_count - df + 0.5) / (df + 0.5) + 1)

            for doc_id, tf in self._inverted_index[token].items():
                doc_length = self._doc_lengths.get(doc_id, 0)
                # BM25 分数计算
                score = idf * (tf * (self.k1 + 1)) / (tf + self.k1 * (1 - self.b + self.b * doc_length / self._avg_doc_length))
                scores[doc_id] = scores.get(doc_id, 0) + score

        # 排序返回 top_k
        ranked = sorted(scores.items(), key=lambda x: x[1], reverse=True)[:top_k]
        return ranked

    @property
    def chunk_count(self) -> int:
        return self._doc_count


class JiebaBM25Index:
    """BM25 全文检索索引 - 使用 SimpleBM25 + jieba 中文分词

    特性:
    - jieba 词级别分词（优于字符二元组）
    - pickle 持久化到磁盘，重启自动恢复
    - 与 ChromaVectorStore 配合使用

    使用方式:
    - insert_vectors 时自动写入
    - hybrid_search 时自动检索
    - 服务重启时自动从磁盘加载
    """

    def __init__(self, persist_path: Optional[str] = None):
        # 使用不依赖 NLTK 的 SimpleBM25
        self._bm25 = SimpleBM25(k1=1.5, b=0.75)
        self._persist_path = persist_path
        # 自动加载已有状态
        if persist_path and os.path.exists(persist_path):
            self._load_state()

    def add_chunk(self, chunk_id: str, content: str):
        """添加一个文档"""
        self._bm25.add_chunk(chunk_id, content, auto_flush=True)

    def remove_chunk(self, chunk_id: str):
        """删除一个文档"""
        self._bm25.remove_chunk(chunk_id)

    def clear(self):
        """清空索引"""
        self._bm25 = SimpleBM25(k1=1.5, b=0.75)

    def search(self, query: str, top_k: int = 10) -> List[Dict[str, Any]]:
        """BM25 检索

        Returns:
            [{doc_id, score}, ...]
        """
        results = self._bm25.search(query, top_k=top_k)
        return [{"doc_id": chunk_id, "score": score} for chunk_id, score in results]

    @property
    def total_docs(self) -> int:
        return self._bm25.chunk_count

    def _state_path(self) -> Optional[str]:
        return self._persist_path

    def save_state(self):
        """持久化 BM25 内部数据到磁盘"""
        if not self._persist_path:
            return
        try:
            os.makedirs(os.path.dirname(self._persist_path), exist_ok=True)
            import pickle
            state = {
                "doc_tokens": self._bm25._doc_tokens,
                "doc_lengths": self._bm25._doc_lengths,
                "avg_doc_length": self._bm25._avg_doc_length,
                "doc_count": self._bm25._doc_count,
                "inverted_index": self._bm25._inverted_index,
                "k1": self._bm25.k1,
                "b": self._bm25.b,
            }
            with open(self._persist_path, "wb") as f:
                pickle.dump(state, f)
            logger.debug(f"BM25索引已持久化: {self._persist_path}, 文档数={self.total_docs}")
        except Exception as e:
            logger.warning(f"BM25索引持久化失败: {e}")

    def _load_state(self):
        """从磁盘加载 BM25 数据并重建索引"""
        try:
            import pickle
            with open(self._persist_path, "rb") as f:
                state = pickle.load(f)
            self._bm25 = SimpleBM25(k1=state.get("k1", 1.5), b=state.get("b", 0.75))
            self._bm25._doc_tokens = state["doc_tokens"]
            self._bm25._doc_lengths = state["doc_lengths"]
            self._bm25._avg_doc_length = state["avg_doc_length"]
            self._bm25._doc_count = state["doc_count"]
            self._bm25._inverted_index = state["inverted_index"]
            logger.info(f"BM25索引已从磁盘加载: {self._persist_path}, 文档数={self.total_docs}")
        except Exception as e:
            logger.warning(f"BM25索引加载失败: {e}")


# ============================================================
# Reranker 重排引擎
# ============================================================

class Reranker:
    """重排序引擎 - 对初步检索结果进行精排

    支持两种模式:
    1. CrossEncoder 重排（高精度，需下载模型）→ 递归改 kernel/kernel_ai 或 BAAI/bge-reranker
    2. 向量相似度重排（轻量降级，使用已加载的 embedding 模型）

    使用方式:
    - 由 ChromaVectorStore.search/hybrid_search 在返回结果前调用
    - 仅在企业级模式 (enable_reranker=true) 或显式请求时启用
    """

    def __init__(self, model_name: str = ""):
        self.model_name = model_name
        self._model = None
        self._fallback = False

    def _load_model(self):
        """加载交叉编码器重排模型（首次使用时加载）"""
        if self._model is not None:
            return True
        if not self.model_name:
            self._fallback = True
            return False
        try:
            from sentence_transformers import CrossEncoder
            self._model = CrossEncoder(self.model_name)
            logger.info(f"重排模型加载成功: {self.model_name}")
            return True
        except Exception as e:
            logger.warning(f"加载重排模型失败: {e}, 降级为向量相似度重排")
            self._fallback = True
            return False

    def rerank(
        self,
        query: str,
        candidates: List[Dict[str, Any]],
        top_k: int = 10,
        embedding_model=None,
    ) -> List[Dict[str, Any]]:
        """对候选结果进行重排序

        Args:
            query: 原始查询文本
            candidates: 候选结果列表 [{content, score, chunk_index, metadata}, ...]
            top_k: 返回结果数
            embedding_model: 降级时使用的 embedding 模型

        Returns:
            重排后的结果列表（按新分数降序）
        """
        if not candidates:
            return []

        self._load_model()

        if not self._fallback and self._model is not None:
            # 方式1: CrossEncoder 重排
            try:
                pairs = [[query, c.get("content", "")] for c in candidates]
                scores = self._model.predict(pairs)
                for i, c in enumerate(candidates):
                    c["rerank_score"] = float(scores[i])
                ranked = sorted(candidates, key=lambda x: x.get("rerank_score", 0.0), reverse=True)
                logger.info(f"CrossEncoder重排完成: {len(candidates)}条 → 返回{min(top_k, len(ranked))}条")
                return ranked[:top_k]
            except Exception as e:
                logger.warning(f"CrossEncoder重排失败: {e}, 降级为向量相似度重排")
                self._fallback = True

        if self._fallback and embedding_model is not None:
            # 方式2: 向量相似度重排（降级方案）
            try:
                query_emb = embedding_model.encode(query)
                for c in candidates:
                    c_emb = embedding_model.encode(c.get("content", ""))
                    import numpy as np
                    sim = np.dot(query_emb, c_emb) / (np.linalg.norm(query_emb) * np.linalg.norm(c_emb) + 1e-10)
                    c["rerank_score"] = float(sim)
                ranked = sorted(candidates, key=lambda x: x.get("rerank_score", 0.0), reverse=True)
                logger.info(f"向量相似度重排完成: {len(candidates)}条 → 返回{min(top_k, len(ranked))}条")
                return ranked[:top_k]
            except Exception as e:
                logger.warning(f"向量相似度重排失败: {e}")
                return candidates[:top_k]

        # 降级: 按原始分数返回
        return candidates[:top_k]


# ============================================================
# ChromaDB 实现 (本地开发，无需 Docker)
# ============================================================

class ChromaVectorStore(EmbeddingMixin, BaseVectorStore):
    """
    ChromaDB 向量存储实现 - 本地开发环境首选

    特点:
    - 轻量级，无需 Docker
    - 支持本地持久化
    - 默认使用 HNSW + Cosine 相似度
    - 适合开发和小规模测试

    数据结构:
    - Collection: 知识库对应一个 Collection
    - Document: 每个 chunk 对应一个 Document
    - Metadata: 包含 chunk_index, source, document_name 等

    限制:
    - 不适合大规模生产环境
    - 不支持分布式部署
    """

    def __init__(self):
        super().__init__()
        self.persist_dir = settings.CHROMA_PERSIST_DIR
        self._client = None
        # BM25 全文检索索引（持久化到磁盘，每个 collection 一个 pickle 文件）
        self._bm25_index: Dict[str, JiebaBM25Index] = {}

    def _filter_empty_metadata(self, metadata: Dict[str, Any]) -> Dict[str, Any]:
        """过滤空值和转换不支持的类型

        ChromaDB只接受以下类型的metadata值:
        - str, int, float, bool
        - list (元素只能是上述类型)
        - None

        不支持的类型需要转换:
        - dict -> 转换为JSON字符串
        - 空列表/空字典 -> 跳过
        """
        import json
        filtered = {}
        for key, value in metadata.items():
            # 跳过 None 值
            if value is None:
                continue
            # 跳过空列表
            if isinstance(value, list) and len(value) == 0:
                continue
            # 跳过空字符串
            if isinstance(value, str) and value.strip() == "":
                continue
            # 跳过空字典
            if isinstance(value, dict) and len(value) == 0:
                continue
            # 处理非空dict：转换为JSON字符串
            # ChromaDB不支持dict类型，需要转换为str
            if isinstance(value, dict):
                try:
                    filtered[key] = json.dumps(value, ensure_ascii=False)
                    logger.debug(f"[VectorStore] 转换dict metadata为JSON字符串: {key}")
                except Exception as e:
                    logger.warning(f"[VectorStore] 无法序列化metadata[{key}]: {e}, 跳过")
                continue
            # 其他类型直接保留（str, int, float, bool, list）
            filtered[key] = value
        return filtered

    def _get_client(self):
        if self._client is None:
            try:
                import chromadb
                self._client = chromadb.PersistentClient(path=self.persist_dir)
                logger.info(f"已连接ChromaDB, 持久化路径: {self.persist_dir}")
            except Exception as e:
                logger.error(f"连接ChromaDB失败: {e}")
                raise
        return self._client

    def _bm25_persist_path(self, collection_name: str) -> str:
        return os.path.join(self.persist_dir, "bm25", f"{collection_name}.pkl")

    def _get_bm25_index(self, collection_name: str) -> Optional[JiebaBM25Index]:
        """懒加载 BM25 索引——内存中不存在时，尝试从磁盘加载"""
        if collection_name in self._bm25_index:
            return self._bm25_index[collection_name]

        bm25_path = self._bm25_persist_path(collection_name)
        if os.path.exists(bm25_path):
            try:
                bm25 = JiebaBM25Index(persist_path=bm25_path)
                self._bm25_index[collection_name] = bm25
                logger.info(f"BM25索引从磁盘加载: {collection_name}, 文档数={bm25.total_docs}")
                return bm25
            except Exception as e:
                logger.warning(f"从磁盘加载BM25索引失败: {e}")
        return None

    def _collection_name(self, knowledge_base_id: str) -> str:
        safe_id = knowledge_base_id.replace("-", "_").replace(".", "_")
        return f"kb_{safe_id}"

    def create_collection(self, knowledge_base_id: str) -> Dict[str, Any]:
        self._get_embedding_model()
        collection_name = self._collection_name(knowledge_base_id)
        client = self._get_client()

        try:
            existing = [c.name for c in client.list_collections()]
            if collection_name in existing:
                logger.warning(f"集合 {collection_name} 已存在，跳过创建")
                return {"collection_name": collection_name, "status": "already_exists", "dimension": self._embedding_dim}

            client.create_collection(name=collection_name, metadata={"hnsw:space": "cosine"})
            logger.info(f"创建ChromaDB集合 {collection_name} 成功, 维度={self._embedding_dim}")
            return {"collection_name": collection_name, "status": "created", "dimension": self._embedding_dim}
        except Exception as e:
            logger.error(f"创建ChromaDB集合失败: {e}")
            raise

    def insert_vectors(
        self,
        knowledge_base_id: str,
        chunks: List[Dict[str, Any]],
        embeddings: Optional[List[List[float]]] = None,
    ) -> Dict[str, Any]:
        """插入向量（兼容接口，内部委托给增量插入）

        建议使用 insert_vectors_incremental 以支持分批和进度回调。
        """
        return self.insert_vectors_incremental(
            knowledge_base_id=knowledge_base_id,
            chunks=chunks,
            batch_size=100,
            embeddings=embeddings,
        )

    def insert_vectors_incremental(
        self,
        knowledge_base_id: str,
        chunks: List[Dict[str, Any]],
        batch_size: int = 100,
        progress_callback: Optional[Callable[[int, int], None]] = None,
        embeddings: Optional[List[List[float]]] = None,
    ) -> Dict[str, Any]:
        """增量插入向量 - 支持大批量数据分批处理

        Args:
            knowledge_base_id: 知识库ID
            chunks: 分块数据列表
            batch_size: 每批次处理数量（默认100）
            progress_callback: 进度回调函数(inserted, total)
            embeddings: 可选预计算的embedding向量

        Returns:
            {"inserted_count": int, "collection_name": str}
        """
        import json
        import uuid
        import gc

        collection_name = self._collection_name(knowledge_base_id)
        client = self._get_client()

        if not chunks:
            return {"inserted_count": 0, "collection_name": collection_name}

        total = len(chunks)
        inserted = 0

        collection = client.get_collection(collection_name)

        # 确保BM25索引存在
        bm25_path = os.path.join(self.persist_dir, "bm25", f"{collection_name}.pkl")
        os.makedirs(os.path.dirname(bm25_path), exist_ok=True)
        if collection_name not in self._bm25_index:
            self._bm25_index[collection_name] = JiebaBM25Index(persist_path=bm25_path)
        bm25 = self._bm25_index[collection_name]

        # 分批处理
        for batch_start in range(0, total, batch_size):
            batch_end = min(batch_start + batch_size, total)
            batch_chunks = chunks[batch_start:batch_end]

            # 计算本批次embedding
            batch_texts = [chunk["content"] for chunk in batch_chunks]
            if embeddings is not None:
                batch_embeddings = embeddings[batch_start:batch_end]
            else:
                batch_embeddings = self._encode_texts(batch_texts)

            # 准备批次数据
            batch_ids = []
            batch_metadatas = []
            batch_documents = []

            for i, chunk in enumerate(batch_chunks):
                chunk_id = str(uuid.uuid4())
                chunk_meta = chunk.get("metadata", {}).copy()
                chunk_meta["chunk_index"] = chunk.get("chunk_index", batch_start + i)
                if "source" not in chunk_meta:
                    chunk_meta["source"] = "unknown"
                if "knowledge_base_id" not in chunk_meta:
                    chunk_meta["knowledge_base_id"] = knowledge_base_id

                chunk_meta = self._filter_empty_metadata(chunk_meta)

                batch_ids.append(chunk_id)
                batch_documents.append(chunk["content"])
                batch_metadatas.append(chunk_meta)

            # 插入向量库
            collection.add(
                ids=batch_ids,
                embeddings=batch_embeddings,
                metadatas=batch_metadatas,
                documents=batch_documents,
            )

            # 更新BM25索引
            for i, chunk_id in enumerate(batch_ids):
                content = batch_documents[i]
                header = batch_metadatas[i].get("header", "") if batch_metadatas[i] else ""
                bm25_content = header + "\n" + content if header else content
                bm25.add_chunk(chunk_id, bm25_content)

            # 每批次持久化BM25索引
            bm25.save_state()

            inserted += len(batch_chunks)

            # 进度回调
            if progress_callback:
                progress_callback(inserted, total)

            # 内存释放
            del batch_embeddings
            del batch_texts
            gc.collect()

            logger.info(f"[VectorStore] 增量插入批次完成: {inserted}/{total}")

        logger.info(f"增量插入完成: 总计 {inserted} 条向量到集合 {collection_name}")
        return {"inserted_count": inserted, "collection_name": collection_name}

    def search(
        self,
        knowledge_base_id: str,
        query: str,
        top_k: int = settings.TOP_K,
        similarity_threshold: float = 0.0,
    ) -> List[Dict[str, Any]]:
        collection_name = self._collection_name(knowledge_base_id)
        client = self._get_client()

        query_embedding = self._encode_query(query)

        try:
            # 检查 collection 是否存在
            existing = [c.name for c in client.list_collections()]
            if collection_name not in existing:
                logger.warning(f"集合 {collection_name} 不存在，返回空结果 (知识库可能未完成向量化)")
                return []

            collection = client.get_collection(collection_name)
            results = collection.query(
                query_embeddings=query_embedding,
                n_results=min(top_k, 100),
                include=["documents", "metadatas", "distances"],
            )

            retrieved = []
            if results["ids"] and results["ids"][0]:
                for i in range(len(results["ids"][0])):
                    score = 1.0 - results["distances"][0][i] if results["distances"][0][i] is not None else 0.0
                    content_preview = (results["documents"][0][i] or "")[:80] if results["documents"] and results["documents"][0] else ""
                    logger.debug(f"  检索结果[{i}]: score={score:.4f}, threshold={similarity_threshold}, "
                                 f"content='{content_preview}...'")
                    # 过滤低于相似度阈值的结果
                    if score < similarity_threshold:
                        continue
                    retrieved.append({
                        "content": results["documents"][0][i],
                        "chunk_index": results["metadatas"][0][i].get("chunk_index", 0) if results["metadatas"][0][i] else 0,
                        "score": score,
                        "metadata": results["metadatas"][0][i] if results["metadatas"][0][i] else {},
                    })
            else:
                logger.warning(f"ChromaDB集合 {collection_name} 存在但查询结果为空，知识库可能还未完成向量化")

            logger.info(f"检索完成: query='{query[:50]}', 知识库={knowledge_base_id}, "
                        f"返回{len(retrieved)}条结果(阈值={similarity_threshold}), "
                        f"集合={collection_name}")
            return retrieved
        except Exception as e:
            logger.error(f"ChromaDB检索失败: {e}")
            raise

    def _rrf_fuse(
        self,
        vector_results: List[Dict[str, Any]],
        bm25_results: List[Dict[str, Any]],
        bm25_weight: float,
        vector_weight: float,
        rrf_k: int = 60,
    ) -> List[Dict[str, Any]]:
        """RRF (Reciprocal Rank Fusion) 融合向量检索和 BM25 结果"""
        vector_ranks = {r["chunk_id"]: i for i, r in enumerate(vector_results)}
        bm25_ranks = {r["doc_id"]: i for i, r in enumerate(bm25_results)}
        all_ids = set(vector_ranks.keys()) | set(bm25_ranks.keys())

        logger.info(f"  [混合检索-RRF融合] rrf_k={rrf_k}, vector_weight={vector_weight}, bm25_weight={bm25_weight}, 待融合{len(all_ids)}条")
        fused_scores = {}
        for doc_id in all_ids:
            vec_rank = vector_ranks.get(doc_id, len(vector_results))
            bm25_rank = bm25_ranks.get(doc_id, len(bm25_results))
            vec_rrf = 1.0 / (rrf_k + vec_rank + 1)
            bm25_rrf = 1.0 / (rrf_k + bm25_rank + 1)
            fused_scores[doc_id] = vector_weight * vec_rrf + bm25_weight * bm25_rrf

            # 获取原始分数（用于日志）
            vec_score = None
            for v in vector_results:
                if v["chunk_id"] == doc_id:
                    vec_score = v["score"]
                    break
            bm_score = None
            for b in bm25_results:
                if b["doc_id"] == doc_id:
                    bm_score = b["score"]
                    break
            vec_part = f"cosine={vec_score:.4f}" if vec_score is not None else "no-vector-hit"
            bm_part = f"bm25={bm_score:.4f}" if bm_score is not None else "no-bm25-hit"
            logger.info(
                f"    [{doc_id}] vec_rank={vec_rank}({vec_part}), "
                f"bm25_rank={bm25_rank}({bm_part}), "
                f"vec_rrf={vec_rrf:.6f}, bm25_rrf={bm25_rrf:.6f}, "
                f"fused={vector_weight * vec_rrf + bm25_weight * bm25_rrf:.6f}"
            )

        ranked = sorted(fused_scores.items(), key=lambda x: x[1], reverse=True)
        top_n = min(len(ranked), 10)
        logger.info(f"  [混合检索-RRF排序] 排名前{top_n}:")
        for rank, (doc_id, score) in enumerate(ranked[:top_n]):
            vec_score = None
            for v in vector_results:
                if v["chunk_id"] == doc_id:
                    vec_score = v["score"]
                    break
            bm_score = None
            for b in bm25_results:
                if b["doc_id"] == doc_id:
                    bm_score = b["score"]
                    break
            cosine_str = f"cosine={vec_score:.4f}" if vec_score is not None else "no-vector-hit"
            bm_str = f"bm25={bm_score:.4f}" if bm_score is not None else "no-bm25-hit"
            logger.info(f"    #{rank + 1}: [{doc_id}] rrf_score={score:.6f}, {cosine_str}, {bm_str}")
        vector_map = {r["chunk_id"]: r for r in vector_results}
        bm25_fallback = {r["doc_id"]: r for r in bm25_results}

        fused_results = []
        for doc_id, score in ranked:
            if doc_id in vector_map:
                result = dict(vector_map[doc_id])
                # RRF score用于排序，保留原始向量余弦相似度作为display score
                result["rrf_score"] = score
                # result["score"] already has original cosine similarity from vector_map
                result["vector_score"] = vector_map[doc_id].get("score", 0.0)
            else:
                result = {
                    "content": "",
                    "chunk_index": 0,
                    "score": score,
                    "rrf_score": score,
                    "vector_score": 0.0,
                    "metadata": {},
                }
            result["bm25_score"] = bm25_fallback.get(doc_id, {}).get("score", 0.0)
            result["fusion_method"] = "rrf"
            fused_results.append(result)
        return fused_results

    def hybrid_search(
        self,
        knowledge_base_id: str,
        query: str,
        top_k: int = settings.TOP_K,
        similarity_threshold: float = 0.0,
        bm25_weight: Optional[float] = None,
        vector_weight: Optional[float] = None,
        rrf_k: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        """混合检索 - BM25 关键词 + 向量语义双路召回，RRF 融合"""
        mode_config = settings.get_mode_config()
        effective_bm25_weight = bm25_weight if bm25_weight is not None else mode_config.bm25_weight
        effective_vector_weight = vector_weight if vector_weight is not None else mode_config.vector_weight
        effective_rrf_k = rrf_k if rrf_k is not None else mode_config.rrf_k

        collection_name = self._collection_name(knowledge_base_id)
        client = self._get_client()

        # Step 1: 向量检索
        query_embedding = self._encode_query(query)
        try:
            existing = [c.name for c in client.list_collections()]
            if collection_name not in existing:
                logger.warning(f"集合 {collection_name} 不存在，返回空结果")
                return []

            collection = client.get_collection(collection_name)
            vec_top_k = min(top_k * 3, 100)
            vector_results = collection.query(
                query_embeddings=query_embedding,
                n_results=vec_top_k,
                include=["documents", "metadatas", "distances"],
            )
            vector_list = []
            if vector_results["ids"] and vector_results["ids"][0]:
                for i in range(len(vector_results["ids"][0])):
                    chunk_id = vector_results["ids"][0][i]
                    score = 1.0 - vector_results["distances"][0][i] if vector_results["distances"][0][i] is not None else 0.0
                    if score < similarity_threshold:
                        continue
                    vector_list.append({
                        "chunk_id": chunk_id,
                        "content": vector_results["documents"][0][i],
                        "chunk_index": vector_results["metadatas"][0][i].get("chunk_index", 0) if vector_results["metadatas"][0][i] else 0,
                        "score": score,
                        "metadata": vector_results["metadatas"][0][i] if vector_results["metadatas"][0][i] else {},
                    })
            # 向量检索详细日志
            logger.info(f"  [混合检索-向量] query='{query[:60]}', 命中{len(vector_list)}条, 阈值>{similarity_threshold}")
            for v in vector_list[:10]:
                logger.info(f"    [{v['chunk_id']}] cosine_score={v['score']:.4f}, content='{v['content'][:80]}...'")
            if len(vector_list) > 10:
                logger.info(f"    ... 共{len(vector_list)}条, 仅显示前10条")
        except Exception as e:
            logger.error(f"向量检索失败: {e}")
            vector_list = []

        # Step 2: BM25 检索
        bm25 = self._get_bm25_index(collection_name)
        bm25_list = []
        if bm25 and bm25.total_docs > 0:
            try:
                bm25_top_k = top_k * 3
                bm25_list = bm25.search(query, top_k=bm25_top_k)
            except Exception as e:
                logger.warning(f"BM25检索失败: {e}")
        # BM25检索详细日志
        logger.info(f"  [混合检索-BM25] query='{query[:60]}', 命中{len(bm25_list)}条")
        for b in bm25_list[:10]:
            logger.info(f"    [{b['doc_id']}] bm25_score={b['score']:.4f}")
        if len(bm25_list) > 10:
            logger.info(f"    ... 共{len(bm25_list)}条, 仅显示前10条")

        # Step 3: RRF 融合
        if not vector_list and not bm25_list:
            logger.info(f"混合检索: query='{query[:50]}', 知识库={knowledge_base_id}, 返回0条结果")
            return []

        if not bm25_list:
            result = vector_list[:top_k]
            logger.info(f"  [混合检索-仅向量] 取top_{top_k}, 结果量={len(result)}")
            for r in result:
                logger.info(f"    [{r['chunk_id']}] cosine={r['score']:.4f}, content='{r['content'][:80]}...'")
        elif not vector_list:
            result = []
            for r in bm25_list[:top_k]:
                chunk_id = r["doc_id"]
                try:
                    col = client.get_collection(collection_name)
                    chunk_data = col.get(ids=[chunk_id], include=["documents", "metadatas"])
                    content = chunk_data["documents"][0] if chunk_data["documents"] else ""
                    meta = chunk_data["metadatas"][0] if chunk_data["metadatas"] else {}
                    chunk_idx = meta.get("chunk_index", 0) if meta else 0
                except Exception:
                    content = ""
                    chunk_idx = 0
                    meta = {}
                result.append({
                    "content": content,
                    "chunk_index": chunk_idx,
                    "score": r["score"],
                    "metadata": meta,
                })
            logger.info(f"  [混合检索-仅BM25] 取top_{top_k}, 结果量={len(result)}")
            for r in result:
                logger.info(f"    [{r.get('chunk_id', '?')}] bm25_score={r['score']:.4f}, content='{r.get('content', '')[:80]}...'")
        else:
            fused = self._rrf_fuse(vector_list, bm25_list, effective_bm25_weight, effective_vector_weight, effective_rrf_k)
            result = fused[:top_k]
            logger.info(f"  [混合检索-RRF终选] 取top_{top_k}:")
            for r in result:
                rrf = r.get("rrf_score", 0)
                cosine = r.get("score", 0)
                bm25 = r.get("bm25_score", 0)
                logger.info(f"    [{r.get('chunk_id', '?')}] rrf_score={rrf:.6f}, fused_cosine={cosine:.4f}, bm25_score={bm25:.4f}, content='{r.get('content', '')[:80]}...'")

        logger.info(
            f"混合检索完成: query='{query[:50]}', 知识库={knowledge_base_id}, "
            f"返回{len(result)}条结果, "
            f"向量={len(vector_list)}条, BM25={len(bm25_list)}条, "
            f"权重(vector={effective_vector_weight}, bm25={effective_bm25_weight})"
        )
        return result

    def delete_collection(self, knowledge_base_id: str) -> Dict[str, Any]:
        collection_name = self._collection_name(knowledge_base_id)
        client = self._get_client()

        try:
            existing = [c.name for c in client.list_collections()]
            if collection_name not in existing:
                logger.warning(f"集合 {collection_name} 不存在，无需删除")
                return {"collection_name": collection_name, "status": "not_exists"}
            client.delete_collection(collection_name)
            # 清理内存和磁盘中的 BM25 索引
            bm25 = self._bm25_index.pop(collection_name, None)
            if bm25 and bm25._state_path() and os.path.exists(bm25._state_path()):
                os.remove(bm25._state_path())
            logger.info(f"删除ChromaDB集合 {collection_name} 成功")
            return {"collection_name": collection_name, "status": "deleted"}
        except Exception as e:
            logger.error(f"删除ChromaDB集合失败: {e}")
            raise

    def delete_by_source(
        self,
        knowledge_base_id: str,
        source: str,
    ) -> Dict[str, Any]:
        collection_name = self._collection_name(knowledge_base_id)
        client = self._get_client()

        try:
            existing = [c.name for c in client.list_collections()]
            if collection_name not in existing:
                return {"collection_name": collection_name, "deleted_count": 0, "status": "not_exists"}

            collection = client.get_collection(collection_name)
            results = collection.get(where={"source": source})
            ids_to_delete = results.get("ids", [])
            if ids_to_delete:
                collection.delete(ids=ids_to_delete)
                # 清理 BM25 索引中的对应文档
                bm25 = self._get_bm25_index(collection_name)
                if bm25:
                    for chunk_id in ids_to_delete:
                        bm25.remove_chunk(chunk_id)
                    # 持久化变更
                    bm25.save_state()
                logger.info(f"从ChromaDB集合 {collection_name} 删除 {len(ids_to_delete)} 条文档向量, source={source}")
            return {"collection_name": collection_name, "deleted_count": len(ids_to_delete), "status": "deleted"}
        except Exception as e:
            logger.warning(f"从ChromaDB删除文档向量失败: {e}")
            return {"collection_name": collection_name, "deleted_count": 0, "status": "error"}

    def get_collection_info(self, knowledge_base_id: str) -> Optional[Dict[str, Any]]:
        collection_name = self._collection_name(knowledge_base_id)
        client = self._get_client()

        try:
            existing = [c.name for c in client.list_collections()]
            if collection_name not in existing:
                return None
            collection = client.get_collection(collection_name)
            count = collection.count()
            return {"collection_name": collection_name, "stats": {"row_count": count}, "dimension": self._embedding_dim}
        except Exception as e:
            logger.error(f"获取ChromaDB集合信息失败: {e}")
            return None

    def _encode_texts(self, texts: List[str]) -> List[List[float]]:
        return super()._encode_texts(texts)


# ============================================================
# Milvus 实现 (测试/生产环境)
# ============================================================

class MilvusVectorStore(EmbeddingMixin, BaseVectorStore):
    """
    Milvus 向量存储实现 - 测试/生产环境首选

    特点:
    - 高性能分布式向量数据库
    - 支持 IVF_FLAT 索引 + COSINE 相似度
    - 支持大规模向量检索
    - 支持独立部署 (Docker/Kubernetes)

    Collection 结构:
    - id: 主键 (VARCHAR, 128)
    - content: 文本内容 (VARCHAR, 65535)
    - chunk_index: 分块序号 (INT64)
    - metadata_json: 元数据 JSON (VARCHAR, 65535)
    - embedding: 向量 (FLOAT_VECTOR, 384维)

    索引配置:
    - 索引类型: IVF_FLAT
    - 相似度: COSINE
    - nlist: 128

    需要部署 Milvus 服务:
    - Docker: docker run -p 19530:19530 milvusdb/milvus:latest
    - Kubernetes: milvus-helm chart
    """

    def __init__(self):
        super().__init__()
        self.milvus_host = settings.MILVUS_HOST
        self.milvus_port = settings.MILVUS_PORT
        self.collection_prefix = settings.MILVUS_COLLECTION_PREFIX
        self._client = None

    def _get_client(self):
        if self._client is None:
            try:
                from pymilvus import MilvusClient
                self._client = MilvusClient(
                    uri=f"http://{self.milvus_host}:{self.milvus_port}"
                )
                logger.info(f"已连接Milvus: {self.milvus_host}:{self.milvus_port}")
            except Exception as e:
                logger.error(f"连接Milvus失败: {e}")
                raise
        return self._client

    def _get_collection_name(self, knowledge_base_id: str) -> str:
        safe_id = knowledge_base_id.replace("-", "_").replace(".", "_")
        return f"{self.collection_prefix}{safe_id}"

    def create_collection(self, knowledge_base_id: str) -> Dict[str, Any]:
        collection_name = self._get_collection_name(knowledge_base_id)
        client = self._get_client()
        self._get_embedding_model()

        from pymilvus import CollectionSchema, FieldSchema, DataType

        try:
            if client.has_collection(collection_name):
                logger.warning(f"集合 {collection_name} 已存在，跳过创建")
                return {"collection_name": collection_name, "status": "already_exists", "dimension": self._embedding_dim}

            schema = CollectionSchema(
                fields=[
                    FieldSchema(name="id", dtype=DataType.VARCHAR, is_primary=True, max_length=128),
                    FieldSchema(name="content", dtype=DataType.VARCHAR, max_length=65535),
                    FieldSchema(name="chunk_index", dtype=DataType.INT64),
                    FieldSchema(name="metadata_json", dtype=DataType.VARCHAR, max_length=65535),
                    FieldSchema(name="embedding", dtype=DataType.FLOAT_VECTOR, dim=self._embedding_dim),
                ],
                description=f"知识库 {knowledge_base_id} 的向量集合",
            )

            client.create_collection(collection_name=collection_name, schema=schema)

            from pymilvus.milvus_client.index import IndexParams
            index_params = IndexParams()
            index_params.add_index(
                field_name="embedding",
                index_type="IVF_FLAT",
                metric_type="COSINE",
                params={"nlist": 128},
            )
            client.create_index(
                collection_name=collection_name,
                index_params=index_params,
            )

            logger.info(f"创建Milvus集合 {collection_name} 成功, 维度={self._embedding_dim}")
            return {"collection_name": collection_name, "status": "created", "dimension": self._embedding_dim}
        except Exception as e:
            logger.error(f"创建Milvus集合失败: {e}")
            raise

    def insert_vectors(
        self,
        knowledge_base_id: str,
        chunks: List[Dict[str, Any]],
        embeddings: Optional[List[List[float]]] = None,
    ) -> Dict[str, Any]:
        """插入向量（兼容接口，内部委托给增量插入）
        建议使用 insert_vectors_incremental 以支持分批和进度回调。
        """
        return self.insert_vectors_incremental(
            knowledge_base_id=knowledge_base_id,
            chunks=chunks,
            batch_size=100,
            embeddings=embeddings,
        )

    def search(self,
        knowledge_base_id: str,
        query: str,
        top_k: int = settings.TOP_K,
        similarity_threshold: float = 0.0,
    ) -> List[Dict[str, Any]]:
        import json
        collection_name = self._get_collection_name(knowledge_base_id)
        client = self._get_client()
        query_embedding = self._encode_query(query)

        try:
            # 检查 collection 是否存在
            if not client.has_collection(collection_name):
                logger.warning(f"集合 {collection_name} 不存在，返回空结果 (知识库可能未完成向量化)")
                return []

            client.load_collection(collection_name)
            search_results = client.search(
                collection_name=collection_name,
                data=[query_embedding],
                limit=top_k,
                output_fields=["content", "chunk_index", "metadata_json"],
                search_params={"metric_type": "COSINE", "params": {"nprobe": 10}},
            )

            results = []
            for hits in search_results:
                for hit in hits:
                    score = hit.get("distance", 0.0)
                    # 过滤低于相似度阈值的结果
                    if score < similarity_threshold:
                        continue
                    content = hit.get("entity", {}).get("content", "")
                    chunk_index = hit.get("entity", {}).get("chunk_index", 0)
                    metadata_json_str = hit.get("entity", {}).get("metadata_json", "{}")
                    try:
                        metadata = json.loads(metadata_json_str)
                    except json.JSONDecodeError:
                        metadata = {}
                    results.append({
                        "content": content,
                        "chunk_index": chunk_index,
                        "score": score,
                        "metadata": metadata,
                    })

            logger.info(f"检索完成: query='{query[:50]}', 知识库={knowledge_base_id}, 返回{len(results)}条结果(阈值={similarity_threshold})")
            return results
        except Exception as e:
            logger.error(f"Milvus检索失败: {e}")
            raise

    def delete_collection(self, knowledge_base_id: str) -> Dict[str, Any]:
        collection_name = self._get_collection_name(knowledge_base_id)
        client = self._get_client()
        try:
            if not client.has_collection(collection_name):
                logger.warning(f"集合 {collection_name} 不存在，无需删除")
                return {"collection_name": collection_name, "status": "not_exists"}
            client.drop_collection(collection_name)
            logger.info(f"删除Milvus集合 {collection_name} 成功")
            return {"collection_name": collection_name, "status": "deleted"}
        except Exception as e:
            logger.warning(f"删除Milvus集合 {collection_name} 遇到异常(可能已删除): {e}")
            return {"collection_name": collection_name, "status": "deleted"}

    def delete_by_source(
        self,
        knowledge_base_id: str,
        source: str,
    ) -> Dict[str, Any]:
        collection_name = self._get_collection_name(knowledge_base_id)
        client = self._get_client()
        try:
            if not client.has_collection(collection_name):
                return {"collection_name": collection_name, "deleted_count": 0, "status": "not_exists"}

            # Query for vectors with matching source document ID in metadata_json
            # metadata_json stores JSON like {"source": "123", ...}
            client.load_collection(collection_name)
            results = client.query(
                collection_name=collection_name,
                filter=f'metadata_json like "%{source}%"',
                output_fields=["id"],
                limit=10_000,
            )
            ids_to_delete = [r["id"] for r in results]
            if ids_to_delete:
                client.delete(collection_name=collection_name, ids=ids_to_delete)
                logger.info(f"从Milvus集合 {collection_name} 删除 {len(ids_to_delete)} 条文档向量, source={source}")
            return {"collection_name": collection_name, "deleted_count": len(ids_to_delete), "status": "deleted"}
        except Exception as e:
            logger.warning(f"从Milvus删除文档向量失败: {e}")
            return {"collection_name": collection_name, "deleted_count": 0, "status": "error"}

    def get_collection_info(self, knowledge_base_id: str) -> Optional[Dict[str, Any]]:
        collection_name = self._get_collection_name(knowledge_base_id)
        client = self._get_client()
        try:
            if not client.has_collection(collection_name):
                return None
            stats = client.get_collection_stats(collection_name)
            return {"collection_name": collection_name, "stats": stats, "dimension": self._embedding_dim}
        except Exception as e:
            logger.error(f"获取Milvus集合信息失败: {e}")
            return None

    def _encode_texts(self, texts: List[str]) -> List[List[float]]:
        return super()._encode_texts(texts)


# ============================================================
# Milvus-Lite 实现 (本地开发，无需 Docker)
# ============================================================

class MilvusLiteVectorStore(MilvusVectorStore):
    """
    Milvus-Lite 向量存储实现 - 本地开发环境

    特点:
    - 无需 Docker，直接在本地运行
    - 继承 MilvusVectorStore 的所有功能
    - 数据存储在本地文件目录
    - 自动启动嵌入式 Milvus 服务

    使用场景:
    - 本地开发测试
    - 小规模部署
    - CI/CD 自动化测试

    注意:
    - 性能不如完整 Milvus
    - 不支持分布式
    - 数据目录需要定期清理 (可选)
    """

    def __init__(self):
        EmbeddingMixin.__init__(self)
        self.data_dir = settings.MILVUS_LITE_PATH
        self.collection_prefix = settings.MILVUS_COLLECTION_PREFIX
        self._client = None

    def _get_client(self):
        if self._client is None:
            try:
                from milvus_lite import server_manager_instance
                os.makedirs(self.data_dir, exist_ok=True)
                uri = server_manager_instance.start_and_get_uri(self.data_dir)
                if uri is None:
                    raise RuntimeError("milvus-lite 启动失败")
                from pymilvus import MilvusClient
                self._client = MilvusClient(uri=uri)
                logger.info(f"已连接Milvus-Lite: {uri}, 数据目录: {self.data_dir}")
            except Exception as e:
                logger.error(f"启动/连接Milvus-Lite失败: {e}")
                raise
        return self._client


# ============================================================
# 工厂函数：根据配置选择向量存储实现
# ============================================================

def create_vector_store() -> BaseVectorStore:
    """
    工厂函数 - 根据配置创建向量存储实例

    配置项 VECTOR_STORE_TYPE 决定使用的向量数据库:
    - "chroma": 本地开发，轻量级 ChromaDB（lightweight 模式默认）
    - "milvus": 生产环境，需要独立部署 Milvus 服务（enterprise 模式默认）
    - "milvus-lite": 已废弃，建议使用 ChromaDB

    环境适配建议:
    - dev (lightweight): chroma（无需外部依赖，轻量级）
    - prod (enterprise): milvus（高性能、分布式）

    Returns:
        BaseVectorStore 实例
    """
    store_type = settings.VECTOR_STORE_TYPE.lower()
    rag_mode = settings.RAG_MODE.lower()
    logger.info(f"初始化向量存储, 类型: {store_type}, RAG模式: {rag_mode}")

    if store_type == "chroma":
        return ChromaVectorStore()
    elif store_type == "milvus":
        return MilvusVectorStore()
    elif store_type == "milvus-lite":
        # Milvus-Lite 已废弃，降级到 ChromaDB
        logger.warning("Milvus-Lite 已废弃，建议使用 ChromaDB 进行本地开发")
        try:
            return MilvusLiteVectorStore()
        except Exception as e:
            logger.warning(f"Milvus-Lite 初始化失败: {e}, 降级到 ChromaDB")
            return ChromaVectorStore()
    else:
        logger.warning(f"未知的向量存储类型 '{store_type}', 使用默认 ChromaDB")
        return ChromaVectorStore()


# 全局向量存储实例 - 模块加载时初始化
_vector_store_instance: Optional[BaseVectorStore] = None


class VectorStoreProxy:
    """向量存储代理类 - 支持延迟初始化和自动降级"""

    def __init__(self):
        self._instance: Optional[BaseVectorStore] = None
        self._initialized = False

    def _init_if_needed(self):
        if self._initialized:
            return
        if self._instance is None:
            store_type = settings.VECTOR_STORE_TYPE.lower()
            rag_mode = settings.RAG_MODE.lower()
            logger.info(f"初始化向量存储, 类型: {store_type}, RAG模式: {rag_mode}")

            if store_type == "chroma":
                self._instance = ChromaVectorStore()
                logger.info("ChromaDB 初始化成功")
            elif store_type == "milvus":
                self._instance = MilvusVectorStore()
                logger.info("Milvus 初始化成功")
            elif store_type == "milvus-lite":
                # Milvus-Lite 已废弃，尝试降级
                logger.warning("Milvus-Lite 已废弃，建议使用 ChromaDB")
                try:
                    self._instance = MilvusLiteVectorStore()
                    logger.info("Milvus-Lite 初始化成功")
                except Exception as e:
                    logger.warning(f"Milvus-Lite 初始化失败: {e}, 降级到 ChromaDB")
                    self._instance = ChromaVectorStore()
            else:
                logger.warning(f"未知的向量存储类型 '{store_type}', 使用 ChromaDB")
                self._instance = ChromaVectorStore()
        self._initialized = True

    # 代理所有 BaseVectorStore 方法
    def create_collection(self, knowledge_base_id: str) -> Dict[str, Any]:
        self._init_if_needed()
        return self._instance.create_collection(knowledge_base_id)

    def insert_vectors(self, knowledge_base_id: str, chunks: List[Dict[str, Any]],
                       embeddings: Optional[List[List[float]]] = None) -> Dict[str, Any]:
        self._init_if_needed()
        return self._instance.insert_vectors(knowledge_base_id, chunks, embeddings)

    def insert_vectors_incremental(
        self,
        knowledge_base_id: str,
        chunks: List[Dict[str, Any]],
        batch_size: int = 100,
        progress_callback: Optional[Callable[[int, int], None]] = None,
        embeddings: Optional[List[List[float]]] = None,
    ) -> Dict[str, Any]:
        """增量插入向量 - 支持大批量数据分批处理"""
        self._init_if_needed()
        if hasattr(self._instance, 'insert_vectors_incremental'):
            return self._instance.insert_vectors_incremental(
                knowledge_base_id, chunks, batch_size, progress_callback, embeddings
            )
        # Fallback: 使用普通插入方法
        logger.info(f"后端不支持增量插入，使用普通插入: {type(self._instance).__name__}")
        return self._instance.insert_vectors(knowledge_base_id, chunks, embeddings)

    def search(self, knowledge_base_id: str, query: str, top_k: int = settings.TOP_K,
               similarity_threshold: float = 0.0) -> List[Dict[str, Any]]:
        self._init_if_needed()
        return self._instance.search(knowledge_base_id, query, top_k, similarity_threshold)

    def hybrid_search(self, knowledge_base_id: str, query: str, top_k: int = settings.TOP_K,
                      similarity_threshold: float = 0.0,
                      bm25_weight: Optional[float] = None,
                      vector_weight: Optional[float] = None,
                      rrf_k: Optional[int] = None) -> List[Dict[str, Any]]:
        self._init_if_needed()
        if hasattr(self._instance, 'hybrid_search'):
            return self._instance.hybrid_search(
                knowledge_base_id, query, top_k, similarity_threshold,
                bm25_weight, vector_weight, rrf_k,
            )
        # Fallback: 如果后端不支持混合检索，降级为纯向量检索
        logger.info(f"后端不支持混合检索，降级为向量检索: {type(self._instance).__name__}")
        return self._instance.search(knowledge_base_id, query, top_k, similarity_threshold)

    def delete_collection(self, knowledge_base_id: str) -> Dict[str, Any]:
        self._init_if_needed()
        return self._instance.delete_collection(knowledge_base_id)

    def get_collection_info(self, knowledge_base_id: str) -> Optional[Dict[str, Any]]:
        self._init_if_needed()
        return self._instance.get_collection_info(knowledge_base_id)

    def delete_by_source(self, knowledge_base_id: str, source: str) -> Dict[str, Any]:
        self._init_if_needed()
        return self._instance.delete_by_source(knowledge_base_id, source)

    def _encode_texts(self, texts: List[str]) -> List[List[float]]:
        self._init_if_needed()
        return self._instance._encode_texts(texts)

    def get_embedding_model(self):
        """获取底层 embedding 模型实例，用于重排器等外部模块"""
        self._init_if_needed()
        if hasattr(self._instance, '_embedding_model'):
            return self._instance._embedding_model
        return None


# 全局向量存储实例 - 使用代理类延迟初始化
vector_store = VectorStoreProxy()
