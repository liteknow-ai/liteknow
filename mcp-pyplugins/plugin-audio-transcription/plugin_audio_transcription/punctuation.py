"""Punctuation restoration for ASR output."""

import logging
import re

logger = logging.getLogger(__name__)

_punctuator_model = None


def _get_punctuator():
    """Lazy-load the WhisperX punctuator model."""
    global _punctuator_model
    if _punctuator_model is None:
        from whisperx.utils import PunctuationModel
        _punctuator_model = PunctuationModel()
    return _punctuator_model


def contains_chinese(text: str) -> bool:
    return bool(re.search(r"[一-鿿㐀-䶿]", text))


def restore_punctuation(segments: list[dict],
                        language: str) -> list[dict]:
    """Restore punctuation for each segment."""
    if language == "en":
        return _punctuate(segments)

    try:
        model = _get_punctuator()
        texts = [s["text"] for s in segments]
        punctuated = model.punctuate(texts)
        for seg, punct_text in zip(segments, punctuated):
            seg["text"] = _clean(punct_text)
    except Exception as e:
        logger.warning("Punctuation restoration failed: %s", e)

    return segments


def _punctuate(segments: list[dict]) -> list[dict]:
    try:
        model = _get_punctuator()
        texts = [s["text"] for s in segments]
        punctuated = model.punctuate(texts)
        for seg, punct_text in zip(segments, punctuated):
            seg["text"] = _clean(punct_text)
    except Exception as e:
        logger.warning("Punctuation restoration failed: %s", e)
    return segments


def _clean(text: str) -> str:
    text = re.sub(r"\s+([，。？！、；：,.?!;:])", r"\1", text)
    text = re.sub(r"([，。？！、；：,.?!;:])\s*", r"\1", text)
    return text.strip()
