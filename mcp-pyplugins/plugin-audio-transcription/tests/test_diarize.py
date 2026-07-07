"""Tests for the speaker diarization wrapper.

Requires pyannote.audio / WhisperX DiarizationPipeline, so tests are mocked.
"""

from unittest.mock import MagicMock, patch

import pytest

from plugin_audio_transcription.diarize import diarize_speakers


class MockSegment:
    """Mock for pyannote Segment with start/end."""

    def __init__(self, start, end):
        self.start = start
        self.end = end


class TestDiarizeSpeakers:
    @pytest.mark.asyncio
    async def test_diarize_returns_segments(self, tmp_path):
        audio_file = tmp_path / "test.wav"
        audio_file.write_text("fake")

        with patch("whisperx.DiarizationPipeline") as mock_pipeline_cls:
            mock_pipeline = MagicMock()

            # Mock the diarization iterable
            def itertracks(yield_label=True):
                segments_data = [
                    (MockSegment(0.0, 2.0), "SPEAKER_00", None),
                    (MockSegment(2.0, 4.0), "SPEAKER_01", None),
                ]
                for seg, speaker, _ in segments_data:
                    yield seg, speaker, _

            mock_diarization = MagicMock()
            mock_diarization.itertracks = itertracks

            mock_pipeline.return_value = mock_diarization
            mock_pipeline_cls.return_value = mock_pipeline

            result = await diarize_speakers(audio_file, device="cpu")

            assert len(result) == 2
            assert result[0] == {"start": 0.0, "end": 2.0, "speaker": "SPEAKER_00"}
            assert result[1] == {"start": 2.0, "end": 4.0, "speaker": "SPEAKER_01"}

    @pytest.mark.asyncio
    async def test_diarize_failure_returns_empty_list(self, tmp_path):
        audio_file = tmp_path / "test.wav"
        audio_file.write_text("fake")

        with patch("whisperx.DiarizationPipeline") as mock_pipeline_cls:
            mock_pipeline_cls.side_effect = RuntimeError("No auth token")

            result = await diarize_speakers(audio_file, device="cpu")

            assert result == []

    @pytest.mark.asyncio
    async def test_single_speaker(self, tmp_path):
        audio_file = tmp_path / "test.wav"
        audio_file.write_text("fake")

        with patch("whisperx.DiarizationPipeline") as mock_pipeline_cls:
            mock_pipeline = MagicMock()

            def itertracks(yield_label=True):
                for seg, spk in [
                    (MockSegment(0.0, 3.0), "SPEAKER_00"),
                    (MockSegment(3.0, 6.0), "SPEAKER_00"),
                ]:
                    yield seg, spk, None

            mock_diarization = MagicMock()
            mock_diarization.itertracks = itertracks
            mock_pipeline.return_value = mock_diarization
            mock_pipeline_cls.return_value = mock_pipeline

            result = await diarize_speakers(audio_file, device="cpu")

            assert len(result) == 2
            assert all(s["speaker"] == "SPEAKER_00" for s in result)
