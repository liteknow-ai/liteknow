"""Tests for the WhisperX transcription wrapper.

WhisperX model loading requires GPU, so these tests use mocking.
"""

from unittest.mock import MagicMock, patch

import pytest

from plugin_audio_transcription.transcribe import (
    get_model,
    transcribe_audio,
    unload_model,
)


class TestGetModel:
    def teardown_method(self):
        """Reset the singleton after each test."""
        import plugin_audio_transcription.transcribe as m

        m._model = None

    def test_get_model_creates_new_instance(self):
        with patch("whisperx.load_model") as mock_load:
            mock_load.return_value = MagicMock()

            model = get_model(model_size="tiny", device="cpu", compute_type="float32")

            assert model is not None
            mock_load.assert_called_once_with(
                "tiny", device="cpu", compute_type="float32", language=None
            )

    def test_get_model_reuses_singleton(self):
        import plugin_audio_transcription.transcribe as m

        with patch("whisperx.load_model") as mock_load:
            mock_instance = MagicMock()
            mock_load.return_value = mock_instance

            m._model = None  # Reset
            model1 = get_model()
            model2 = get_model()

            assert model1 is model2  # Same instance
            mock_load.assert_called_once()  # Only loaded once

    def test_get_model_with_language(self):
        with patch("whisperx.load_model") as mock_load:
            mock_load.return_value = MagicMock()

            get_model(language="zh")

            call_kwargs = mock_load.call_args[1]
            assert call_kwargs["language"] == "zh"


class TestTranscribeAudio:
    @pytest.mark.asyncio
    async def test_transcribe_returns_cleaned_segments(self, tmp_path):
        audio_file = tmp_path / "test.wav"
        audio_file.write_text("fake")

        with patch("plugin_audio_transcription.transcribe.get_model") as mock_get:
            mock_model = MagicMock()
            mock_model.transcribe.return_value = {
                "segments": [
                    {"start": 0.0, "end": 1.0, "text": " hello ", "extra": "ignored"},
                    {"start": 1.0, "end": 2.0, "text": " world ", "extra": "ignored"},
                ],
                "language": "en",
            }
            mock_get.return_value = mock_model

            segments, full_text, lang = await transcribe_audio(
                audio_file, language="en", device="cpu"
            )

            assert len(segments) == 2
            assert segments[0] == {"start": 0.0, "end": 1.0, "text": "hello"}
            assert segments[1] == {"start": 1.0, "end": 2.0, "text": "world"}
            assert full_text == "helloworld"
            assert lang == "en"

    @pytest.mark.asyncio
    async def test_transcribe_with_auto_language(self, tmp_path):
        audio_file = tmp_path / "test.wav"
        audio_file.write_text("fake")

        with patch("plugin_audio_transcription.transcribe.get_model") as mock_get:
            mock_model = MagicMock()
            mock_model.transcribe.return_value = {
                "segments": [{"start": 0.0, "end": 1.0, "text": "你好"}],
                "language": "zh",
            }
            mock_get.return_value = mock_model

            segments, full_text, lang = await transcribe_audio(
                audio_file, language="auto", device="cpu"
            )

            assert lang == "zh"
            assert full_text == "你好"


class TestUnloadModel:
    def teardown_method(self):
        import plugin_audio_transcription.transcribe as m

        m._model = None

    def test_unload_clears_model(self):
        import plugin_audio_transcription.transcribe as m

        m._model = MagicMock()

        with patch("torch.cuda.empty_cache"):
            unload_model()

        assert m._model is None

    def test_unload_when_no_model(self):
        import plugin_audio_transcription.transcribe as m

        m._model = None
        unload_model()  # Should not raise

    def test_unload_frees_gpu_cache(self):
        import plugin_audio_transcription.transcribe as m

        m._model = MagicMock()

        with patch("torch.cuda.empty_cache") as mock_ec:
            unload_model()
            mock_ec.assert_called_once()
