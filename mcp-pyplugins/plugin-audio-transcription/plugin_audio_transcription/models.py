"""Pydantic models for ASR API."""

from pydantic import BaseModel, Field


class TranscribeRequest(BaseModel):
    audio_url: str = Field(description="音频文件 HTTP URL")
    language: str = Field(default="auto", description="语言: auto/zh/en/multilingual")
    speaker_detection: bool = Field(default=True, description="是否启用说话人识别")
    response_format: str = Field(default="json", description="输出格式: json/text/srt")


class Segment(BaseModel):
    start: float
    end: float
    text: str
    speaker: str | None = None


class TranscribeResponse(BaseModel):
    text: str
    segments: list[Segment] = []
    speakers: list[str] = []
    language: str = ""
    duration_seconds: float = 0.0


class AsyncSubmitResponse(BaseModel):
    task_id: str
    status: str = "pending"


class AsyncTaskStatus(BaseModel):
    task_id: str
    status: str  # pending / running / completed / failed
    progress: float = 0.0
    result: TranscribeResponse | None = None
    error: str | None = None
