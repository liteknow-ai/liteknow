"""Transcription engine abstraction layer."""

import struct
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional


def estimate_duration(wav_path: Path) -> float:
    """Rough duration estimate from WAV file byte size.

    16 kHz mono s16 PCM → byte_rate = 16000 * 2 = 32000 bytes/s.
    """
    try:
        return wav_path.stat().st_size / 32000
    except OSError:
        return 0.0


@dataclass
class EngineSegment:
    """A single transcribed segment with optional speaker label."""

    start: float
    end: float
    text: str
    speaker: Optional[str] = None


@dataclass
class EngineResult:
    """Result of a full transcription pass."""

    segments: list[EngineSegment]
    full_text: str
    language: str
    duration_seconds: float = 0.0


class TranscriptionEngine(ABC):
    """Abstract transcription engine.

    Each engine implementation (WhisperX, FunASR, etc.) implements
    initialize/transcribe/cleanup and can be swapped via configuration.
    """

    @abstractmethod
    async def initialize(self, config: dict) -> None:
        """Load models and allocate resources.

        Called during plugin activation. The config dict comes from the
        plugin installation configuration (see get_config_schema).
        """

    @abstractmethod
    async def transcribe(
        self,
        audio_path: Path,
        language: str,
        speaker_detection: bool,
    ) -> EngineResult:
        """Transcribe an audio file and return segmented results.

        Args:
            audio_path: Path to 16 kHz mono WAV file.
            language: Language hint ("auto", "zh", "en", etc.).
            speaker_detection: Whether to perform speaker diarization.

        Returns:
            EngineResult with segments, full text, detected language.
        """

    @abstractmethod
    async def cleanup(self) -> None:
        """Free models and resources. Called during plugin deactivation."""
