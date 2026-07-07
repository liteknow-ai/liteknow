"""WhisperX transcription engine — wraps existing whisperx-based modules."""

import logging
import os
from pathlib import Path
from typing import Optional

from .base import EngineResult, EngineSegment, TranscriptionEngine, estimate_duration

logger = logging.getLogger(__name__)


class WhisperXEngine(TranscriptionEngine):
    """WhisperX-based transcription engine.

    Wraps the existing transcribe.py, diarize.py, punctuation.py,
    and aligner.py modules under the TranscriptionEngine interface.
    """

    def __init__(self):
        self._device = "cpu"
        self._language: Optional[str] = None

    async def initialize(self, config: dict) -> None:
        """Preload WhisperX model."""
        self._device = config.get(
            "device", "cuda" if os.path.exists("/usr/local/cuda") else "cpu"
        )
        model_size = config.get("whisperx_model_size", "small")
        compute_type = config.get(
            "compute_type", "float16" if self._device == "cuda" else "int8"
        )
        language = config.get("language")
        self._language = language

        logger.info(
            "Initializing WhisperX engine: model=%s device=%s compute_type=%s",
            model_size, self._device, compute_type,
        )

        from ..transcribe import get_model

        get_model(
            model_size=model_size,
            device=self._device,
            compute_type=compute_type,
            language=language,
        )

        logger.info("WhisperX engine initialized")

    async def transcribe(
        self,
        audio_path: Path,
        language: str = "auto",
        speaker_detection: bool = True,
    ) -> EngineResult:
        """Transcribe audio using WhisperX pipeline."""
        if self._device is None:
            raise RuntimeError("WhisperX engine not initialized, call initialize() first")

        from ..aligner import align_speakers
        from ..diarize import diarize_speakers
        from ..punctuation import restore_punctuation
        from ..transcribe import transcribe_audio

        logger.info("WhisperX transcribing: %s", audio_path)

        raw_segments, full_text, detected_lang = await transcribe_audio(
            audio_path, language, device=self._device,
        )

        duration = estimate_duration(audio_path)

        if speaker_detection and duration >= 10.0:
            diarization = await diarize_speakers(audio_path, device=self._device)
            if diarization:
                raw_segments = align_speakers(raw_segments, diarization)
            else:
                for seg in raw_segments:
                    seg["speaker"] = None
        else:
            for seg in raw_segments:
                seg["speaker"] = None

        lang = detected_lang if language == "auto" else language
        raw_segments = restore_punctuation(raw_segments, lang)

        segments = [
            EngineSegment(
                start=s["start"],
                end=s["end"],
                text=s["text"],
                speaker=s.get("speaker"),
            )
            for s in raw_segments
        ]

        return EngineResult(
            segments=segments,
            full_text=full_text,
            language=lang,
            duration_seconds=round(duration, 1),
        )

    async def cleanup(self) -> None:
        """Unload WhisperX model and free GPU memory."""
        from ..transcribe import unload_model

        logger.info("Cleaning up WhisperX engine")
        unload_model()
        logger.info("WhisperX engine cleaned up")
