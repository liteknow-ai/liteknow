"""Engine factory — creates the appropriate TranscriptionEngine by type."""

from .base import EngineResult, EngineSegment, TranscriptionEngine


def create_engine(engine_type: str) -> TranscriptionEngine:
    """Create a transcription engine by type name.

    Args:
        engine_type: "funasr" or "whisperx"

    Returns:
        A ready-to-initialize TranscriptionEngine instance.
    """
    if engine_type == "funasr":
        from .funasr_engine import FunASREngine

        return FunASREngine()
    elif engine_type == "whisperx":
        from .whisperx_engine import WhisperXEngine

        return WhisperXEngine()
    raise ValueError(f"Unknown transcription engine: {engine_type}")


__all__ = [
    "create_engine",
    "EngineResult",
    "EngineSegment",
    "TranscriptionEngine",
]
