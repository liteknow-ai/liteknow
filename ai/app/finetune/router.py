"""微调路由 - LoRA微调任务管理接口"""

from fastapi import APIRouter, HTTPException, UploadFile, File, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from typing import Optional, List

from loguru import logger
from app.utils import task_manager
from app.settings import settings
from app.finetune.dataset_service import dataset_service
from app.finetune.train_service import train_service
from app.finetune.version_service import version_service
from app.finetune.evaluation_service import evaluation_service
from app.models.model_manager import model_manager


router = APIRouter()


# ==================== 数据集管理接口 ====================


class DatasetUploadResponse(BaseModel):
    """数据集上传响应"""
    success: bool
    json_path: Optional[str] = None
    dataset_name: Optional[str] = None
    total_records: Optional[int] = None
    stats: Optional[dict] = None
    error: Optional[str] = None


class DatasetValidateResponse(BaseModel):
    """数据集校验响应"""
    success: bool
    dataset_path: Optional[str] = None
    total_records: Optional[int] = None
    format: Optional[dict] = None
    duplicates: Optional[dict] = None
    contradictions: Optional[dict] = None
    quality: Optional[dict] = None
    passed: Optional[bool] = None
    error: Optional[str] = None


class DatasetInfo(BaseModel):
    """数据集信息"""
    name: str
    path: str
    records: int
    created_at: float
    stats: dict


@router.post("/dataset/upload", response_model=DatasetUploadResponse, summary="上传数据集")
async def upload_dataset(
    file: UploadFile = File(...),
    dataset_name: Optional[str] = Query(None, description="数据集名称"),
):
    """上传数据集文件（Excel 或 JSON）

    支持:
    - Excel (.xlsx/.xls): 自动转换为 JSON 格式
    - JSON (.json): 直接上传

    Excel 列名规范:
    - instruction (必填): 指令/问题，别名：指令/问题/question
    - input (可选): 输入场景，别名：输入/场景/context
    - output (必填): 输出答案，别名：输出/答案/answer
    """
    file_content = await file.read()
    filename = file.filename or ""

    # 根据文件类型处理
    if filename.endswith(".xlsx") or filename.endswith(".xls"):
        result = dataset_service.upload_excel(file_content, filename, dataset_name)
    elif filename.endswith(".json"):
        result = dataset_service.upload_json(file_content, filename, dataset_name)
    else:
        raise HTTPException(
            status_code=400,
            detail="不支持的文件格式，请上传 Excel (.xlsx/.xls) 或 JSON (.json) 文件",
        )

    if not result["success"]:
        raise HTTPException(status_code=400, detail=result["error"])

    return result


@router.get("/dataset/validate/{dataset_name}", response_model=DatasetValidateResponse, summary="校验数据集")
async def validate_dataset(dataset_name: str):
    """校验数据集质量

    包含:
    - 格式校验
    - 重复检测
    - 矛盾答案检测
    - 质量分析
    """
    dataset_path = str(dataset_service.dataset_dir / f"{dataset_name}.json")
    result = dataset_service.validate_dataset(dataset_path)

    if not result["success"]:
        raise HTTPException(status_code=400, detail=result["error"])

    return result


@router.get("/dataset/list", response_model=List[DatasetInfo], summary="列出数据集")
async def list_datasets():
    """列出所有已上传的数据集"""
    return dataset_service.list_datasets()


@router.delete("/dataset/{dataset_name}", summary="删除数据集")
async def delete_dataset(dataset_name: str):
    """删除指定数据集"""
    result = dataset_service.delete_dataset(dataset_name)
    if not result["success"]:
        raise HTTPException(status_code=400, detail=result["error"])
    return {"success": True, "deleted": dataset_name}


@router.get("/dataset/download/{dataset_name}", summary="下载数据集")
async def download_dataset(dataset_name: str):
    """下载数据集 JSON 文件"""
    json_path = dataset_service.dataset_dir / f"{dataset_name}.json"
    if not json_path.exists():
        raise HTTPException(status_code=404, detail="数据集不存在")
    return FileResponse(json_path, media_type="application/json", filename=f"{dataset_name}.json")


@router.get("/dataset/template", summary="下载Excel模板")
async def download_dataset_template():
    """下载训练数据集Excel模板

    模板包含标准列名和示例数据:
    - instruction (必填): 指令/问题
    - input (可选): 输入场景
    - output (必填): 输出答案

    支持中文列名别名:
    - 指令/问题/question → instruction
    - 输入/场景/context → input
    - 输出/答案/answer → output
    """
    template_path = dataset_service.get_template_path()

    if not template_path.exists():
        # 动态创建模板
        dataset_service.create_template()

    if not template_path.exists():
        raise HTTPException(status_code=404, detail="模板文件不存在")

    return FileResponse(
        template_path,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        filename="微调数据集模板.xlsx",
    )


# ==================== 训练任务接口 ====================


class TrainStartRequest(BaseModel):
    """启动训练请求"""
    dataset_name: str = Field(..., description="数据集名称")
    model_path: Optional[str] = Field(None, description="基座模型路径(不指定则使用当前加载的模型)")
    output_name: str = Field(..., description="输出模型版本名称")
    method: str = Field(default="lora", description="训练方法: lora/qlora_4bit/qlora_8bit")

    # 训练参数
    learning_rate: float = Field(default=5e-5, ge=1e-7, le=1e-2)
    epochs: int = Field(default=3, ge=1, le=20)
    batch_size: int = Field(default=4, ge=1, le=32)
    gradient_accumulation_steps: int = Field(default=4, ge=1, le=16)
    lora_rank: int = Field(default=8, ge=1, le=64, description="LoRA秩，影响拟合能力")
    lora_alpha: int = Field(default=16, ge=1, le=128, description="LoRA缩放系数")
    max_seq_length: int = Field(default=512, ge=64, le=4096)


class TrainStartResponse(BaseModel):
    """启动训练响应"""
    success: bool
    task_id: Optional[str] = None
    config_path: Optional[str] = None
    output_path: Optional[str] = None
    method: Optional[str] = None
    error: Optional[str] = None


class TrainProgressResponse(BaseModel):
    """训练进度响应"""
    success: bool
    task_id: Optional[str] = None
    status: Optional[str] = None
    progress: Optional[float] = None
    current_epoch: Optional[int] = None
    current_step: Optional[int] = None
    total_steps: Optional[int] = None
    loss: Optional[float] = None
    elapsed_time: Optional[float] = None
    logs: Optional[List[str]] = None
    error: Optional[str] = None


class TrainStopResponse(BaseModel):
    """停止训练响应"""
    success: bool
    task_id: Optional[str] = None
    stopped: Optional[bool] = None
    error: Optional[str] = None


@router.post("/train/start", response_model=TrainStartResponse, summary="启动训练任务")
async def start_train(request: TrainStartRequest):
    """启动 LoRA/QLoRA 微调训练任务

    训练方法说明:
    - lora: 标准 LoRA，FP16/BF16 精度，显存需求约 14GB+（7B模型）
    - qlora_4bit: 4bit 量化训练，显存需求约 4GB
    - qlora_8bit: 8bit 量化训练，显存需求约 8GB

    参数建议:
    - lora_rank: 16-64（数值越大拟合越精细，参数越多）
    - epochs: 3-5（小样本不建议过多，易过拟合）
    - learning_rate: 5e-5（标准值，可根据效果微调）
    """
    # 创建任务
    task_info = task_manager.create_task(
        task_name="lora_finetune",
        params=request.dict(),
    )

    # 确定数据集路径
    dataset_path = str(dataset_service.dataset_dir / f"{request.dataset_name}.json")
    if not dataset_service.dataset_dir / f"{request.dataset_name}.json".exists():
        raise HTTPException(status_code=400, detail="数据集不存在")

    # 确定模型路径
    model_path = request.model_path
    if model_path is None:
        status_info = model_manager.get_status()
        if status_info["status"] != "ready" or not status_info["model_path"]:
            raise HTTPException(
                status_code=400,
                detail="当前没有加载的模型，请指定 model_path 或先加载模型",
            )
        model_path = status_info["model_path"]

    # 训练参数
    train_params = {
        "learning_rate": request.learning_rate,
        "epochs": request.epochs,
        "batch_size": request.batch_size,
        "gradient_accumulation_steps": request.gradient_accumulation_steps,
        "lora_rank": request.lora_rank,
        "lora_alpha": request.lora_alpha,
        "max_seq_length": request.max_seq_length,
    }

    # 启动训练
    result = train_service.start_train(
        task_id=task_info.task_id,
        dataset_path=dataset_path,
        model_path=model_path,
        output_name=request.output_name,
        train_params=train_params,
        method=request.method,
    )

    if not result["success"]:
        raise HTTPException(status_code=400, detail=result["error"])

    return result


@router.get("/train/progress/{task_id}", response_model=TrainProgressResponse, summary="查询训练进度")
async def get_train_progress(task_id: str):
    """查询训练任务实时进度

    返回:
    - 当前 epoch 和 step
    - 当前 loss 值
    - 最近训练日志
    """
    result = train_service.get_progress(task_id)
    if not result["success"]:
        raise HTTPException(status_code=404, detail="任务不存在")
    return result


@router.post("/train/stop/{task_id}", response_model=TrainStopResponse, summary="停止训练")
async def stop_train(task_id: str):
    """停止正在运行的训练任务"""
    result = train_service.stop_train(task_id)
    if not result["success"]:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


@router.get("/train/methods", summary="获取支持的训练方法")
async def get_train_methods():
    """获取支持的训练方法列表"""
    return {
        "methods": train_service.TRAIN_METHODS,
        "descriptions": {
            "lora": "标准 LoRA 微调，FP16/BF16 精度，效果最优，显存需求约 14GB（7B模型）",
            "qlora_4bit": "4bit 量化 LoRA，极低显存（约 4GB），适合低配硬件",
            "qlora_8bit": "8bit 量化 LoRA，显存约 8GB，精度损失小于 4bit",
            "full": "全量微调（不建议，需超大显存）",
        },
        "hardware_requirements": {
            "lora": {"min_vram": "14GB", "recommend_gpu": "RTX 4090, A10G"},
            "qlora_4bit": {"min_vram": "4GB", "recommend_gpu": "RTX 4050, RTX 3060"},
            "qlora_8bit": {"min_vram": "8GB", "recommend_gpu": "RTX 4060, RTX 3090"},
        },
    }


# ==================== 版本管理接口 ====================


class VersionInfo(BaseModel):
    """版本信息"""
    name: str
    path: str
    size_mb: float
    created_at: float
    lora_rank: int
    lora_alpha: int
    target_modules: List[str]
    adapter_config: dict
    train_log: Optional[dict] = None
    metadata: Optional[dict] = None


class VersionLoadResponse(BaseModel):
    """版本加载响应"""
    success: bool
    version: Optional[str] = None
    adapter_path: Optional[str] = None
    message: Optional[str] = None
    error: Optional[str] = None


class VersionMergeRequest(BaseModel):
    """版本合并请求"""
    version_name: str = Field(..., description="要合并的版本名称")
    output_name: Optional[str] = Field(None, description="导出模型名称")


class VersionMergeResponse(BaseModel):
    """版本合并响应"""
    success: bool
    output_path: Optional[str] = None
    output_name: Optional[str] = None
    message: Optional[str] = None
    error: Optional[str] = None


class VersionCompareRequest(BaseModel):
    """版本对比请求"""
    version_names: List[str] = Field(..., description="待对比的版本名称列表")
    test_questions: List[str] = Field(..., description="测试问题列表")


class VersionCompareResponse(BaseModel):
    """版本对比响应"""
    success: bool
    test_questions: Optional[List[str]] = None
    versions: Optional[List[str]] = None
    results: Optional[dict] = None
    error: Optional[str] = None


@router.get("/version/list", response_model=List[VersionInfo], summary="列出版本")
async def list_versions():
    """列出所有已训练的 LoRA 版本"""
    return version_service.list_versions()


@router.get("/version/{version_name}", summary="获取版本详情")
async def get_version(version_name: str):
    """获取单个版本的详细信息"""
    result = version_service.get_version(version_name)
    if not result["success"]:
        raise HTTPException(status_code=404, detail=result["error"])
    return result["version"]


@router.post("/version/load/{version_name}", response_model=VersionLoadResponse, summary="加载版本")
async def load_version(version_name: str):
    """加载指定 LoRA 版本参数到当前模型

    加载后，模型输出将体现该版本训练的业务话术/规则
    """
    result = version_service.load_version(version_name)
    if not result["success"]:
        raise HTTPException(status_code=400, detail=result["error"])
    return result


@router.post("/version/unload", summary="卸载版本")
async def unload_version():
    """卸载当前 LoRA 参数，恢复为基座模型"""
    result = version_service.unload_version()
    if not result["success"]:
        raise HTTPException(status_code=400, detail=result["error"])
    return result


@router.post("/version/merge", response_model=VersionMergeResponse, summary="合并版本")
async def merge_version(request: VersionMergeRequest):
    """合并 LoRA 参数到基座模型，导出完整模型

    导出的完整模型可独立使用，无需加载 LoRA adapter
    """
    result = version_service.merge_version(request.version_name, request.output_name)
    if not result["success"]:
        raise HTTPException(status_code=400, detail=result["error"])
    return result


@router.delete("/version/{version_name}", summary="删除版本")
async def delete_version(version_name: str):
    """删除指定 LoRA 版本"""
    result = version_service.delete_version(version_name)
    if not result["success"]:
        raise HTTPException(status_code=400, detail=result["error"])
    return {"success": True, "deleted": version_name}


@router.put("/version/{version_name}/rename", summary="重命名版本")
async def rename_version(version_name: str, new_name: str = Query(...)):
    """重命名 LoRA 版本"""
    result = version_service.rename_version(version_name, new_name)
    if not result["success"]:
        raise HTTPException(status_code=400, detail=result["error"])
    return result


@router.post("/version/compare", response_model=VersionCompareResponse, summary="对比版本效果")
async def compare_versions(request: VersionCompareRequest):
    """对比多个版本在测试问题上的输出效果

    同时测试基座模型和各 LoRA 版本的输出，用于效果评估
    """
    result = version_service.compare_versions(
        request.version_names,
        request.test_questions,
    )
    if not result["success"]:
        raise HTTPException(status_code=400, detail=result["error"])
    return result


# ==================== 效果评估接口 ====================


class EvaluationRequest(BaseModel):
    """效果评估请求"""
    version_name: str = Field(..., description="待评估的版本名称")
    test_questions: List[str] = Field(..., description="测试问题列表")
    reference_answers: Optional[List[str]] = Field(None, description="参考答案列表")
    format_requirements: Optional[dict] = Field(None, description="格式要求配置")


class EvaluationResponse(BaseModel):
    """效果评估响应"""
    success: bool
    version_name: Optional[str] = None
    timestamp: Optional[str] = None
    test_count: Optional[int] = None
    ppl: Optional[dict] = None
    hallucination_rate: Optional[dict] = None
    format_compliance_rate: Optional[dict] = None
    quality_score: Optional[float] = None
    details: Optional[List[dict]] = None
    error: Optional[str] = None


class ComparisonEvaluationRequest(BaseModel):
    """版本对比评估请求"""
    version_names: List[str] = Field(..., description="待对比的版本列表")
    test_questions: List[str] = Field(..., description="测试问题列表")
    reference_answers: Optional[List[str]] = Field(None, description="参考答案列表")
    format_requirements: Optional[dict] = Field(None, description="格式要求配置")


class ComparisonEvaluationResponse(BaseModel):
    """版本对比评估响应"""
    success: bool
    versions: Optional[List[str]] = None
    test_questions: Optional[List[str]] = None
    timestamp: Optional[str] = None
    results: Optional[dict] = None
    summary: Optional[dict] = None
    error: Optional[str] = None


@router.post("/evaluate", response_model=EvaluationResponse, summary="效果评估")
async def evaluate_version(request: EvaluationRequest):
    """评估指定版本的模型效果

    计算:
    - PPL (困惑度): 衡量模型生成文本的质量
    - 幻觉率: 检测生成内容中无关或不可验证的信息比例
    - 格式合规率: 检测输出是否符合预期格式
    - 综合质量评分: 加权综合评分
    """
    result = evaluation_service.evaluate_version(
        request.version_name,
        request.test_questions,
        request.reference_answers,
        request.format_requirements,
    )
    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("error", "评估失败"))
    return result


@router.post("/evaluate/compare", response_model=ComparisonEvaluationResponse, summary="版本对比评估")
async def compare_versions_evaluation(request: ComparisonEvaluationRequest):
    """对比多个版本的评估结果

    对比各版本在相同测试集上的:
    - PPL 困惑度
    - 幻觉率
    - 格式合规率
    - 综合质量评分
    """
    result = evaluation_service.compare_versions(
        request.version_names,
        request.test_questions,
        request.reference_answers,
        request.format_requirements,
    )
    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("error", "对比评估失败"))
    return result


@router.get("/evaluate/history", summary="评估历史")
async def get_evaluation_history(version_name: Optional[str] = Query(None)):
    """获取评估历史记录"""
    history = evaluation_service.get_evaluation_history(version_name)
    return {"success": True, "history": history}