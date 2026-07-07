"""Tests for the transcription engine abstraction layer.

Verifies the engine factory, interface contract, and mocked engine implementations.
No real models are loaded — all engines are mocked at the import level.
"""

import pytest

from plugin_audio_transcription.engines import (
    EngineResult,
    EngineSegment,
    TranscriptionEngine,
    create_engine,
)
from plugin_audio_transcription.engines.base import estimate_duration


class TestEngineSegment:
    def test_minimal_segment(self):
        seg = EngineSegment(start=0.0, end=1.0, text="hello")
        assert seg.start == 0.0
        assert seg.end == 1.0
        assert seg.text == "hello"
        assert seg.speaker is None

    def test_segment_with_speaker(self):
        seg = EngineSegment(start=0.0, end=2.0, text="hi", speaker="说话人01")
        assert seg.speaker == "说话人01"

    def test_default_values(self):
        seg = EngineSegment(start=0.0, end=0.0, text="")
        assert seg.speaker is None


class TestEngineResult:
    def test_empty_result(self):
        result = EngineResult(segments=[], full_text="", language="zh")
        assert result.segments == []
        assert result.full_text == ""
        assert result.language == "zh"
        assert result.duration_seconds == 0.0

    def test_with_segments(self):
        segs = [EngineSegment(start=0.0, end=1.0, text="hello")]
        result = EngineResult(
            segments=segs,
            full_text="hello",
            language="en",
            duration_seconds=1.0,
        )
        assert len(result.segments) == 1
        assert result.full_text == "hello"
        assert result.duration_seconds == 1.0


class TestEstimateDuration:
    def test_estimate_from_wav_size(self, tmp_path):
        wav = tmp_path / "test.wav"
        wav.write_bytes(b"\x00" * 32000)  # 1 second of 16kHz mono s16
        assert estimate_duration(wav) == pytest.approx(1.0, rel=0.1)

    def test_missing_file(self):
        from pathlib import Path
        assert estimate_duration(Path("/nonexistent/file.wav")) == 0.0


class TestCreateEngine:
    def test_create_funasr_engine(self):
        engine = create_engine("funasr")
        assert isinstance(engine, TranscriptionEngine)
        assert type(engine).__name__ == "FunASREngine"

    def test_create_whisperx_engine(self):
        engine = create_engine("whisperx")
        assert isinstance(engine, TranscriptionEngine)
        assert type(engine).__name__ == "WhisperXEngine"

    def test_unknown_engine_raises(self):
        with pytest.raises(ValueError, match="Unknown transcription engine"):
            create_engine("nonexistent")


class TestWhisperXEngineMocked:
    """Test WhisperXEngine with all dependencies mocked.

    Since get_model/unload_model are lazy-imported inside methods,
    we patch at the source module (plugin_audio_transcription.transcribe).
    """

    @pytest.mark.asyncio
    async def test_initialize_and_cleanup(self, mocker):
        """Engine lifecycle without loading real models."""
        mocker.patch("plugin_audio_transcription.transcribe.get_model")
        mocker.patch("plugin_audio_transcription.transcribe.unload_model")

        engine = create_engine("whisperx")
        await engine.initialize({"device": "cpu", "whisperx_model_size": "tiny"})
        await engine.cleanup()

    @pytest.mark.asyncio
    async def test_transcribe_with_mocked_pipeline(self, mocker, tmp_path):
        """transcribe() returns EngineResult with correct fields."""
        mocker.patch("plugin_audio_transcription.transcribe.get_model")

        fake_segments = [{"start": 0.0, "end": 2.0, "text": "hello"}]
        mock_transcribe = mocker.patch(
            "plugin_audio_transcription.transcribe.transcribe_audio",
            return_value=(fake_segments, "hello", "en"),
        )
        mocker.patch(
            "plugin_audio_transcription.diarize.diarize_speakers",
            return_value=[],
        )
        mocker.patch(
            "plugin_audio_transcription.punctuation.restore_punctuation",
            side_effect=lambda segs, lang: segs,
        )

        wav = tmp_path / "audio.wav"
        wav.write_bytes(b"\x00" * 32000)  # 1s of audio

        engine = create_engine("whisperx")
        await engine.initialize({"device": "cpu", "whisperx_model_size": "tiny"})
        result = await engine.transcribe(wav, language="en", speaker_detection=False)

        assert len(result.segments) == 1
        assert result.segments[0].text == "hello"
        assert result.full_text == "hello"
        assert result.language == "en"
        mock_transcribe.assert_called_once()

        await engine.cleanup()


class TestFunASREngineMocked:
    """Test FunASREngine with funasr import mocked.

    funasr.AutoModel is lazy-imported inside initialize(),
    so we patch funasr.AutoModel directly (fake module injected in conftest).
    """

    @pytest.mark.asyncio
    async def test_initialize_creates_model(self, mocker):
        """initialize() calls funasr.AutoModel constructor."""
        mock_auto_model = mocker.patch("funasr.AutoModel")

        engine = create_engine("funasr")

        # Inject a second spy on the instance's generate for later assertions
        mock_instance = mock_auto_model.return_value

        await engine.initialize({"device": "cpu", "funasr_model": "paraformer-zh"})

        mock_auto_model.assert_called_once_with(
            model="paraformer-zh",
            vad_model="fsmn-vad",
            punc_model="ct-punc",
            spk_model="cam++",
            spk_mode="punc_segment",
            device="cpu",
        )
        await engine.cleanup()

    @pytest.mark.asyncio
    async def test_transcribe_returns_segments(self, mocker, tmp_path):
        """transcribe() parses FunASR output into EngineResult."""
        mock_auto_model = mocker.patch("funasr.AutoModel")
        mock_instance = mock_auto_model.return_value
        mock_instance.generate.return_value = [
            {
                "text": "今天天气不错。",
                "sentence_info": [
                    {"start": 0, "end": 1500, "text": "今天天气不错。", "spk": 0},
                ],
            }
        ]

        wav = tmp_path / "audio.wav"
        wav.write_bytes(b"\x00" * 64000)  # 2s of audio

        engine = create_engine("funasr")
        await engine.initialize({"device": "cpu"})
        result = await engine.transcribe(wav, language="zh", speaker_detection=True)

        assert len(result.segments) == 1
        assert result.segments[0].text == "今天天气不错。"
        assert result.segments[0].start == 0.0
        assert result.segments[0].end == 1.5
        assert result.segments[0].speaker == "说话人0"
        assert result.language == "zh"

        await engine.cleanup()

    @pytest.mark.asyncio
    async def test_transcribe_no_speaker_detection(self, mocker, tmp_path):
        """When speaker_detection=False, speaker field should be None."""
        mock_auto_model = mocker.patch("funasr.AutoModel")
        mock_instance = mock_auto_model.return_value
        mock_instance.generate.return_value = [
            {
                "text": "hello world",
                "sentence_info": [
                    {"start": 0, "end": 1000, "text": "hello world", "spk": 0},
                ],
            }
        ]

        wav = tmp_path / "audio.wav"
        wav.write_bytes(b"\x00" * 32000)

        engine = create_engine("funasr")
        await engine.initialize({"device": "cpu"})
        result = await engine.transcribe(wav, language="zh", speaker_detection=False)

        assert result.segments[0].speaker is None
        await engine.cleanup()

    @pytest.mark.asyncio
    async def test_transcribe_fallback_no_sentence_info(self, mocker, tmp_path):
        """When sentence_info is empty, fall back to text field."""
        mock_auto_model = mocker.patch("funasr.AutoModel")
        mock_instance = mock_auto_model.return_value
        mock_instance.generate.return_value = [
            {
                "text": "fallback text",
                "sentence_info": [],
            }
        ]

        wav = tmp_path / "audio.wav"
        wav.write_bytes(b"\x00" * 32000)

        engine = create_engine("funasr")
        await engine.initialize({"device": "cpu"})
        result = await engine.transcribe(wav, language="zh", speaker_detection=False)

        assert len(result.segments) == 1
        assert result.segments[0].text == "fallback text"
        await engine.cleanup()
