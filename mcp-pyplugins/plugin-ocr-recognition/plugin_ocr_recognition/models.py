"""Pydantic models for OCR API."""

from pydantic import BaseModel, Field


class BoundingBox(BaseModel):
    """归一化坐标 [x1, y1, x2, y2]。"""
    x1: float
    y1: float
    x2: float
    y2: float


class Block(BaseModel):
    """版面区块。"""
    type: str = Field(description="区块类型: title/paragraph/table/figure/header/footer")
    text: str = Field(default="", description="区块识别文本")
    bbox: list[float] = Field(default_factory=list, description="边界框 [x1, y1, x2, y2]")
    confidence: float = Field(default=0.0, description="置信度 0-1")


class Page(BaseModel):
    """单页 OCR 结果。"""
    page: int = Field(description="页码（从 1 开始）")
    width: int = Field(default=0, description="页面宽度（像素）")
    height: int = Field(default=0, description="页面高度（像素）")
    text: str = Field(default="", description="本页全文")
    blocks: list[Block] = Field(default_factory=list, description="版面区块列表")


class RecognizeRequest(BaseModel):
    image_url: str = Field(description="图片或PDF文件的HTTP URL")
    language: str = Field(default="auto", description="语言代码: auto/ch/en/japan/korean/...")
    page_number: int = Field(default=0, description="PDF页码，0表示所有页")
    table_recognition: bool = Field(default=True, description="是否启用表格识别")
    layout_analysis: bool = Field(default=True, description="是否启用版面分析")
    response_format: str = Field(default="markdown", description="输出格式: text/markdown/json")


class RecognizeResponse(BaseModel):
    text: str = Field(description="识别全文")
    pages: list[Page] = Field(default_factory=list, description="逐页结果")
    page_count: int = Field(default=0, description="总页数")
    language_detected: str = Field(default="", description="检测到的语言代码")
    processing_time_ms: int = Field(default=0, description="处理耗时（毫秒）")


class AsyncSubmitResponse(BaseModel):
    task_id: str
    status: str = "pending"


class AsyncTaskStatus(BaseModel):
    task_id: str
    status: str  # pending / running / completed / failed
    progress: float = 0.0
    result: RecognizeResponse | None = None
    error: str | None = None


class LanguageInfo(BaseModel):
    code: str
    name: str
    accuracy: str = "good"


class LanguagesResponse(BaseModel):
    languages: list[LanguageInfo]
    default_language: str = "auto"
    engine: str = "PaddleOCR"
