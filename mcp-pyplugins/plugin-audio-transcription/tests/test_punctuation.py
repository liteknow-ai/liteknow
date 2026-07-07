"""Tests for punctuation restoration.

NOTE: Tests that require the WhisperX PunctuationModel are skipped
if whisperx is not installed. Pure utility functions are tested directly.
"""

import pytest

from plugin_audio_transcription.punctuation import _clean, contains_chinese


class TestContainsChinese:
    def test_chinese_characters(self):
        assert contains_chinese("今天天气不错") is True

    def test_no_chinese(self):
        assert contains_chinese("hello world") is False

    def test_mixed_content(self):
        assert contains_chinese("hello 世界") is True

    def test_numbers_only(self):
        assert contains_chinese("123456") is False

    def test_punctuation_only(self):
        assert contains_chinese("!@#$%") is False

    def test_empty_string(self):
        assert contains_chinese("") is False

    def test_extended_cjk(self):
        assert contains_chinese("一") is True  # CJK Unified
        assert contains_chinese("鿿") is True
        assert contains_chinese("㐀") is True  # CJK Extension A
        assert contains_chinese("䶿") is True


class TestClean:
    def test_remove_space_before_punctuation(self):
        result = _clean("你好 ， 世界")
        # First regex: " ，" → "，", then "， " → "，"
        assert " " not in result

    def test_remove_space_after_punctuation(self):
        result = _clean("你好， 世界")
        # Second regex removes space after "，"
        assert result == "你好，世界"

    def test_multiple_punctuation_types(self):
        result = _clean("Hello, World! Test")
        # First regex: ", " does NOT match (space BEFORE comma needed). Wait...
        # Actually "\s+([，。？！、；：,.?!;:])" matches " " before punctuation
        # "Hello, World!" → no space before "," actually there is no space before the comma
        # Let me check: "Hello, World!" → 'Hello,' has no space before ',' → no match
        # Wait, the text is "Hello, World! Test" — the regex \s+ before punctuation
        # This doesn't match because there's no space BEFORE the , or !
        # But the second regex ([，。？！、；：,.?!;:])\s* matches ", " → ","
        # So "Hello, World! Test" → "Hello,World!Test"
        result = _clean("Hello, World! Test")
        assert " " not in result

    def test_english_text_space_before_comma(self):
        """_clean removes all spaces around punctuation for Chinese-oriented output."""
        result = _clean("Hello , world")
        # Step 1: " ," → "," → "Hello, world"
        # Step 2: ", " → "," → "Hello,world"
        assert result == "Hello,world"

    def test_no_punctuation(self):
        result = _clean("hello world")
        assert result == "hello world"

    def test_empty_string(self):
        assert _clean("") == ""

    def test_only_spaces(self):
        assert _clean("   ") == ""

    def test_trailing_spaces(self):
        result = _clean("  hello world  ")
        assert result == "hello world"


class TestRestorePunctuation:
    """Test restore_punctuation with mocked WhisperX model."""

    def test_restore_punctuation_called_with_segments(self, mocker):
        """Verify the punctuator is called with correct text."""
        from plugin_audio_transcription.punctuation import restore_punctuation

        mock_model = mocker.MagicMock()
        mock_model.punctuate.return_value = ["Hello, world.", "How are you?"]
        mocker.patch(
            "plugin_audio_transcription.punctuation._get_punctuator",
            return_value=mock_model,
        )

        segments = [
            {"start": 0.0, "end": 1.0, "text": "Hello world"},
            {"start": 1.0, "end": 2.0, "text": "How are you"},
        ]
        result = restore_punctuation(segments, "en")

        mock_model.punctuate.assert_called_once_with(["Hello world", "How are you"])
        assert result[0]["text"] == "Hello,world."  # _clean removes space after comma
        assert result[1]["text"] == "How are you?"  # _clean doesn't affect "? " → "?" since ? is at end

    def test_fallback_on_model_failure(self, mocker):
        """When punctuator fails, segments should be returned unchanged."""
        from plugin_audio_transcription.punctuation import restore_punctuation

        mocker.patch(
            "plugin_audio_transcription.punctuation._get_punctuator",
            side_effect=RuntimeError("OOM"),
        )

        segments = [{"start": 0.0, "end": 1.0, "text": "hello world"}]
        result = restore_punctuation(segments, "zh")

        assert result == segments

    def test_chinese_language_uses_punctuate_method(self, mocker):
        """Chinese text should also go through the punctuator."""
        from plugin_audio_transcription.punctuation import restore_punctuation

        mock_model = mocker.MagicMock()
        mock_model.punctuate.return_value = ["今天天气不错。"]
        mocker.patch(
            "plugin_audio_transcription.punctuation._get_punctuator",
            return_value=mock_model,
        )

        segments = [{"start": 0.0, "end": 2.0, "text": "今天天气不错"}]
        result = restore_punctuation(segments, "zh")

        assert result[0]["text"] == "今天天气不错。"
