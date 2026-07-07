"""模型管理路由 - 模型加载/卸载/状态查询接口"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any

from loguru import logger
from app.settings import settings
from app.models.model_manager import model_manager
from app.models.hardware_detector import detect_hardware, format_hardware_summary
import threading


router = APIRouter()


# ==================== Pydantic模型定义 ====================


class RegisteredModelInfo(BaseModel):
    """注册模型信息"""
    id: str
    name: str
    hf_id: str
    model_type: str
    size: str
    context_length: int
    vram_requirement: Dict[str, str]
    description: str
    recommended_for: List[str]
    is_local: bool


class RegisteredModelsResponse(BaseModel):
    """注册模型列表响应"""
    models: List[RegisteredModelInfo]
    total: int


class ModelInfo(BaseModel):
    """模型信息"""
    name: str
    path: str
    model_type: str = "unknown"
    architectures: List[str] = []
    vocab_size: int = 0
    num_hidden_layers: int = 0


class ModelListResponse(BaseModel):
    """模型列表响应"""
    models: List[ModelInfo]
    total: int


class ModelLoadRequest(BaseModel):
    """加载模型请求"""
    model_path: str = Field(..., description="模型路径")
    adapter_path: Optional[str] = Field(None, description="可选的LoRA adapter路径")


class ModelLoadResponse(BaseModel):
    """加载模型响应"""
    status: str
    model_path: str
    current_adapter: Optional[str] = None
    available_adapters: List[str] = []
    device: str


class ModelStatusResponse(BaseModel):
    """模型状态响应"""
    status: str
    model_path: Optional[str] = None
    current_adapter: Optional[str] = None
    available_adapters: List[str] = []
    device: str


class ModelUnloadResponse(BaseModel):
    """卸载模型响应"""
    status: str
    message: str


class ModelTestRequest(BaseModel):
    """模型连接测试请求"""
    type: str = Field(..., description="模型类型: api / local")
    provider: str = Field("", description="提供商")
    apiEndpoint: Optional[str] = Field(None, description="API 端点")
    apiKey: Optional[str] = Field(None, description="API 密钥")
    modelName: Optional[str] = Field(None, description="模型标识")
    modelPath: Optional[str] = Field(None, description="本地模型路径")


class AdapterSwitchRequest(BaseModel):
    """切换adapter请求"""
    adapter_name: str = Field(..., description="adapter名称")


class AdapterSwitchResponse(BaseModel):
    """切换adapter响应"""
    status: str
    current_adapter: Optional[str] = None


class AdapterUnloadResponse(BaseModel):
    """卸载adapter响应"""
    status: str
    message: str
    current_adapter: Optional[str] = None


# ==================== 接口实现 ====================


@router.get("/list", response_model=ModelListResponse, summary="列出可用模型")
async def list_models():
    """列出可用模型

    在MODEL_BASE_PATH目录下搜索所有可用的模型。
    """
    try:
        models_info = model_manager.list_available_models()
        models = [
            ModelInfo(
                name=m.get("name", ""),
                path=m.get("path", ""),
                model_type=m.get("model_type", "unknown"),
                architectures=m.get("architectures", []),
                vocab_size=m.get("vocab_size", 0),
                num_hidden_layers=m.get("num_hidden_layers", 0),
            )
            for m in models_info
        ]
        return ModelListResponse(models=models, total=len(models))
    except Exception as e:
        logger.error(f"列出模型失败: {e}")
        raise HTTPException(status_code=500, detail=f"列出模型失败: {str(e)}")


@router.post("/load", response_model=ModelLoadResponse, summary="加载模型")
async def load_model(request: ModelLoadRequest):
    """加载指定模型

    加载模型到内存，支持可选的LoRA adapter。
    """
    try:
        result = model_manager.load_model(
            model_path=request.model_path,
            adapter_path=request.adapter_path,
        )
        return ModelLoadResponse(
            status=result.get("status", "unknown"),
            model_path=result.get("model_path", request.model_path),
            current_adapter=result.get("current_adapter"),
            available_adapters=result.get("available_adapters", []),
            device=result.get("device", ""),
        )
    except Exception as e:
        logger.error(f"加载模型失败: {e}")
        raise HTTPException(status_code=500, detail=f"加载模型失败: {str(e)}")


@router.get("/status", response_model=ModelStatusResponse, summary="当前模型状态")
async def get_model_status():
    """获取当前模型状态

    返回当前加载的模型信息、adapter信息等。
    """
    status_info = model_manager.get_status()
    return ModelStatusResponse(
        status=status_info.get("status", "idle"),
        model_path=status_info.get("model_path"),
        current_adapter=status_info.get("current_adapter"),
        available_adapters=status_info.get("available_adapters", []),
        device=status_info.get("device", ""),
    )


@router.post("/unload", response_model=ModelUnloadResponse, summary="卸载模型")
async def unload_model():
    """卸载当前模型

    释放模型占用的内存资源。
    """
    try:
        result = model_manager.unload_model()
        return ModelUnloadResponse(
            status=result.get("status", "idle"),
            message=result.get("message", "模型已卸载"),
        )
    except Exception as e:
        logger.error(f"卸载模型失败: {e}")
        raise HTTPException(status_code=500, detail=f"卸载模型失败: {str(e)}")


@router.post("/adapter/switch", response_model=AdapterSwitchResponse, summary="切换LoRA adapter")
async def switch_adapter(request: AdapterSwitchRequest):
    """切换LoRA adapter

    在已加载的基座模型上切换不同的LoRA adapter。
    """
    try:
        result = model_manager.switch_adapter(request.adapter_name)
        return AdapterSwitchResponse(
            status=result.get("status", "unknown"),
            current_adapter=result.get("current_adapter"),
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        logger.error(f"切换adapter失败: {e}")
        raise HTTPException(status_code=500, detail=f"切换adapter失败: {str(e)}")


@router.post("/adapter/unload", response_model=AdapterUnloadResponse, summary="卸载LoRA adapter")
async def unload_adapter():
    """卸载当前LoRA adapter

    恢复为基座模型，不改变基座模型的加载状态。
    """
    try:
        result = model_manager.unload_adapter()
        return AdapterUnloadResponse(
            status=result.get("status", "unknown"),
            message=result.get("message", ""),
            current_adapter=result.get("current_adapter"),
        )
    except Exception as e:
        logger.error(f"卸载adapter失败: {e}")
        raise HTTPException(status_code=500, detail=f"卸载adapter失败: {str(e)}")


# ==================== 新增接口：注册模型管理 ====================


@router.get("/registered", response_model=RegisteredModelsResponse, summary="列出注册模型")
async def list_registered_models():
    """列出注册表中的模型

    返回常用开源模型列表，包含详细配置信息和GPU需求。
    """
    try:
        models_info = model_manager.get_registered_models()
        models = [
            RegisteredModelInfo(
                id=m["id"],
                name=m["name"],
                hf_id=m["hf_id"],
                model_type=m["model_type"],
                size=m["size"],
                context_length=m["context_length"],
                vram_requirement=m["vram_requirement"],
                description=m["description"],
                recommended_for=m["recommended_for"],
                is_local=m["is_local"],
            )
            for m in models_info
        ]
        return RegisteredModelsResponse(models=models, total=len(models))
    except Exception as e:
        logger.error(f"列出注册模型失败: {e}")
        raise HTTPException(status_code=500, detail=f"列出注册模型失败: {str(e)}")


@router.get("/registered/{model_id}", summary="获取注册模型详情")
async def get_registered_model(model_id: str):
    """获取指定注册模型的详细信息

    Args:
        model_id: 模型ID (如 qwen2.5-7b-ollama)

    Returns:
        模型配置信息
    """
    config = model_manager.get_model_config(model_id)
    if not config:
        raise HTTPException(status_code=404, detail=f"模型 '{model_id}' 未注册")

    is_local = model_manager._check_model_local(model_id)
    local_path = model_manager.get_local_model_path(model_id)

    return {
        "id": model_id,
        "name": config["name"],
        "hf_id": config["hf_id"],
        "model_type": config["model_type"],
        "size": config["size"],
        "context_length": config["context_length"],
        "vram_requirement": config["vram_requirement"],
        "description": config["description"],
        "recommended_for": config["recommended_for"],
        "is_local": is_local,
        "local_path": local_path,
    }


class LoadRegisteredModelRequest(BaseModel):
    """加载注册模型请求"""
    model_id: str = Field(..., description="模型ID (如 qwen2.5-7b)")
    adapter_path: Optional[str] = Field(None, description="可选的LoRA adapter路径")


@router.post("/load_registered", summary="加载注册模型")
async def load_registered_model(request: LoadRegisteredModelRequest):
    """通过模型ID加载模型

    根据注册的模型ID加载对应的本地模型。
    如果模型未下载到本地，返回错误提示。

    Args:
        request: 包含model_id的请求体

    Returns:
        加载结果
    """
    local_path = model_manager.get_local_model_path(request.model_id)
    if not local_path:
        config = model_manager.get_model_config(request.model_id)
        if config:
            raise HTTPException(
                status_code=404,
                detail=f"模型 '{request.model_id}' 未下载到本地，请先下载模型到 {settings.MODEL_BASE_PATH}",
            )
        else:
            raise HTTPException(status_code=404, detail=f"模型 '{request.model_id}' 未注册")

    try:
        result = model_manager.load_model(
            model_path=local_path,
            adapter_path=request.adapter_path,
        )
        return {
            "success": True,
            "model_id": request.model_id,
            "model_path": result.get("model_path"),
            "status": result.get("status"),
            "current_adapter": result.get("current_adapter"),
        }
    except Exception as e:
        logger.error(f"加载注册模型失败: {e}")
        raise HTTPException(status_code=500, detail=f"加载模型失败: {str(e)}")


# ==================== 模型连接测试 ====================


@router.post("/test", summary="测试模型连接")
async def test_model_connection(request: ModelTestRequest):
    """测试模型连接是否可用

    根据模型类型执行不同的测试策略:
    - API 模型: 调用 OpenAI 兼容接口验证 API Key 和 Endpoint
    - Ollama: 检查 Ollama 服务状态和模型是否存在
    - vLLM: 检查 vLLM 依赖和模型路径
    - Transformers: 检查本地模型路径是否存在
    """
    # 立即打印请求入口日志（在 LLM 调用之前输出）
    safe_key = (request.apiKey or "")[:8] + "..." if request.apiKey else "None"
    logger.info("[test] ▶ 收到模型连接测试请求: type={}, provider={}, modelName={}, endpoint={}, apiKey={}",
                request.type, request.provider, request.modelName, request.apiEndpoint, safe_key)

    try:
        if request.type == "api":
            result = _test_api_model(request)
        elif request.type == "local":
            result = _test_local_model(request)
        else:
            result = {"success": False, "message": f"未知模型类型: {request.type}"}

        logger.info("[test] ====== 模型连接测试结束 ====== success={}, message={}",
                    result.get("success"), result.get("message"))
        return result
    except Exception as e:
        logger.error("[test] 模型连接测试异常: {}", e, exc_info=True)
        return {"success": False, "message": f"测试异常: {str(e)}"}


def _test_api_model(request: ModelTestRequest) -> Dict[str, Any]:
    """测试 API 模型连接 - 发送轻量请求验证 API Key 和 Endpoint"""
    if not request.apiKey:
        logger.warning("[test_api] API Key 为空")
        return {"success": False, "message": "API Key 为空"}
    if not request.apiEndpoint:
        logger.warning("[test_api] API Endpoint 为空")
        return {"success": False, "message": "API Endpoint 为空"}
    if not request.modelName:
        logger.warning("[test_api] 模型标识为空")
        return {"success": False, "message": "模型标识为空"}

    try:
        from openai import OpenAI

        safe_endpoint = request.apiEndpoint.rstrip("/")
        logger.info("[test_api] 创建 OpenAI 客户端: base_url={}, model={}, timeout=10s",
                    safe_endpoint, request.modelName)

        client = OpenAI(
            api_key=request.apiKey,
            base_url=safe_endpoint,
            timeout=10,
        )

        # 构造请求参数
        req_messages = [{"role": "user", "content": "hi"}]
        req_kwargs = {
            "model": request.modelName,
            "messages": req_messages,
            "max_tokens": 1,
            "temperature": 0.1,
            "stream": False,
            "timeout": 10,
        }
        logger.info("[test_api] >>> 发送 LLM 请求: model={}, max_tokens=1, temperature=0.1",
                    request.modelName)
        logger.debug("[test_api] >>> 完整请求: {}", req_kwargs)

        # 发送轻量 chat 请求验证连接
        resp = client.chat.completions.create(**req_kwargs)

        logger.info("[test_api] <<< LLM 响应接收完成")
        logger.info("[test_api] <<< response.id={}, response.model={}, response.usage={}",
                    resp.id, resp.model, resp.usage)

        if resp and resp.choices:
            choice = resp.choices[0]
            logger.info("[test_api] <<< choice[0]: finish_reason={}, content={!r}",
                        choice.finish_reason, choice.message.content)
            return {
                "success": True,
                "message": f"连接成功 (模型: {request.modelName})",
                "data": {
                    "model": request.modelName,
                    "provider": request.provider,
                    "api_base": request.apiEndpoint,
                },
            }
        else:
            logger.warning("[test_api] <<< API 返回空 choices: resp={}", resp)
            return {"success": False, "message": "API 返回异常，请检查配置"}

    except ImportError:
        logger.error("[test_api] openai 库未安装")
        return {"success": False, "message": "openai 库未安装，请执行: pip install openai"}
    except Exception as e:
        error_msg = str(e)
        logger.error("[test_api] <<< LLM 请求异常: {}", error_msg, exc_info=True)
        # 提取友好的错误信息
        if "401" in error_msg or "unauthorized" in error_msg.lower() or "invalid_api_key" in error_msg.lower():
            return {"success": False, "message": "API Key 无效或已过期"}
        elif "404" in error_msg:
            return {"success": False, "message": f"模型 '{request.modelName}' 不存在或 Endpoint 错误"}
        elif "timeout" in error_msg.lower() or "timed out" in error_msg.lower():
            return {"success": False, "message": "连接超时，请检查网络或 Endpoint 地址"}
        elif "connection" in error_msg.lower() and ("refused" in error_msg.lower() or "error" in error_msg.lower()):
            return {"success": False, "message": f"无法连接到 {request.apiEndpoint}，请检查 Endpoint 地址"}
        return {"success": False, "message": f"连接失败: {error_msg[:200]}"}


def _test_local_model(request: ModelTestRequest) -> Dict[str, Any]:
    """测试本地模型连接"""
    provider = (request.provider or "").lower()
    logger.info("[test_local] provider={}, modelName={}, modelPath={}",
                provider, request.modelName, request.modelPath)

    if "ollama" in provider:
        return _test_ollama_model(request)
    elif "vllm" in provider:
        return _test_vllm_model(request)
    else:
        return _test_transformers_model(request)


def _test_ollama_model(request: ModelTestRequest) -> Dict[str, Any]:
    """测试 Ollama 模型"""
    import httpx
    from app.settings import settings

    ollama_host = getattr(settings, "OLLAMA_HOST", None) or "http://localhost:11434"
    model_name = request.modelPath or request.modelName or ""

    logger.info("[test_ollama] Ollama host={}, model_name={}", ollama_host, model_name)

    # 1. 检查 Ollama 服务是否运行
    try:
        tags_url = ollama_host + "/api/tags"
        logger.info("[test_ollama] >>> 请求 Ollama tags: GET {}", tags_url)
        resp = httpx.get(tags_url, timeout=5)
        logger.info("[test_ollama] <<< Ollama tags 响应: status={}", resp.status_code)
        if resp.status_code != 200:
            logger.warning("[test_ollama] Ollama 服务异常: status={}, body={}", resp.status_code, resp.text[:500])
            return {"success": False, "message": f"Ollama 服务异常 (HTTP {resp.status_code})"}
    except httpx.ConnectError:
        logger.error("[test_ollama] 无法连接 Ollama 服务: {}", ollama_host)
        return {"success": False, "message": f"无法连接 Ollama 服务 ({ollama_host})，请确认 Ollama 已启动"}
    except Exception as e:
        logger.error("[test_ollama] Ollama 检测失败: {}", e, exc_info=True)
        return {"success": False, "message": f"Ollama 检测失败: {str(e)[:100]}"}

    # 2. 检查模型是否存在
    if not model_name:
        logger.info("[test_ollama] 未指定模型，仅确认 Ollama 服务运行正常")
        return {"success": True, "message": f"Ollama 服务运行正常 ({ollama_host})，未指定模型"}

    models_data = resp.json()
    models = [m.get("name", "") for m in models_data.get("models", [])]
    logger.info("[test_ollama] 已安装模型列表: {}", models)

    model_found = any(
        model_name in m or m in model_name
        or model_name.replace(":", "-") in m or m.replace(":", "-") in model_name
        for m in models
    )

    if model_found:
        logger.info("[test_ollama] 模型 '{}' 已就绪", model_name)
        return {
            "success": True,
            "message": f"Ollama 连接正常，模型 '{model_name}' 已就绪",
            "data": {"host": ollama_host, "model": model_name},
        }
    else:
        logger.warning("[test_ollama] 模型 '{}' 未下载 (可用模型: {})", model_name, models)
        return {
            "success": True,
            "message": f"Ollama 服务正常，但模型 '{model_name}' 未下载，请先在终端执行: ollama pull {model_name}",
            "data": {"host": ollama_host, "model": model_name, "not_downloaded": True},
        }


def _test_vllm_model(request: ModelTestRequest) -> Dict[str, Any]:
    """测试 vLLM 模型"""
    # 1. 检查 vLLM 是否安装
    try:
        import vllm as _
        logger.info("[test_vllm] vLLM 已安装, version={}", getattr(_, "__version__", "unknown"))
    except ImportError:
        logger.error("[test_vllm] vLLM 未安装")
        return {"success": False, "message": "vLLM 未安装，请执行: pip install vllm"}

    # 2. 检查模型路径
    model_path = request.modelPath or ""
    if not model_path:
        logger.info("[test_vllm] vLLM 已安装，未指定模型路径")
        return {"success": True, "message": "vLLM 已安装，未指定模型路径"}

    import os
    path_exists = os.path.exists(model_path)
    logger.info("[test_vllm] 检查模型路径: path={}, exists={}", model_path, path_exists)

    if not path_exists:
        return {"success": False, "message": f"模型路径不存在: {model_path}"}

    logger.info("[test_vllm] 模型路径存在: {}", model_path)
    return {"success": True, "message": f"vLLM 已安装，模型路径存在: {model_path}"}


def _test_transformers_model(request: ModelTestRequest) -> Dict[str, Any]:
    """测试 Transformers 本地模型"""
    model_path = request.modelPath or ""
    if not model_path:
        logger.warning("[test_transformers] 本地模型路径为空")
        return {"success": False, "message": "本地模型路径为空"}

    import os
    path_exists = os.path.exists(model_path)
    logger.info("[test_transformers] 检查模型路径: path={}, exists={}", model_path, path_exists)

    if not path_exists:
        return {"success": False, "message": f"模型路径不存在: {model_path}"}

    logger.info("[test_transformers] 模型路径存在: {}", model_path)
    return {"success": True, "message": f"本地模型路径存在: {model_path}"}


# ==================== 引擎管理（DB 配置驱动） ====================


class ReloadResponse(BaseModel):
    """reload 响应"""
    success: bool
    message: str
    engine_status: Dict[str, Any] = {}


@router.post("/reload", summary="热加载引擎配置（LLM已迁移至Java，此接口为保留兼容）")
async def reload_engine():
    """LLM 推理已迁移至 Java Spring AI ChatModel，Python 端不再管理推理引擎。"""
    logger.info("引擎 reload 请求已接收（LLM 已迁移至 Java，无操作）")
    return ReloadResponse(
        success=True,
        message="LLM 已迁移至 Java，Python 引擎 reload 无操作",
        engine_status={"source": "migrated_to_java"},
    )


@router.get("/reload/status", summary="获取引擎配置状态（LLM已迁移至Java）")
async def get_engine_status():
    """LLM 推理已迁移至 Java，Python 端返回已迁移状态。"""
    return {
        "success": True,
        "data": {"source": "migrated_to_java", "engine_ready": False},
    }


# ==================== ModelGateway 管理接口（已迁移至Java）====================


@router.get("/gateway/metrics", summary="ModelGateway 指标（已迁移至Java）")
async def get_gateway_metrics():
    """LLM 推理已迁移至 Java。"""
    return {"success": True, "data": {"status": "migrated_to_java"}}


# ==================== 对话推理 ====================




# ==================== 硬件检测与模型推荐 ====================


@router.get("/hardware", summary="检测系统硬件")
async def get_hardware_info():
    """检测并返回系统硬件信息

    用于前端展示硬件配置，并为模型推荐提供依据。
    推荐算法已迁移到 Java 后端，此接口仅提供硬件数据。
    """
    try:
        hw = detect_hardware()
        summary = format_hardware_summary(hw)
        return {"success": True, "data": hw.to_dict(), "hardware_summary": summary}
    except Exception as e:
        logger.error(f"硬件检测失败: {e}")
        return {"success": False, "error": str(e), "data": None}


@router.get("/recommend", summary="推荐模型（已废弃，保留兼容）")
async def get_recommended_models():
    """推荐模型接口（已废弃）

    推荐算法已迁移到 Java 后端，此接口仅返回提示信息。
    请使用 Java Backend GET /api/model/download/recommend。
    """
    return {
        "success": False,
        "error": "推荐算法已迁移到 Java 后端",
        "models": [],
        "total": 0,
    }


def _ollama_cmds(os_type: str) -> dict:
    """根据操作系统返回 Ollama 安装指引（全平台支持一键安装）"""
    base = {
        "downloadUrl": "https://ollama.com/download",
        "autoInstallable": True,
    }
    if os_type == "linux":
        return {
            **base,
            "installCommand": "curl -fsSL https://ollama.com/install.sh | sh",
            "guide": "执行以下命令自动安装 Ollama",
        }
    elif os_type == "windows":
        return {
            **base,
            "downloadUrl": "https://ollama.com/download/OllamaSetup.exe",
            "guide": "正在通过 Python 下载并安装 Ollama，请稍候...",
        }
    elif os_type == "darwin":
        return {
            **base,
            "installCommand": "brew install ollama",
            "guide": "正在尝试通过 brew 安装 Ollama",
        }
    return {
        **base,
        "installCommand": "curl -fsSL https://ollama.com/install.sh | sh",
        "guide": "正在尝试安装 Ollama",
    }


def _vllm_cmds() -> dict:
    """返回 vLLM 安装指引"""
    return {
        "installCommand": "pip install vllm",
        "downloadUrl": "",
        "autoInstallable": True,
        "guide": "执行 pip install vllm 安装 vLLM",
    }


@router.get("/engine/status", summary="引擎安装状态")
async def get_engine_install_status():
    """检测推理引擎安装状态

    检查 Ollama 和 vLLM 是否已安装并可访问。
    返回每个引擎的安装状态、安装命令和下载链接。
    """
    hw = detect_hardware()
    os_type = hw.os_type

    result = {
        "ollama": {"installed": False, "version": "", "error": "", "ollamaMirror": settings.OLLAMA_MIRROR, **_ollama_cmds(os_type)},
        "vllm": {"installed": False, "version": "", "error": "", **_vllm_cmds()},
    }

    # 检测 Ollama
    try:
        import httpx
        ollama_host = getattr(settings, "OLLAMA_HOST", None) or "http://localhost:11434"
        resp = httpx.get(ollama_host + "/api/version", timeout=3)
        if resp.status_code == 200:
            data = resp.json()
            result["ollama"]["installed"] = True
            result["ollama"]["version"] = data.get("version", "")
    except Exception as e:
        result["ollama"]["error"] = str(e)

    # 检测 vLLM
    try:
        import vllm
        result["vllm"]["installed"] = True
        result["vllm"]["version"] = getattr(vllm, "__version__", "")
    except ImportError:
        result["vllm"]["error"] = "vllm not installed"

    return {"success": True, "data": result}


class EngineInstallRequest(BaseModel):
    engine: str = Field(..., description="引擎类型: ollama / vllm")


# 引擎安装后台任务进度存储
_install_tasks: Dict[str, dict] = {}


@router.post("/engine/install", summary="一键安装推理引擎（异步，返回task_id）")
async def install_engine(request: EngineInstallRequest):
    """安装推理引擎 - 异步执行，返回 task_id 供轮询进度"""
    import uuid

    hw = detect_hardware()
    os_type = hw.os_type
    task_id = str(uuid.uuid4())[:8]

    _install_tasks[task_id] = {
        "status": "running",
        "progress": 0,
        "message": "正在准备安装...",
        "engine": request.engine,
        "os_type": os_type,
    }

    logger.info("启动引擎安装后台任务: task_id={}, engine={}, os={}", task_id, request.engine, os_type)

    thread = threading.Thread(
        target=_background_install,
        args=(task_id, request.engine, os_type),
        daemon=True,
    )
    thread.start()

    return {
        "success": True,
        "task_id": task_id,
        "engine": request.engine,
        "message": "安装任务已启动",
    }


@router.get("/engine/install/status/{task_id}", summary="查询引擎安装进度")
async def get_install_status(task_id: str):
    task = _install_tasks.get(task_id)
    if not task:
        return {"success": False, "error": "task not found"}
    return {"success": True, "data": task}


def _update_install_progress(task_id: str, progress: int, message: str):
    task = _install_tasks.get(task_id)
    if task:
        task["progress"] = progress
        task["message"] = message
    engine_name = task.get("engine", "?") if task else "?"
    logger.info("[install {}] {}% - {}", engine_name, progress, message)


def _background_install(task_id: str, engine: str, os_type: str):
    try:
        if engine == "ollama":
            _install_ollama(task_id, os_type)
        elif engine == "vllm":
            _install_vllm(task_id)
        task = _install_tasks.get(task_id)
        if task:
            task["status"] = "completed"
            task["progress"] = 100
            if not task["message"].startswith("安装完成"):
                task["message"] = "安装完成"
    except Exception as e:
        logger.error("引擎安装后台任务失败: task_id={}, engine={}, error={}", task_id, engine, e)
        task = _install_tasks.get(task_id)
        if task:
            task["status"] = "failed"
            task["message"] = f"安装失败: {e}"


def _install_ollama(task_id: str, os_type: str):
    import subprocess
    import os
    import tempfile
    import urllib.request

    if os_type == "windows":
        _update_install_progress(task_id, 5, "正在下载 Ollama 安装程序...")
        installer_url = "https://ollama.com/download/OllamaSetup.exe"
        installer_path = os.path.join(tempfile.gettempdir(), "OllamaSetup.exe")

        _download_with_resume(installer_url, installer_path, task_id, 5, 60)

        _update_install_progress(task_id, 60, "正在安装 Ollama...")
        proc = subprocess.run(
            [installer_path, "/S"],
            capture_output=True, text=True, timeout=300,
        )
        if proc.returncode != 0:
            raise Exception(f"安装程序退出码: {proc.returncode}")
    else:
        install_cmd = _ollama_cmds(os_type).get("installCommand", "")
        if not install_cmd:
            raise Exception("当前系统不支持自动安装")
        _update_install_progress(task_id, 10, "正在下载并安装 Ollama...")
        proc = subprocess.run(
            install_cmd, shell=True, capture_output=True, text=True, timeout=300,
        )
        if proc.returncode != 0:
            stderr = (proc.stderr or "")[-500:]
            raise Exception(f"安装脚本退出码: {proc.returncode}, 错误: {stderr}")

    _update_install_progress(task_id, 95, "正在验证安装...")
    import httpx
    ollama_host = getattr(settings, "OLLAMA_HOST", None) or "http://localhost:11434"
    try:
        resp = httpx.get(ollama_host + "/api/version", timeout=5)
        if resp.status_code == 200:
            _update_install_progress(task_id, 100, "安装完成")
        else:
            _update_install_progress(task_id, 100, "安装完成（服务未响应，请手动启动 Ollama）")
    except Exception:
        _update_install_progress(task_id, 100, "安装完成（服务未响应，请手动启动 Ollama）")


def _install_vllm(task_id: str):
    import subprocess
    import sys

    _update_install_progress(task_id, 5, "正在安装 vLLM（pip install vllm，这可能需要几分钟）...")
    proc = subprocess.run(
        [sys.executable, "-m", "pip", "install", "vllm"],
        capture_output=True, text=True, timeout=600,
    )
    if proc.returncode != 0:
        stderr = (proc.stderr or "")[-500:]
        raise Exception(f"pip install 失败: {stderr}")

    _update_install_progress(task_id, 95, "正在验证安装...")
    try:
        import vllm
        _update_install_progress(task_id, 100, "安装完成")
    except ImportError:
        _update_install_progress(task_id, 100, "安装完成（请验证 vLLM 是否可导入）")


def _download_with_resume(url: str, path: str, task_id: str, progress_start: int, progress_end: int):
    """支持断点续传的文件下载，带进度反馈"""
    import urllib.request
    from urllib.error import HTTPError
    import os

    mode = "wb"
    downloaded = 0
    if os.path.exists(path):
        downloaded = os.path.getsize(path)
        if downloaded > 0:
            mode = "ab"

    req = urllib.request.Request(url)
    if downloaded > 0:
        req.add_header("Range", f"bytes={downloaded}-")

    try:
        resp = urllib.request.urlopen(req)
    except HTTPError as e:
        if e.code == 416:
            logger.info("文件已完整下载（Range 416），跳过: path={}", path)
            _update_install_progress(task_id, progress_end, "下载完成（续传跳过）")
            return
        raise

    total_size = resp.length if resp.length is not None else 0
    chunk_size = 8192
    with open(path, mode) as f:
        while True:
            chunk = resp.read(chunk_size)
            if not chunk:
                break
            f.write(chunk)
            downloaded += len(chunk)
            if total_size > 0:
                pct = progress_start + int((downloaded / total_size) * (progress_end - progress_start))
            else:
                pct = progress_start
            _update_install_progress(task_id, min(pct, progress_end - 1),
                                     f"正在下载... {downloaded // 1024 // 1024}MB")

    _update_install_progress(task_id, progress_end, "下载完成")