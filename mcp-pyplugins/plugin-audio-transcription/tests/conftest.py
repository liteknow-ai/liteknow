"""Shared fixtures and early setup for audio-transcription plugin tests.

Since whisperx and funasr are not installed in the test environment,
we inject fake modules via sys.modules before any test code imports them.
"""

import sys
import types
from collections.abc import AsyncGenerator
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

import pytest


# -- Inject fake whisperx module --------------------------------------------
# Allows tests to use patch("whisperx.*") even when whisperx is not installed.
_fake_whisperx = types.ModuleType("whisperx")
_fake_whisperx.load_model = MagicMock()
_fake_whisperx.DiarizationPipeline = MagicMock()


class _FakePunctuationModel:
    """Fake for whisperx.utils.PunctuationModel."""


_fake_whisperx.utils = types.ModuleType("whisperx.utils")
_fake_whisperx.utils.PunctuationModel = _FakePunctuationModel

sys.modules.setdefault("whisperx", _fake_whisperx)
sys.modules.setdefault("whisperx.utils", _fake_whisperx.utils)


# -- Inject fake funasr module ----------------------------------------------
# Allows engine tests to mock funasr.AutoModel without funasr being installed.
_fake_funasr = types.ModuleType("funasr")
_fake_funasr.AutoModel = MagicMock()
sys.modules.setdefault("funasr", _fake_funasr)


# -- Shared fixtures --------------------------------------------------------


@pytest.fixture
def sample_segments() -> list[dict]:
    """Standard transcription segments for testing."""
    return [
        {"start": 0.0, "end": 2.5, "text": "今天我们来讨论一下"},
        {"start": 2.5, "end": 5.0, "text": "公司接下来的发展方向"},
        {"start": 5.0, "end": 8.0, "text": "大家有什么想法可以自由发言"},
    ]


@pytest.fixture
def sample_diarization() -> list[dict]:
    """Sample diarization segments."""
    return [
        {"start": 0.0, "end": 3.0, "speaker": "SPEAKER_00"},
        {"start": 3.0, "end": 6.0, "speaker": "SPEAKER_01"},
        {"start": 6.0, "end": 9.0, "speaker": "SPEAKER_00"},
    ]


@pytest.fixture
def mock_whisperx_model():
    """Mock a WhisperX model instance."""
    model = MagicMock()
    model.transcribe.return_value = {
        "segments": [
            {"start": 0.0, "end": 2.5, "text": "今天我们来讨论一下"},
            {"start": 2.5, "end": 5.0, "text": "公司接下来的发展方向"},
        ],
        "language": "zh",
    }
    return model
