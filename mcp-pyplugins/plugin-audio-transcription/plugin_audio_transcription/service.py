"""ASR orchestration: download → convert → engine.transcribe → format."""

import logging
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

import httpx

from .engines import EngineResult, TranscriptionEngine
from .models import Segment, TranscribeResponse

logger = logging.getLogger(__name__)

# ── Engine injection ───────────────────────────────────────────────────────

_engine: TranscriptionEngine | None = None


def set_transcribe_engine(engine: TranscriptionEngine | None) -> None:
    """Inject the active transcription engine (called by plugin on activate)."""
    global _engine
    _engine = engine


def get_transcribe_engine() -> TranscriptionEngine:
    """Get the active transcription engine."""
    if _engine is None:
        raise RuntimeError("Transcription engine not initialized")
    return _engine


# ── Shared utilities ───────────────────────────────────────────────────────

SUPPORTED_EXTENSIONS = frozenset({
    "mp3", "wav", "m4a", "aac", "ogg", "opus", "flac",
    "wma", "amr", "webm", "aiff", "pcm", "mp4", "mov",
})


def _infer_ext_from_url(url: str) -> str | None:
    match = re.search(r"\.([a-zA-Z0-9]+)(?:\?|$)", url)
    if match:
        ext = match.group(1).lower()
        if ext in SUPPORTED_EXTENSIONS:
            return f".{ext}"
    return None


async def download_audio(url: str, dest: Path) -> Path:
    """Download audio file from URL to local path."""
    logger.info("Downloading audio from %s", url)
    async with httpx.AsyncClient(timeout=300.0, follow_redirects=True) as client:
        resp = await client.get(url)
        resp.raise_for_status()
        dest.write_bytes(resp.content)
    logger.info("Downloaded %d bytes to %s", dest.stat().st_size, dest)
    return dest


def _convert_to_wav(source: Path) -> Path:
    """Convert audio to 16 kHz mono WAV using ffmpeg."""
    wav_path = source.with_suffix(".wav")
    cmd = [
        "ffmpeg", "-y",
        "-i", str(source),
        "-ar", "16000",
        "-ac", "1",
        "-sample_fmt", "s16",
        str(wav_path),
    ]
    subprocess.run(cmd, check=True, capture_output=True)
    logger.info("Converted %s → %s (16 kHz mono WAV)", source, wav_path)
    return wav_path


# ── SRT formatting ────────────────────────────────────────────────────────


def _seconds_to_srt(seconds: float) -> str:
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    ms = int((seconds - int(seconds)) * 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def _format_as_srt(segments: list[Segment]) -> str:
    lines = []
    for i, seg in enumerate(segments, 1):
        speaker_prefix = f"[{seg.speaker}] " if seg.speaker else ""
        lines.append(str(i))
        lines.append(f"{_seconds_to_srt(seg.start)} --> {_seconds_to_srt(seg.end)}")
        lines.append(f"{speaker_prefix}{seg.text}")
        lines.append("")
    return "\n".join(lines)


def _collect_speakers(segments: list[Segment]) -> list[str]:
    seen: list[str] = []
    for seg in segments:
        if seg.speaker and seg.speaker not in seen:
            seen.append(seg.speaker)
    return seen


# ── Main transcription ────────────────────────────────────────────────────


async def transcribe(
    audio_url: str,
    language: str = "auto",
    speaker_detection: bool = True,
    response_format: str = "json",
) -> TranscribeResponse:
    """Full transcription pipeline using the injected engine."""
    engine = get_transcribe_engine()

    tmp_dir = Path(tempfile.mkdtemp(prefix="asr_"))
    try:
        source_ext = _infer_ext_from_url(audio_url) or ".mp3"
        source_path = tmp_dir / f"audio{source_ext}"
        await download_audio(audio_url, source_path)

        wav_path = _convert_to_wav(source_path)

        result: EngineResult = await engine.transcribe(
            wav_path, language, speaker_detection,
        )

        segments = [
            Segment(start=s.start, end=s.end, text=s.text, speaker=s.speaker)
            for s in result.segments
        ]

        if response_format == "srt":
            final_text = _format_as_srt(segments)
        elif response_format == "text":
            final_text = "\n".join(s.text for s in segments)
        else:
            final_text = result.full_text

        return TranscribeResponse(
            text=final_text,
            segments=segments if response_format == "json" else [],
            speakers=_collect_speakers(segments),
            language=result.language,
            duration_seconds=result.duration_seconds,
        )

    finally:
        try:
            shutil.rmtree(tmp_dir)
        except Exception:
            pass
