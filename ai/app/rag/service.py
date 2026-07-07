"""RAG服务层 - 封装业务逻辑，供路由层调用

职责：
1. 文档解析分块业务逻辑
2. 向量索引管理业务逻辑
3. 检索与问答业务逻辑
4. 企业级智能体编排逻辑

大文档处理优化：
- 进度回调传递
- 增量向量插入
- 断点续传支持
"""

import os
import time
import uuid
from typing import List, Dict, Any, Optional, Tuple, Callable
from dataclasses import asdict

from loguru import logger

from app.settings import settings
from app.rag.chunk import ChunkOrchestrator, Chunk
from app.rag.vector_store import vector_store


# 支持的文件扩展名
SUPPORTED_EXTENSIONS = {
    ".pdf", ".docx", ".doc", ".xlsx", ".xls", ".csv", ".pptx", ".ppt",
    ".md", ".markdown", ".txt", ".json", ".html", ".htm", ".rtf",
    ".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp"
}



class RAGService:
    """RAG业务服务层"""

    _orchestrator: Optional[ChunkOrchestrator] = None

    @classmethod
    def get_orchestrator(cls) -> ChunkOrchestrator:
        """获取编排器实例（单例）

        从 settings.yaml 加载配置
        """
        if cls._orchestrator is None:
            cls._orchestrator = ChunkOrchestrator(ChunkConfig.from_settings())
        return cls._orchestrator

    @classmethod
    def validate_file(cls, filename: str, content_size: int) -> Tuple[str, str]:
        """校验上传文件

        Args:
            filename: 文件名
            content_size: 文件内容大小

        Returns:
            (file_ext, temp_file_id)

        Raises:
            ValueError: 文件类型不支持或大小超限
        """
        file_ext = os.path.splitext(filename)[1].lower()

        if file_ext not in SUPPORTED_EXTENSIONS:
            raise ValueError(f"不支持的文件类型: {file_ext}")

        if content_size > settings.MAX_UPLOAD_SIZE:
            raise ValueError(f"文件大小超过限制: {content_size} > {settings.MAX_UPLOAD_SIZE}")

        return file_ext, str(uuid.uuid4())

    @classmethod
    def save_temp_file(cls, content: bytes, file_ext: str, temp_file_id: str) -> str:
        """保存临时文件

        Args:
            content: 文件内容
            file_ext: 文件扩展名
            temp_file_id: 临时文件ID

        Returns:
            临时文件路径
        """
        upload_dir = settings.UPLOAD_DIR
        os.makedirs(upload_dir, exist_ok=True)
        temp_file_path = os.path.join(upload_dir, f"{temp_file_id}{file_ext}")

        with open(temp_file_path, "wb") as f:
            f.write(content)

        return temp_file_path

    @classmethod
    def cleanup_temp_file(cls, temp_file_path: str):
        """清理临时文件"""
        try:
            if os.path.exists(temp_file_path):
                os.remove(temp_file_path)
        except Exception as e:
            logger.warning(f"临时文件清理失败: {temp_file_path}, {e}")

    @classmethod
    def parse_document(
        cls,
        file_path: str,
        filename: str,
        document_id: str,
        document_id_int: int = 0,
        knowledge_base_id: str = "",
        progress_callback: Optional[Callable[[int, int, str], None]] = None,
    ) -> Dict[str, Any]:
        """解析文档并分块

        Args:
            file_path: 文件路径
            filename: 文件名
            document_id: 文档ID
            document_id_int: 文档ID（整数，用于图片上传）
            knowledge_base_id: 知识库ID
            progress_callback: 进度回调函数(current, total, message)

        Returns:
            解析结果字典
        """
        orchestrator = cls.get_orchestrator()

        base_metadata = {
            "document_name": filename,
            "document_id": document_id,
            "document_id_int": document_id_int,
            "knowledge_base_id": knowledge_base_id,
        }

        chunks = orchestrator.process_document(
            file_path=file_path,
            base_metadata=base_metadata,
            progress_callback=progress_callback,
        )

        # 转换为响应格式
        chunks_data = [
            {
                "content": chunk.content,
                "chunk_index": chunk.chunk_index,
                "chunk_id": chunk.chunk_id,
                "metadata": chunk.metadata.__dict__ if hasattr(chunk.metadata, '__dict__') else chunk.metadata,
            }
            for chunk in chunks
        ]

        # 统计标题层级分布
        title_level_distribution = {}
        for chunk in chunks:
            level = chunk.metadata.title_level if hasattr(chunk.metadata, 'title_level') else chunk.metadata.get('title_level', 0)
            level_key = f"level_{level}"
            title_level_distribution[level_key] = title_level_distribution.get(level_key, 0) + 1

        return {
            "chunks": chunks_data,
            "total": len(chunks_data),
            "text_length": sum(len(chunk.content) for chunk in chunks),
            "title_level_distribution": title_level_distribution,
        }

    @classmethod
    def create_index(
        cls,
        knowledge_base_id: str,
        chunks: List[dict],
        source: str,
        batch_size: int = 100,
        progress_callback: Optional[Callable[[int, int], None]] = None,
    ) -> Dict[str, Any]:
        """创建/更新向量索引（支持增量插入）

        Args:
            knowledge_base_id: 知识库ID
            chunks: 分块数据列表
            source: 数据来源标识
            batch_size: 向量插入批次大小
            progress_callback: 进度回调函数(inserted, total)

        Returns:
            索引创建结果
        """
        if not chunks:
            raise ValueError("分块数据不能为空")

        # 创建集合
        collection_info = vector_store.create_collection(knowledge_base_id)

        # 为每个分块添加来源信息
        chunks_data = []
        for chunk in chunks:
            chunk_dict = chunk.copy() if isinstance(chunk, dict) else chunk.dict()
            if "source" not in chunk_dict.get("metadata", {}):
                chunk_dict["metadata"]["source"] = source
            chunk_dict["metadata"]["knowledge_base_id"] = knowledge_base_id
            chunks_data.append(chunk_dict)

        # 增量插入向量
        insert_result = vector_store.insert_vectors_incremental(
            knowledge_base_id=knowledge_base_id,
            chunks=chunks_data,
            batch_size=batch_size,
            progress_callback=progress_callback,
        )

        return {
            "knowledge_base_id": knowledge_base_id,
            "collection_name": collection_info.get("collection_name", ""),
            "inserted_count": insert_result.get("inserted_count", 0),
            "status": "success",
        }

    @classmethod
    def parse_and_index(
        cls,
        file_path: str,
        filename: str,
        document_id: str,
        document_id_int: int,
        knowledge_base_id: str,
        source: str,
        progress_callback: Optional[Callable[[int, int, str], None]] = None,
        batch_size: int = 100,
    ) -> Dict[str, Any]:
        """解析文档并创建向量索引 - 一站式处理大文档

        Args:
            file_path: 文件路径
            filename: 文件名
            document_id: 文档ID
            document_id_int: 文档ID（整数）
            knowledge_base_id: 知识库ID
            source: 数据来源标识
            progress_callback: 进度回调函数(current, total, message)
            batch_size: 向量插入批次大小

        Returns:
            处理结果 {"chunks_count": int, "inserted_count": int, "elapsed_seconds": float}
        """
        orchestrator = cls.get_orchestrator()

        base_metadata = {
            "document_name": filename,
            "document_id": document_id,
            "document_id_int": document_id_int,
            "knowledge_base_id": knowledge_base_id,
            "source": source,
        }

        result = orchestrator.process_document_with_vector_insertion(
            file_path=file_path,
            base_metadata=base_metadata,
            knowledge_base_id=knowledge_base_id,
            vector_store=vector_store,
            progress_callback=progress_callback,
            batch_size=batch_size,
        )

        return result

    @classmethod
    def search(
        cls,
        knowledge_base_id: str,
        query: str,
        top_k: int,
        similarity_threshold: float,
        search_mode: str,
        enable_reranker: bool,
    ) -> List[Dict[str, Any]]:
        """语义检索

        Args:
            knowledge_base_id: 知识库ID
            query: 查询文本
            top_k: 返回数量
            similarity_threshold: 相似度阈值
            search_mode: 检索模式
            enable_reranker: 是否启用重排序

        Returns:
            检索结果列表
        """
        effective_top_k = top_k if top_k > 0 else 10
        effective_threshold = similarity_threshold if similarity_threshold >= 0 else settings.SIMILARITY_THRESHOLD

        if search_mode == "hybrid":
            results = vector_store.hybrid_search(
                knowledge_base_id=knowledge_base_id,
                query=query,
                top_k=effective_top_k,
                similarity_threshold=effective_threshold,
            )
        else:
            results = vector_store.search(
                knowledge_base_id=knowledge_base_id,
                query=query,
                top_k=effective_top_k,
                similarity_threshold=effective_threshold,
            )
        # 打印搜索结果
        logger.debug(f"search results: {results}")

        # 重排序（可选）
        if enable_reranker and results and settings.ENABLE_RERANKER:
            try:
                from app.rag.vector_store import Reranker
                reranker = Reranker(model_name=settings.RERANKER_MODEL)
                embedding_model = vector_store.get_embedding_model()
                results = reranker.rerank(
                    query=query,
                    candidates=results,
                    top_k=effective_top_k,
                    embedding_model=embedding_model,
                )
            except Exception as e:
                logger.warning(f"重排序失败: {e}")

        return results

    @classmethod
    def multi_kb_search(
        cls,
        kb_ids: List[str],
        query: str,
        top_k: int,
    ) -> List[Dict[str, Any]]:
        """多知识库检索

        Args:
            kb_ids: 知识库ID列表
            query: 查询文本
            top_k: 返回数量

        Returns:
            合并后的检索结果
        """
        all_results = []
        for kb_id in kb_ids:
            try:
                results = vector_store.search(
                    knowledge_base_id=kb_id,
                    query=query,
                    top_k=top_k,
                )
                for r in results:
                    r["knowledge_base_id"] = kb_id
                    all_results.append(r)
            except Exception as e:
                logger.warning(f"知识库 {kb_id} 检索失败: {e}")

        # 按分数排序并取top_k
        all_results.sort(key=lambda x: x.get("score", 0), reverse=True)
        return all_results[:top_k]

    def delete_index(cls, knowledge_base_id: str) -> Dict[str, Any]:
        """删除知识库索引"""
        result = vector_store.delete_collection(knowledge_base_id)
        return {
            "knowledge_base_id": knowledge_base_id,
            "collection_name": result.get("collection_name", ""),
            "status": result.get("status", "unknown"),
        }

    @classmethod
    def delete_document_vectors(cls, knowledge_base_id: str, source: str) -> Dict[str, Any]:
        """删除文档向量"""
        result = vector_store.delete_by_source(knowledge_base_id, source)
        return {
            "knowledge_base_id": knowledge_base_id,
            "source": source,
            "deleted_count": result.get("deleted_count", 0),
            "status": result.get("status", "unknown"),
        }

    @classmethod
    def get_embeddings(cls, texts: List[str]) -> Tuple[List[List[float]], int]:
        """文本向量化"""
        embeddings = vector_store._encode_texts(texts)
        dimension = len(embeddings[0]) if embeddings else 0
        return embeddings, dimension

rag_service = RAGService()


__all__ = ["RAGService", "rag_service", "SUPPORTED_EXTENSIONS"]