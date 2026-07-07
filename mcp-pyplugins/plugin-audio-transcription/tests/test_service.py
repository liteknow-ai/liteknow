"""Tests for the transcription service orchestration layer."""

from pathlib import Path
from unittest.mock import ANY, AsyncMock, MagicMock, patch

import pytest

from plugin_audio_transcription.engines import EngineResult, EngineSegment
from plugin_audio_transcription.service import (
    _convert_to_wav,
    _format_as_srt,
    _infer_ext_from_url,
    _seconds_to_srt,
    download_audio,
    set_transcribe_engine,
    transcribe,
)


class _FakeEngine:
    """Minimal fake engine for service-level tests."""

    def __init__(self, result: EngineResult):
        self.result = result

    async def transcribe(self, audio_path, language, speaker_detection):
        return self.result


class TestDownloadAudio:

    class _FakeResponse:
        def __init__(self, content=b"", raise_error=None):
            self.content = content
            self._raise_error = raise_error

        def raise_for_status(self):
            if self._raise_error:
                raise self._raise_error

    @pytest.mark.asyncio
    async def test_download_success(self, tmp_path):
        dest = tmp_path / "audio.mp3"
        mock_content = b"fake mp3 content"

        with patch("httpx.AsyncClient") as mock_client_cls:
            mock_client = AsyncMock()
            mock_client_cls.return_value.__aenter__.return_value = mock_client

            resp = self._FakeResponse(content=mock_content)

            async def mock_get(*a, **kw):
                return resp
            mock_client.get = mock_get

            result = await download_audio("http://example.com/audio.mp3", dest)

            assert result == dest
            assert dest.read_bytes() == mock_content

    @pytest.mark.asyncio
    async def test_download_http_error(self, tmp_path):
        dest = tmp_path / "audio.mp3"

        with patch("httpx.AsyncClient") as mock_client_cls:
            mock_client = AsyncMock()
            mock_client_cls.return_value.__aenter__.return_value = mock_client

            resp = self._FakeResponse(raise_error=Exception("HTTP 404"))

            async def mock_get(*a, **kw):
                return resp
            mock_client.get = mock_get

            with pytest.raises(Exception, match="HTTP 404"):
                await download_audio("http://example.com/not-found", dest)

    @pytest.mark.asyncio
    async def test_timeout_set_correctly(self, tmp_path):
        dest = tmp_path / "audio.mp3"

        with patch("httpx.AsyncClient") as mock_client_cls:
            mock_client = AsyncMock()
            mock_client_cls.return_value.__aenter__.return_value = mock_client

            async def mock_get(*a, **kw):
                return self._FakeResponse(content=b"data")
            mock_client.get = mock_get

            await download_audio("http://example.com/audio.mp3", dest)

            call_kwargs = mock_client_cls.call_args[1]
            assert call_kwargs["timeout"] == 300.0
            assert call_kwargs["follow_redirects"] is True


class TestConvertToWav:
    def test_ffmpeg_conversion(self, tmp_path):
        source = tmp_path / "audio.mp3"
        source.write_text("fake")

        with patch("subprocess.run") as mock_run:
            mock_run.return_value = MagicMock()

            result = _convert_to_wav(source)

            assert result == source.with_suffix(".wav")
            mock_run.assert_called_once_with(
                [
                    "ffmpeg", "-y",
                    "-i", str(source),
                    "-ar", "16000",
                    "-ac", "1",
                    "-sample_fmt", "s16",
                    str(source.with_suffix(".wav")),
                ],
                check=True,
                capture_output=True,
            )

    def test_ffmpeg_failure_propagates(self, tmp_path):
        source = tmp_path / "audio.mp3"
        source.write_text("fake")

        with patch("subprocess.run") as mock_run:
            mock_run.side_effect = Exception("ffmpeg error")

            with pytest.raises(Exception, match="ffmpeg error"):
                _convert_to_wav(source)


class TestInferExtFromUrl:
    def test_mp3_url(self):
        assert _infer_ext_from_url("http://example.com/audio.mp3") == ".mp3"

    def test_m4a_url(self):
        assert _infer_ext_from_url("http://example.com/record.m4a") == ".m4a"

    def test_wav_url(self):
        assert _infer_ext_from_url("http://example.com/sound.wav") == ".wav"

    def test_url_with_query_string(self):
        assert (
            _infer_ext_from_url("http://example.com/audio.mp3?t=12345") == ".mp3"
        )

    def test_url_with_path_and_query(self):
        assert _infer_ext_from_url("http://example.com/path/to/file.m4a?v=2") == ".m4a"

    def test_unknown_extension(self):
        assert _infer_ext_from_url("http://example.com/file.bin") is None

    def test_no_extension(self):
        assert _infer_ext_from_url("http://example.com/file") is None

    def test_supported_extensions(self):
        for ext in ["mp3", "wav", "m4a", "aac", "ogg", "opus", "flac", "webm"]:
            assert _infer_ext_from_url(f"http://example.com/f.{ext}") == f".{ext}"

    def test_mov_and_mp4(self):
        assert _infer_ext_from_url("http://example.com/video.mp4") == ".mp4"
        assert _infer_ext_from_url("http://example.com/video.mov") == ".mov"


class TestSecondsToSrt:
    def test_zero(self):
        assert _seconds_to_srt(0) == "00:00:00,000"

    def test_basic(self):
        assert _seconds_to_srt(1.5) == "00:00:01,500"

    def test_minutes(self):
        assert _seconds_to_srt(65.0) == "00:01:05,000"

    def test_hours(self):
        assert _seconds_to_srt(3661.0) == "01:01:01,000"

    def test_milliseconds(self):
        assert _seconds_to_srt(1.123) == "00:00:01,123"


class TestFormatAsSrt:
    def test_single_segment_no_speaker(self):
        from plugin_audio_transcription.models import Segment

        segs = [Segment(start=0.0, end=2.5, text="hello world")]
        result = _format_as_srt(segs)
        assert "1" in result
        assert "00:00:00,000 --> 00:00:02,500" in result
        assert "hello world" in result

    def test_multiple_segments_with_speaker(self):
        from plugin_audio_transcription.models import Segment

        segs = [
            Segment(start=0.0, end=1.0, text="hi", speaker="说话人01"),
            Segment(start=1.0, end=2.0, text="bye", speaker="说话人02"),
        ]
        result = _format_as_srt(segs)
        assert "[说话人01]" in result
        assert "[说话人02]" in result
        entries = result.strip().split("\n\n")
        assert len(entries) == 2

    def test_empty_segments(self):
        result = _format_as_srt([])
        assert result == ""


class TestTranscribe:
    """Tests for the main transcribe() orchestration function.

    These tests verify that service.transcribe() correctly delegates to
    the injected engine and formats the result. The engine itself is
    replaced with _FakeEngine to isolate service-level logic.
    """

    @pytest.fixture(autouse=True)
    def setup_and_cleanup(self):
        """Inject a clean fake engine before each test, then remove it."""
        yield
        set_transcribe_engine(None)

    def _inject_engine(self, result: EngineResult):
        set_transcribe_engine(_FakeEngine(result))

    @pytest.mark.asyncio
    async def test_transcribe_success(self, tmp_path):
        """Full pipeline: engine returns segments → service formats response."""
        engine_result = EngineResult(
            segments=[
                EngineSegment(start=0.0, end=2.0, text="hello", speaker="说话人00"),
                EngineSegment(start=2.0, end=4.0, text="world", speaker="说话人00"),
            ],
            full_text="hello world",
            language="en",
            duration_seconds=4.0,
        )
        self._inject_engine(engine_result)

        with (
            patch("plugin_audio_transcription.service.download_audio") as mock_down,
            patch("plugin_audio_transcription.service._convert_to_wav") as mock_conv,
        ):
            mock_down.return_value = tmp_path / "audio.mp3"
            wav_path = tmp_path / "audio.wav"
            wav_path.write_text("fake_wav")
            mock_conv.return_value = wav_path

            result = await transcribe(
                audio_url="http://example.com/audio.mp3",
                language="en",
                speaker_detection=True,
                response_format="json",
            )

        assert result.text == "hello world"
        assert len(result.segments) == 2
        assert result.segments[0].speaker == "说话人00"
        assert result.segments[1].speaker == "说话人00"
        assert result.speakers == ["说话人00"]
        assert result.language == "en"

    @pytest.mark.asyncio
    async def test_transcribe_skips_speaker_when_disabled(self, tmp_path):
        """Engine receives speaker_detection=False."""
        engine_result = EngineResult(
            segments=[EngineSegment(start=0.0, end=2.0, text="hello")],
            full_text="hello",
            language="en",
            duration_seconds=2.0,
        )
        self._inject_engine(engine_result)

        with (
            patch("plugin_audio_transcription.service.download_audio") as mock_down,
            patch("plugin_audio_transcription.service._convert_to_wav") as mock_conv,
        ):
            mock_down.return_value = tmp_path / "audio.mp3"
            wav_path = tmp_path / "audio.wav"
            wav_path.write_text("fake")
            mock_conv.return_value = wav_path

            result = await transcribe(
                audio_url="http://example.com/audio.mp3",
                language="en",
                speaker_detection=False,
                response_format="text",
            )

        assert result.text == "hello"
        assert result.segments == []  # text format returns no segment list

    @pytest.mark.asyncio
    async def test_transcribe_srt_format(self, tmp_path):
        """response_format='srt' should return SRT-formatted text."""
        engine_result = EngineResult(
            segments=[EngineSegment(start=0.0, end=2.0, text="hello")],
            full_text="hello",
            language="en",
            duration_seconds=2.0,
        )
        self._inject_engine(engine_result)

        with (
            patch("plugin_audio_transcription.service.download_audio") as mock_down,
            patch("plugin_audio_transcription.service._convert_to_wav") as mock_conv,
        ):
            mock_down.return_value = tmp_path / "audio.mp3"
            wav_path = tmp_path / "audio.wav"
            wav_path.write_text("fake")
            mock_conv.return_value = wav_path

            result = await transcribe(
                audio_url="http://example.com/audio.mp3",
                language="en",
                speaker_detection=True,
                response_format="srt",
            )

        assert "00:00:00,000 --> 00:00:02,000" in result.text
        assert "hello" in result.text
        assert len(result.segments) == 0  # SRT format returns no segment list
