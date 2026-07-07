"""Speaker diarization using pyannote.audio (via WhisperX)."""

import logging
from pathlib import Path

logger = logging.getLogger(__name__)


async def diarize_speakers(audio_path: Path, device: str = "cuda") -> list[dict]:
    """Run speaker diarization on an audio file.

    Returns:
        List of {start, end, speaker} dicts.
    """
    import whisperx

    logger.info("Running speaker diarization on %s", audio_path)

    try:
        diarize_model = whisperx.DiarizationPipeline(
            use_auth_token=None,
            device=device,
        )

        diarization = diarize_model(str(audio_path))

        segments = []
        for seg, speaker, _ in diarization.itertracks(yield_label=True):
            segments.append({
                "start": float(seg.start),
                "end": float(seg.end),
                "speaker": speaker,
            })

        logger.info("Diarization complete: %d segments, %d speakers",
                     len(segments),
                     len({s["speaker"] for s in segments}))
        return segments
    except Exception as e:
        logger.warning("Diarization failed (will skip speaker labels): %s", e)
        return []
