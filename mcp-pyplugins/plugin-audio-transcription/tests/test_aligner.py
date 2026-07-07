"""Tests for speaker alignment logic (pure logic, no GPU needed)."""

from plugin_audio_transcription.aligner import align_speakers, _format_speaker


class TestAlignSpeakers:
    def test_empty_diarization_returns_segments_unchanged(self):
        segments = [{"start": 0.0, "end": 1.0, "text": "hello"}]
        result = align_speakers(segments, [])
        assert result == segments

    def test_speaker_assigned_with_full_overlap(self):
        segments = [{"start": 0.0, "end": 3.0, "text": "hello"}]
        diarization = [{"start": 0.0, "end": 3.0, "speaker": "SPEAKER_00"}]
        result = align_speakers(segments, diarization)
        assert result[0]["speaker"] == "说话人00"

    def test_best_speaker_chosen_by_overlap(self):
        """Segment overlaps two speakers, should pick the one with more overlap."""
        segments = [{"start": 1.0, "end": 5.0, "text": "hello"}]
        diarization = [
            {"start": 0.0, "end": 2.0, "speaker": "SPEAKER_00"},
            {"start": 2.0, "end": 6.0, "speaker": "SPEAKER_01"},
        ]
        result = align_speakers(segments, diarization)
        # SPEAKER_01 overlaps 3.0s (2.0-5.0), SPEAKER_00 overlaps 1.0s (1.0-2.0)
        assert result[0]["speaker"] == "说话人01"

    def test_overlap_at_threshold_is_assigned(self):
        """Overlap at or above 20% threshold should assign speaker."""
        segments = [{"start": 0.0, "end": 2.0, "text": "test"}]
        diarization = [{"start": 0.0, "end": 0.5, "speaker": "SPEAKER_00"}]
        result = align_speakers(segments, diarization)
        # overlap = 0.5s, seg_len = 2.0s, ratio = 0.25 >= 0.2 → assigned
        assert result[0]["speaker"] == "说话人00"

    def test_overlap_below_threshold_is_none(self):
        """Overlap below 20% threshold should not assign a speaker."""
        segments = [{"start": 10.0, "end": 10.3, "text": "tiny"}]
        diarization = [{"start": 0.0, "end": 10.05, "speaker": "SPEAKER_00"}]
        result = align_speakers(segments, diarization)
        # overlap = 0.05s, seg_len = 0.3s, ratio = 0.167 < 0.2
        assert result[0]["speaker"] is None

    def test_multiple_segments_mixed_speakers(self):
        segments = [
            {"start": 0.0, "end": 2.0, "text": "hello"},
            {"start": 2.0, "end": 4.0, "text": "world"},
            {"start": 4.0, "end": 6.0, "text": "bye"},
        ]
        # Diarization split at 2.5 so SPEAKER_01 clearly wins the middle segment
        diarization = [
            {"start": 0.0, "end": 2.5, "speaker": "SPEAKER_00"},
            {"start": 2.5, "end": 6.0, "speaker": "SPEAKER_01"},
        ]
        result = align_speakers(segments, diarization)
        assert result[0]["speaker"] == "说话人00"
        assert result[1]["speaker"] == "说话人01"
        assert result[2]["speaker"] == "说话人01"

    def test_no_speaker_field_in_diarization(self):
        """Diarization segments without speaker should be skipped."""
        segments = [{"start": 0.0, "end": 2.0, "text": "hello"}]
        diarization = [{"start": 0.0, "end": 2.0}]  # no "speaker" key
        result = align_speakers(segments, diarization)
        assert result[0].get("speaker") is None

    def test_mixed_diarization_some_no_speaker(self):
        """Some diarization entries have speaker, some don't."""
        segments = [{"start": 0.0, "end": 5.0, "text": "hello"}]
        diarization = [
            {"start": 0.0, "end": 2.0},  # no speaker key
            {"start": 2.0, "end": 5.0, "speaker": "SPEAKER_00"},  # has speaker
        ]
        result = align_speakers(segments, diarization)
        assert result[0]["speaker"] == "说话人00"

    def test_exact_boundary_overlap(self):
        """Overlap at exactly 0 should not assign speaker."""
        segments = [{"start": 5.0, "end": 6.0, "text": "test"}]
        diarization = [{"start": 0.0, "end": 5.0, "speaker": "SPEAKER_00"}]
        result = align_speakers(segments, diarization)
        # overlap = 0 (5.0 - max(5.0, 5.0) = 0)
        assert result[0]["speaker"] is None

    def test_all_diarization_no_speaker(self):
        segments = [{"start": 0.0, "end": 5.0, "text": "hello"}]
        diarization = [
            {"start": 0.0, "end": 2.0},
            {"start": 2.0, "end": 5.0},
        ]
        result = align_speakers(segments, diarization)
        assert result[0].get("speaker") is None


class TestFormatSpeaker:
    def test_speaker_00(self):
        assert _format_speaker("SPEAKER_00") == "说话人00"

    def test_speaker_01(self):
        assert _format_speaker("SPEAKER_01") == "说话人01"

    def test_speaker_99(self):
        assert _format_speaker("SPEAKER_99") == "说话人99"

    def test_not_speaker_format(self):
        assert _format_speaker("Unknown") == "Unknown"

    def test_lowercase_speaker(self):
        assert _format_speaker("speaker_00") == "说话人00"

    def test_empty_string(self):
        assert _format_speaker("") == ""
