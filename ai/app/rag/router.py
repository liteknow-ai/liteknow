"""
RAG 路由模块 - 知识库相关 REST API 接口

职责：
- 接收外部请求
- 参数合法性校验
- 统一异常捕获
- 标准化结果返回
- 仅做接口转发，不处理业务逻辑

数据流:
上传文档 → ChunkOrchestrator五层处理 → 向量化 → 存入向量库 → 检索 → LLM生成 → 返回答案
"""

import os
import json
import uuid
import asyncio
import tempfile
from typing import List, Optional
from fastapi import APIRouter, UploadFile, File, Form, HTTPException, BackgroundTasks, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
import httpx

from loguru import logger
from app.auth import sign_request
from app.rag.service import rag_service, SUPPORTED_EXTENSIONS


router = APIRouter()

# 异步解析结果缓存: task_id -> {"file_path": str, "total": int, "cleaned": bool}
_async_results: dict = {}  # type: ignore
# 异步任务引用池: 防止 asyncio.create_task 被 GC
_async_tasks: dict = {}  # type: ignore


# ==================== Pydantic模型定义 ====================


class ParseResponse(BaseModel):
    """文档解析响应"""
    file_name: str = Field(..., description="文件名")
    file_type: str = Field(..., description="文件类型")
    text_length: int = Field(..., description="文本长度")
    chunks: List[dict] = Field(default_factory=list, description="分块结果")


class IndexRequest(BaseModel):
    """创建/更新索引请求"""
    knowledge_base_id: str = Field(..., min_length=1, max_length=100, description="知识库ID")
    chunks: List[dict] = Field(..., description="分块数据列表")
    source: str = Field(default="unknown", description="数据来源标识")


class IndexResponse(BaseModel):
    """创建/更新索引响应"""
    knowledge_base_id: str
    collection_name: str
    inserted_count: int
    status: str


class SearchRequest(BaseModel):
    """语义检索请求"""
    knowledge_base_id: str = Field(..., min_length=1, description="知识库ID")
    query: str = Field(..., min_length=1, description="查询文本")
    top_k: int = Field(default=5, ge=1, le=50, description="返回结果数量")
    similarity_threshold: float = Field(default=-1.0, ge=-1.0, le=1.0, description="相似度阈值")
    search_mode: str = Field(default="hybrid", description="检索模式: semantic/hybrid")
    enable_reranker: bool = Field(default=False, description="是否启用重排序")


class SearchResult(BaseModel):
    """单个检索结果"""
    content: str
    chunk_index: int
    score: float
    rerank_score: Optional[float] = Field(default=None, description="重排序分数")
    metadata: dict


class SearchResponse(BaseModel):
    """语义检索响应"""
    knowledge_base_id: str
    query: str
    results: List[SearchResult]
    total: int


class DeleteIndexResponse(BaseModel):
    """删除索引响应"""
    knowledge_base_id: str
    collection_name: str
    status: str


class EvaluateRequest(BaseModel):
    """效果评测请求"""
    input: str = Field(..., description="输入文本")
    output: str = Field(..., description="模型输出文本")


class EvaluateResponse(BaseModel):
    """效果评测响应"""
    accuracy_score: int
    logic_score: int
    format_score: int
    professional_score: int
    conciseness_score: int
    total_score: int
    suggestions: List[str] = Field(default_factory=list)


class EmbeddingRequest(BaseModel):
    """向量化请求"""
    texts: List[str] = Field(..., min_length=1, description="待向量化的文本列表")


class EmbeddingResponse(BaseModel):
    """向量化响应"""
    embeddings: List[List[float]]
    dimension: int


class StructuredChunkRequest(BaseModel):
    """结构化文档分块请求"""
    file_path: str = Field(..., min_length=1, description="文档文件路径")
    base_metadata: Optional[dict] = Field(default=None, description="基础元数据")


# ==================== 接口实现 ====================


@router.post("/parse", response_model=ParseResponse, summary="文档解析分块")
async def parse_document(file: UploadFile = File(...)):
    """文档解析分块接口"""
    content = await file.read()

    # 参数校验
    try:
        file_ext, temp_file_id = rag_service.validate_file(file.filename, len(content))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    # 保存临时文件
    temp_file_path = rag_service.save_temp_file(content, file_ext, temp_file_id)

    try:
        # 调用服务层
        result = rag_service.parse_document(
            file_path=temp_file_path,
            filename=file.filename,
            document_id=temp_file_id,
        )

        return ParseResponse(
            file_name=file.filename,
            file_type=file_ext,
            text_length=result["text_length"],
            chunks=result["chunks"],
        )

    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"文档解析异常: {e}")
        raise HTTPException(status_code=500, detail=f"文档解析失败: {str(e)}")
    finally:
        rag_service.cleanup_temp_file(temp_file_path)


@router.post("/parse-with-tables", summary="文档解析分块（含表格结构）")
async def parse_document_with_tables(
    file: UploadFile = File(...),
    document_id: Optional[str] = Form(None),
    document_name: Optional[str] = Form(None),
    knowledge_base_id: Optional[str] = Form(None),
):
    """文档解析分块接口（含表格结构）"""
    content = await file.read()

    # 优先使用传入的document_name（原始文档名），fallback到上传文件名（可能是临时UUID名）
    original_filename = document_name or file.filename

    # 参数校验
    try:
        file_ext, temp_file_id = rag_service.validate_file(original_filename, len(content))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    # 保存临时文件
    temp_file_path = rag_service.save_temp_file(content, file_ext, temp_file_id)

    try:
        # 调用服务层 - 使用原始文档名
        result = rag_service.parse_document(
            file_path=temp_file_path,
            filename=original_filename,
            document_id=temp_file_id,
            document_id_int=int(document_id) if document_id else 0,
            knowledge_base_id=knowledge_base_id or "",
        )

        return {
            "file_name": original_filename,
            "file_type": file_ext,
            "text_length": result["text_length"],
            "chunks": result["chunks"],
            "total": result["total"],
            "title_level_distribution": result["title_level_distribution"],
            "chunk_strategy_used": "new_architecture_auto",
        }

    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"文档解析异常: {e}")
        raise HTTPException(status_code=500, detail=f"文档解析失败: {str(e)}")
    finally:
        rag_service.cleanup_temp_file(temp_file_path)


@router.post("/parse-with-tables-async", summary="异步解析分档（回调模式，适用于大文档）")
async def parse_document_with_tables_async(
    file: UploadFile = File(...),
    callback_url: str = Form(..., description="回调地址，用于接收进度和结果"),
    task_id: str = Form(..., description="任务ID（由调用方生成，回调中透传）"),
    document_id: Optional[str] = Form(None),
    document_name: Optional[str] = Form(None),
    knowledge_base_id: Optional[str] = Form(None),
):
    """异步解析文档——接受后立即返回，处理完成后回调通知

    - 适用于大文档解析，避免 HTTP 长连接超时
    - task_id 由调用方生成，用于关联回调
    - 回调数据格式: {"task_id": str, "progress": int, "message": str}
    - 进度回调(progress<100) + 完成通知(progress=100, total=N)
    - 分块数据通过 GET /api/rag/parse-result/{task_id}?offset=0&limit=1000 分批拉取
    """
    content = await file.read()
    original_filename = document_name or file.filename

    try:
        file_ext, temp_file_id = rag_service.validate_file(original_filename, len(content))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    temp_file_path = rag_service.save_temp_file(content, file_ext, temp_file_id)

    # 在后台线程中执行解析（parse_document 是同步阻塞操作）
    async def run_parse_and_callback():
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                # 发送初始进度
                await _send_callback(client, callback_url, task_id, 5, "任务已接受，开始解析")

                def progress_callback(current: int, total: int, message: str):
                    """同步 progress_callback -> 通过 asyncio.run_coroutine_threadsafe 发回调"""
                    try:
                        pct = int(current / total * 100) if total > 0 else 0
                        loop = asyncio.get_event_loop()
                        if loop.is_running():
                            asyncio.run_coroutine_threadsafe(
                                _send_callback(client, callback_url, task_id, pct, message),
                                loop,
                            )
                    except Exception:
                        pass

                # 同步阻塞解析（在 ThreadPoolExecutor 中运行）
                loop = asyncio.get_running_loop()
                result = await loop.run_in_executor(
                    None,
                    lambda: rag_service.parse_document(
                        file_path=temp_file_path,
                        filename=original_filename,
                        document_id=temp_file_id,
                        document_id_int=int(document_id) if document_id else 0,
                        knowledge_base_id=knowledge_base_id or "",
                        progress_callback=progress_callback,
                    ),
                )

                chunks = result.get("chunks", [])
                total = len(chunks)

                # 将分块写入临时 JSONL 文件（每行一个 chunk，避免大 JSON 解析）
                import tempfile as tf_mod
                result_dir = os.path.join(tempfile.gettempdir(), "liteknow_async_results")
                os.makedirs(result_dir, exist_ok=True)
                result_file = os.path.join(result_dir, f"{task_id}.jsonl")
                with open(result_file, 'w', encoding='utf-8') as f:
                    for chunk in chunks:
                        f.write(json.dumps(chunk, ensure_ascii=False) + '\n')

                # 注册结果缓存（不含 chunks 内容，只含元数据）
                _async_results[task_id] = {
                    "file_path": result_file,
                    "total": total,
                    "cleaned": False,
                }

                logger.info(f"[AsyncParse] 解析完成 task_id={task_id}, total={total}, result_file={result_file}")

                logger.info(f"[AsyncParse] 准备发送最终回调 task_id={task_id}, callback_url={callback_url}")

                # 发送最终成功结果（不含 chunks，Java 通过 GET /parse-result/{task_id} 分批拉取）
                await _send_callback(client, callback_url, task_id, 100,
                                     f"解析完成，共 {total} 个分块", result={
                                         "task_id": task_id,
                                         "total": total,
                                     })

                logger.info(f"[AsyncParse] 最终回调发送完成 task_id={task_id}")

        except Exception as e:
            logger.error(f"[AsyncParse] 任务失败 task_id={task_id}: {e}")
            import traceback
            logger.error(traceback.format_exc())
            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    await _send_callback(client, callback_url, task_id, 100, f"解析失败: {str(e)}", error=str(e))
            except Exception:
                logger.error(f"[AsyncParse] 回调发送失败 task_id={task_id}")
        finally:
            rag_service.cleanup_temp_file(temp_file_path)

    # 创建后台任务并保留引用（防止被 GC）
    task = asyncio.create_task(run_parse_and_callback())
    _async_tasks[task_id] = task
    task.add_done_callback(lambda t: _async_tasks.pop(task_id, None))

    return {"task_id": task_id, "status": "accepted"}


async def _send_callback(
    client: httpx.AsyncClient,
    url: str,
    task_id: str,
    progress: int,
    message: str,
    result: dict = None,
    error: str = None,
):
    """发送回调到 Java 服务（带 AK/SK 签名）"""
    payload = {
        "task_id": task_id,
        "progress": progress,
        "message": message,
    }
    if result is not None:
        payload["result"] = result
    if error is not None:
        payload["error"] = error

    # 手动序列化 JSON 用于发送请求体
    from urllib.parse import urlparse
    path = urlparse(url).path
    body_bytes = json.dumps(payload, ensure_ascii=False).encode('utf-8')
    sign_headers = sign_request("POST", path)

    try:
        resp = await client.post(
            url,
            content=body_bytes,
            headers={**sign_headers, "Content-Type": "application/json"},
            timeout=10.0,
        )
        if not resp.is_success:
            raise RuntimeError(f"HTTP {resp.status_code}")
        logger.info(f"[AsyncParse] 回调发送成功 task_id={task_id} progress={progress}, url={url}")
    except Exception as e:
        logger.error(f"[AsyncParse] 回调发送失败 task_id={task_id} progress={progress}, url={url}: {e}")


@router.get("/parse-result/{task_id}", summary="分批拉取异步解析结果")
async def get_parse_result(
    task_id: str,
    offset: int = Query(0, ge=0, description="起始偏移"),
    limit: int = Query(1000, ge=1, le=5000, description="拉取数量"),
):
    """分批拉取异步解析的分块结果

    Java 端在收到解析完成回调后，通过此接口分批拉取 chunks。
    """
    result_meta = _async_results.get(task_id)
    if result_meta is None:
        # 尝试从文件恢复（进程重启后缓存丢失）
        result_dir = os.path.join(tempfile.gettempdir(), "liteknow_async_results")
        result_file = os.path.join(result_dir, f"{task_id}.jsonl")
        if os.path.exists(result_file):
            total = _count_jsonl_lines(result_file)
            _async_results[task_id] = {
                "file_path": result_file,
                "total": total,
                "cleaned": False,
            }
            result_meta = _async_results[task_id]
        else:
            raise HTTPException(status_code=404, detail=f"解析结果不存在或已清理: {task_id}")

    result_file = result_meta["file_path"]
    if not os.path.exists(result_file):
        _async_results.pop(task_id, None)
        raise HTTPException(status_code=404, detail=f"解析结果文件已丢失: {task_id}")

    total = result_meta["total"]
    chunks = []

    with open(result_file, 'r', encoding='utf-8') as f:
        for line_idx, line in enumerate(f):
            if line_idx < offset:
                continue
            if line_idx >= offset + limit:
                break
            line = line.strip()
            if line:
                chunks.append(json.loads(line))

    return {
        "task_id": task_id,
        "total": total,
        "offset": offset,
        "limit": limit,
        "returned": len(chunks),
        "has_more": (offset + limit) < total,
        "chunks": chunks,
    }


@router.delete("/parse-result/{task_id}", summary="清理异步解析结果")
async def cleanup_parse_result(task_id: str):
    """清理异步解析的临时文件"""
    result_meta = _async_results.pop(task_id, None)
    if result_meta:
        file_path = result_meta.get("file_path")
        if file_path and os.path.exists(file_path):
            try:
                os.unlink(file_path)
                logger.info(f"[AsyncParse] 清理结果文件: {file_path}")
            except Exception as e:
                logger.warning(f"[AsyncParse] 清理结果文件失败: {e}")
    return {"task_id": task_id, "status": "cleaned"}


def _count_jsonl_lines(file_path: str) -> int:
    """快速统计 JSONL 行数"""
    count = 0
    with open(file_path, 'r', encoding='utf-8') as f:
        for _ in f:
            count += 1
    return count


@router.post("/chunk-structured", summary="结构化文档分块（文件路径）")
async def chunk_structured_document(request: StructuredChunkRequest):
    """结构化文档分块接口"""
    # 参数校验
    if not os.path.exists(request.file_path):
        raise HTTPException(status_code=404, detail=f"文件不存在: {request.file_path}")

    file_ext = os.path.splitext(request.file_path)[1].lower()
    if file_ext not in SUPPORTED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"不支持的文件类型: {file_ext}")

    try:
        # 调用服务层
        base_metadata = request.base_metadata or {}
        base_metadata.setdefault("document_name", os.path.basename(request.file_path))

        result = rag_service.parse_document(
            file_path=request.file_path,
            filename=os.path.basename(request.file_path),
            document_id=base_metadata.get("document_id", request.file_path),
            document_id_int=base_metadata.get("document_id_int", 0),
            knowledge_base_id=base_metadata.get("knowledge_base_id", ""),
        )

        return {
            "chunks": result["chunks"],
            "total": result["total"],
            "document_type": file_ext,
            "config_used": {"chunkStrategy": "new_architecture_auto"},
        }

    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"结构化分块失败: {e}")
        raise HTTPException(status_code=500, detail=f"分块失败: {str(e)}")


@router.post("/index", response_model=IndexResponse, summary="创建/更新索引")
async def create_or_update_index(request: IndexRequest):
    """创建/更新知识库索引接口"""
    # 调试日志：打印请求详情
    logger.info(f"[RAG Router] /index 请求详情:")
    logger.info(f"  - knowledge_base_id: {request.knowledge_base_id}")
    logger.info(f"  - chunks 数量: {len(request.chunks)}")
    logger.info(f"  - source: {request.source}")
    if request.chunks:
        # 打印第一个chunk的结构
        logger.info(f"  - 第一个chunk结构: {request.chunks[0].keys()}")
        # 打印chunk_id和content长度
        for i, chunk in enumerate(request.chunks[:3]):
            logger.info(f"  - chunk[{i}]: chunk_id={chunk.get('chunk_id', 'N/A')}, "
                       f"content长度={len(chunk.get('content', ''))}, "
                       f"title={chunk.get('metadata', {}).get('title', 'N/A')[:20]}")

    try:
        # 调用服务层
        result = rag_service.create_index(
            knowledge_base_id=request.knowledge_base_id,
            chunks=request.chunks,
            source=request.source,
        )

        return IndexResponse(
            knowledge_base_id=result["knowledge_base_id"],
            collection_name=result["collection_name"],
            inserted_count=result["inserted_count"],
            status=result["status"],
        )

    except ValueError as e:
        logger.error(f"[RAG Router] /index 参数校验失败: {e}")
        logger.error(f"  - request.dict(): {request.dict()}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"[RAG Router] 创建索引异常: {type(e).__name__}: {e}")
        import traceback
        logger.error(traceback.format_exc())
        raise HTTPException(status_code=500, detail=f"索引操作失败: {str(e)}")


@router.post("/search", response_model=SearchResponse, summary="语义检索")
async def search_knowledge(request: SearchRequest):
    """语义检索接口"""
    try:
        # 调用服务层
        results = rag_service.search(
            knowledge_base_id=request.knowledge_base_id,
            query=request.query,
            top_k=request.top_k,
            similarity_threshold=request.similarity_threshold,
            search_mode=request.search_mode,
            enable_reranker=request.enable_reranker,
        )

        search_results = [
            SearchResult(
                content=r.get("content", ""),
                chunk_index=r.get("chunk_index", 0),
                score=r.get("score", 0.0),
                rerank_score=r.get("rerank_score"),
                metadata=r.get("metadata", {}),
            )
            for r in results
        ]

        return SearchResponse(
            knowledge_base_id=request.knowledge_base_id,
            query=request.query,
            results=search_results,
            total=len(search_results),
        )

    except Exception as e:
        logger.error(f"语义检索失败: {e}")
        raise HTTPException(status_code=500, detail=f"检索失败: {str(e)}")



@router.post("/embedding", response_model=EmbeddingResponse, summary="文本向量化")
async def embed_texts(request: EmbeddingRequest):
    """文本向量化接口"""
    try:
        logger.debug(f"文本向量化,请求内容:{request.texts}")
        # 调用服务层
        embeddings, dimension = rag_service.get_embeddings(request.texts)

        return EmbeddingResponse(
            embeddings=embeddings,
            dimension=dimension,
        )

    except Exception as e:
        logger.error(f"向量化失败: {e}")
        raise HTTPException(status_code=500, detail=f"向量化失败: {str(e)}")




@router.delete("/index/{knowledge_base_id}", response_model=DeleteIndexResponse, summary="删除知识库索引")
async def delete_index(knowledge_base_id: str):
    """删除知识库索引接口"""
    if not knowledge_base_id:
        raise HTTPException(status_code=400, detail="知识库ID不能为空")

    try:
        # 调用服务层
        result = rag_service.delete_index(knowledge_base_id)

        return DeleteIndexResponse(
            knowledge_base_id=result["knowledge_base_id"],
            collection_name=result["collection_name"],
            status=result["status"],
        )

    except Exception as e:
        logger.error(f"删除索引失败: {e}")
        raise HTTPException(status_code=500, detail=f"删除失败: {str(e)}")


@router.delete("/index/{knowledge_base_id}/documents/{source}", summary="删除文档向量")
async def delete_source_vectors(knowledge_base_id: str, source: str):
    """删除指定文档的所有向量"""
    if not knowledge_base_id:
        raise HTTPException(status_code=400, detail="知识库ID不能为空")
    if not source:
        raise HTTPException(status_code=400, detail="来源标识不能为空")

    try:
        # 调用服务层
        result = rag_service.delete_document_vectors(knowledge_base_id, source)

        return {
            "knowledge_base_id": result["knowledge_base_id"],
            "source": result["source"],
            "deleted_count": result["deleted_count"],
            "status": result["status"],
        }

    except Exception as e:
        logger.error(f"删除文档向量失败: {e}")
        raise HTTPException(status_code=500, detail=f"删除失败: {str(e)}")