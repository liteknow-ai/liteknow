"""WhisperX transcription wrapper."""

import logging
from pathlib import Path

logger = logging.getLogger(__name__)

# Lazy-loaded model singleton
_model = None


def get_model(model_size: str = "small", device: str = "cuda",
              compute_type: str = "float16", language: str | None = None):
    """Get or create the WhisperX model singleton."""
    global _model
    if _model is None:
        import whisperx
        logger.info("Loading WhisperX model: size=%s device=%s compute_type=%s",
                     model_size, device, compute_type)
        _model = whisperx.load_model(
            model_size,
            device=device,
            compute_type=compute_type,
            language=language,
        )
    return _model


def unload_model():
    """Unload the WhisperX model and free GPU memory."""
    global _model
    if _model is not None:
        import torch
        del _model
        _model = None
        torch.cuda.empty_cache()
        logger.info("WhisperX model unloaded, GPU memory freed")


async def transcribe_audio(audio_path: Path, language: str,
                           device: str = "cuda") -> tuple:
    """Run WhisperX transcription.

    Returns:
        (segments, transcript_text, detected_language)
        segments: list of dicts with start, end, text keys
    """
    model = get_model(language=language if language != "auto" else None,
                      device=device)

    transcribe_kwargs = {"batch_size": 16}
    if language and language not in ("auto", "multilingual"):
        transcribe_kwargs["language"] = language

    result = model.transcribe(str(audio_path), **transcribe_kwargs)

    segments = result.get("segments", [])
    detected_language = result.get("language", language or "zh")

    cleaned = []
    for seg in segments:
        cleaned.append({
            "start": float(seg.get("start", 0)),
            "end": float(seg.get("end", 0)),
            "text": seg.get("text", "").strip(),
        })

    full_text = "".join(s["text"] for s in cleaned)
    return cleaned, full_text, detected_language
