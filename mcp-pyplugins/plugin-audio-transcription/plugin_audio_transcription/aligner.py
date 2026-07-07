"""Timestamp alignment + speaker labeling.

Aligns WhisperX transcription segments with pyannote diarization output,
assigning speaker labels based on time overlap.
"""

import logging

logger = logging.getLogger(__name__)


def align_speakers(segments: list[dict],
                   diarization: list[dict]) -> list[dict]:
    """Merge diarization speaker labels into transcription segments."""
    if not diarization:
        return segments

    for seg in segments:
        seg_start = seg["start"]
        seg_end = seg["end"]
        seg_len = seg_end - seg_start

        best_speaker = None
        best_overlap = 0.0

        for dseg in diarization:
            speaker = dseg.get("speaker")
            if speaker is None:
                continue
            overlap_start = max(seg_start, dseg["start"])
            overlap_end = min(seg_end, dseg["end"])
            overlap = max(0.0, overlap_end - overlap_start)

            if overlap > best_overlap:
                best_overlap = overlap
                best_speaker = speaker

        if best_speaker and best_overlap / seg_len >= 0.2:
            seg["speaker"] = _format_speaker(best_speaker)
        else:
            seg["speaker"] = None

    return segments


def _format_speaker(raw: str) -> str:
    """Format speaker label for display."""
    if raw.upper().startswith("SPEAKER_"):
        num = raw.split("_")[-1]
        return f"说话人{num}"
    return raw
