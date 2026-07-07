import os
import sys
import time

from loguru import logger

# ── 统一日志格式（在一切 import 之前，确保全局一致）──
logger.remove()
logger.add(
    sys.stdout,
    level="INFO",
    format="[{time:YYYY-MM-DD HH:mm:ss}] {level} {name}:{function}:{line} - {message}",
)

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

from app.settings import settings
from app.rag.router import router as rag_router
from app.finetune.router import router as finetune_router
from app.models.router import router as model_router
from app.rag.vector_store import vector_store  # 预加载embedding模型


@asynccontextmanager
async def lifespan(app: FastAPI):
    """应用生命周期管理 - 启动和关闭时的操作"""
    # 启动时：尝试自动加载默认模型
    logger.info(f"=== {settings.APP_NAME} v{settings.APP_VERSION} 启动 ===")
    logger.info(f"配置: DEBUG={settings.DEBUG}, HOST={settings.HOST}, PORT={settings.PORT}")

    # 确保必要目录存在
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    os.makedirs(settings.MODEL_BASE_PATH, exist_ok=True)
    os.makedirs(settings.FINETUNE_OUTPUT_DIR, exist_ok=True)

    # 预加载 Embedding 模型 (后台加载，不阻塞启动)
    logger.info("后台预加载 Embedding 模型...")
    import threading
    import os as _os
    _os.environ["HF_HUB_DOWNLOAD_TIMEOUT"] = "5"

    def _load_embedding_model():
        try:
            vector_store._init_if_needed()
            if hasattr(vector_store._instance, '_get_embedding_model'):
                vector_store._instance._get_embedding_model()
                dim = getattr(vector_store._instance, '_embedding_dim', 'unknown')
                logger.info(f"Embedding 模型加载完成, 维度={dim}")
            else:
                logger.info("向量存储实例未实现 _get_embedding_model, 跳过预加载")
        except Exception as e:
            logger.warning(f"Embedding 模型预加载失败(后台): {e}")

    threading.Thread(target=_load_embedding_model, daemon=True).start()

    logger.info("LLM 推理已迁移至 Java Spring AI ChatModel，Python 端不再加载推理引擎")

    yield


app = FastAPI(
    title="AiLite AI Service",
    description="AiLite AI推理服务 - RAG知识库、模型微调、模型管理",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# HTTP 请求日志中间件：记录方法、URL、耗时、状态码
@app.middleware("http")
async def log_requests(request: Request, call_next):
    start_time = time.time()
    response = await call_next(request)
    duration_ms = (time.time() - start_time) * 1000

    # 跳过健康检查等噪音请求
    if request.url.path not in ("/health", "/favicon.ico"):
        qs = str(request.query_params) if request.query_params else ""
        full_path = f"{request.url.path}?{qs}" if qs else request.url.path
        client_host = request.client.host if request.client else "-"
        logger.info("[%s] %s -> %s (%dms) client=%s",
                     request.method, full_path, response.status_code,
                     int(duration_ms), client_host)

    return response


# 注册路由
app.include_router(rag_router, prefix="/api/rag", tags=["RAG"])
app.include_router(finetune_router, prefix="/api/finetune", tags=["微调"])
app.include_router(model_router, prefix="/api/models", tags=["模型管理"])


@app.get("/health")
async def health_check():
    return {"status": "healthy", "service": "ailite-ai-service", "version": settings.APP_VERSION}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host=settings.HOST, port=settings.PORT, reload=True)