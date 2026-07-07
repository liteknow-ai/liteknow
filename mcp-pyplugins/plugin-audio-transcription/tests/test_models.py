"""Tests for Pydantic models."""

from pydantic import ValidationError
import pytest

from plugin_audio_transcription.models import (
    AsyncSubmitResponse,
    AsyncTaskStatus,
    Segment,
    TranscribeRequest,
    TranscribeResponse,
)


class TestTranscribeRequest:
    def test_minimal_request(self):
        """Only audio_url is required."""
        req = TranscribeRequest(audio_url="http://example.com/audio.mp3")
        assert req.audio_url == "http://example.com/audio.mp3"
        assert req.language == "auto"
        assert req.speaker_detection is True
        assert req.response_format == "json"

    def test_all_fields(self):
        req = TranscribeRequest(
            audio_url="http://example.com/audio.mp3",
            language="zh",
            speaker_detection=False,
            response_format="srt",
        )
        assert req.language == "zh"
        assert req.speaker_detection is False
        assert req.response_format == "srt"

    def test_missing_audio_url_raises(self):
        with pytest.raises(ValidationError):
            TranscribeRequest()

    def test_invalid_language_accepted(self):
        """Any string is accepted for language (validated at service level)."""
        req = TranscribeRequest(audio_url="http://example.com/a.mp3", language="invalid")
        assert req.language == "invalid"


class TestSegment:
    def test_minimal_segment(self):
        seg = Segment(start=0.0, end=1.0, text="hello")
        assert seg.start == 0.0
        assert seg.end == 1.0
        assert seg.text == "hello"
        assert seg.speaker is None

    def test_segment_with_speaker(self):
        seg = Segment(start=0.0, end=1.0, text="hello", speaker="说话人01")
        assert seg.speaker == "说话人01"

    def test_negative_start(self):
        """Negative start is allowed (Pydantic doesn't constrain floats)."""
        seg = Segment(start=-1.0, end=1.0, text="neg")
        assert seg.start == -1.0


class TestTranscribeResponse:
    def test_minimal_response(self):
        resp = TranscribeResponse(text="hello world")
        assert resp.text == "hello world"
        assert resp.segments == []
        assert resp.speakers == []
        assert resp.language == ""
        assert resp.duration_seconds == 0.0

    def test_with_segments_and_speakers(self):
        segs = [
            Segment(start=0.0, end=1.0, text="hello", speaker="A"),
            Segment(start=1.0, end=2.0, text="world", speaker="B"),
        ]
        resp = TranscribeResponse(
            text="hello world",
            segments=segs,
            speakers=["A", "B"],
            language="en",
            duration_seconds=2.0,
        )
        assert len(resp.segments) == 2
        assert resp.speakers == ["A", "B"]
        assert resp.duration_seconds == 2.0

    def test_missing_text_raises(self):
        with pytest.raises(ValidationError):
            TranscribeResponse()


class TestAsyncSubmitResponse:
    def test_default_status(self):
        resp = AsyncSubmitResponse(task_id="asr-abc123")
        assert resp.task_id == "asr-abc123"
        assert resp.status == "pending"

    def test_custom_status(self):
        resp = AsyncSubmitResponse(task_id="asr-xyz", status="running")
        assert resp.status == "running"


class TestAsyncTaskStatus:
    def test_pending(self):
        status = AsyncTaskStatus(task_id="t1", status="pending")
        assert status.progress == 0.0
        assert status.result is None
        assert status.error is None

    def test_completed(self):
        result = TranscribeResponse(text="done")
        status = AsyncTaskStatus(
            task_id="t1", status="completed", progress=100.0, result=result
        )
        assert status.status == "completed"
        assert status.result is not None
        assert status.result.text == "done"

    def test_failed(self):
        status = AsyncTaskStatus(task_id="t1", status="failed", error="timeout")
        assert status.error == "timeout"
