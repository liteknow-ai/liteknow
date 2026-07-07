"""FunASR transcription engine — Alibaba DAMO Academy speech recognition.

Uses the funasr package with paraformer-zh model for Chinese ASR,
fsmn-vad for voice activity detection, ct-punc for punctuation,
and cam++ for speaker diarization.
"""

import logging
from pathlib import Path
from typing import Optional

from .base import EngineResult, EngineSegment, TranscriptionEngine, estimate_duration

logger = logging.getLogger(__name__)


class FunASREngine(TranscriptionEngine):
    """FunASR-based transcription engine.

    Defaults to paraformer-zh on CPU. Supports speaker diarization
    via the cam++ model (requires hdbscan).
    """

    def __init__(self):
        self._model = None
        self._device = "cpu"

    async def initialize(self, config: dict) -> None:
        """Load FunASR AutoModel with VAD, punctuation, and optional speaker model."""
        self._device = config.get("device", "cpu")
        model_name = config.get("funasr_model", "paraformer-zh")
        use_spk = config.get("funasr_speaker_diarization", True)

        logger.info(
            "Initializing FunASR engine: model=%s device=%s spk=%s",
            model_name, self._device, use_spk,
        )

        from funasr import AutoModel

        self._model = AutoModel(
            model=model_name,
            vad_model="fsmn-vad",
            punc_model="ct-punc",
            spk_model="cam++" if use_spk else None,
            spk_mode="punc_segment",
            device=self._device,
        )

        logger.info("FunASR engine initialized")

    async def transcribe(
        self,
        audio_path: Path,
        language: str = "auto",
        speaker_detection: bool = True,
    ) -> EngineResult:
        """Transcribe audio using FunASR."""
        if self._model is None:
            raise RuntimeError("FunASR engine not initialized, call initialize() first")

        logger.info("FunASR transcribing: %s", audio_path)

        result = self._model.generate(
            input=str(audio_path),
            batch_size_s=300,
            sentence_timestamp=True,
        )

        if not result:
            return EngineResult(segments=[], full_text="", language="zh", duration_seconds=0.0)

        data = result[0]
        raw_text = data.get("text", "")
        sentence_info = data.get("sentence_info", [])

        # Clean SenseVoice-style tags if present (e.g. <|zh|><|HAPPY|>)
        try:
            from funasr.utils.postprocess_utils import rich_transcription_postprocess

            raw_text = rich_transcription_postprocess(raw_text)
        except ImportError:
            pass

        segments: list[EngineSegment] = []
        for seg in sentence_info:
            start_ms = seg.get("start", 0)
            end_ms = seg.get("end", 0)
            spk = seg.get("spk") if speaker_detection else None
            segments.append(
                EngineSegment(
                    start=float(start_ms) / 1000.0,
                    end=float(end_ms) / 1000.0,
                    text=seg.get("text", "").strip(),
                    speaker=f"说话人{spk}" if spk is not None else None,
                )
            )

        if not segments:
            # Fallback: create one segment from full text
            segments.append(EngineSegment(start=0.0, end=0.0, text=raw_text.strip()))

        full_text = "".join(s.text for s in segments)

        return EngineResult(
            segments=segments,
            full_text=full_text,
            language="zh",  # paraformer-zh is Chinese-specific
            duration_seconds=round(estimate_duration(audio_path), 1),
        )

    async def cleanup(self) -> None:
        """Unload FunASR model and free memory."""
        if self._model is not None:
            logger.info("Cleaning up FunASR engine")
            self._model = None
            import gc

            import torch

            torch.cuda.empty_cache()
            gc.collect()
            logger.info("FunASR engine cleaned up")
