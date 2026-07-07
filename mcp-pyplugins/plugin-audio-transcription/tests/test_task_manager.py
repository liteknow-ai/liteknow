"""Tests for the async task manager."""

import asyncio

import pytest

from plugin_audio_transcription.models import TranscribeResponse
from plugin_audio_transcription.task_manager import TaskManager


@pytest.fixture
def manager():
    """Fresh TaskManager for each test."""
    return TaskManager()


@pytest.mark.asyncio
async def test_create_task_returns_id(manager):
    async def dummy():
        return TranscribeResponse(text="done")

    tid = manager.create_task(dummy)
    assert tid.startswith("asr-")
    assert len(tid) > 10


@pytest.mark.asyncio
async def test_task_starts_as_pending(manager):
    async def dummy():
        return TranscribeResponse(text="done")

    tid = manager.create_task(dummy)
    status = manager.get_status(tid)
    assert status.status in ("pending", "running", "completed")


@pytest.mark.asyncio
async def test_task_completes_successfully(manager):
    async def dummy():
        await asyncio.sleep(0.05)
        return TranscribeResponse(text="success")

    tid = manager.create_task(dummy)
    # Wait for completion
    for _ in range(50):
        status = manager.get_status(tid)
        if status and status.status == "completed":
            break
        await asyncio.sleep(0.01)

    status = manager.get_status(tid)
    assert status is not None
    assert status.status == "completed"
    assert status.progress == 100.0
    assert status.result is not None
    assert status.result.text == "success"
    assert status.error is None


@pytest.mark.asyncio
async def test_task_failure(manager):
    async def failing():
        raise ValueError("test error")

    tid = manager.create_task(failing)
    for _ in range(50):
        status = manager.get_status(tid)
        if status and status.status == "failed":
            break
        await asyncio.sleep(0.01)

    status = manager.get_status(tid)
    assert status is not None
    assert status.status == "failed"
    assert status.error == "test error"
    assert status.result is None


def test_get_unknown_task(manager):
    status = manager.get_status("nonexistent")
    assert status is None


@pytest.mark.asyncio
async def test_multiple_tasks_independent(manager):
    results = {}

    async def make_task(val: int):
        async def task():
            await asyncio.sleep(0.02)
            return TranscribeResponse(text=str(val))

        tid = manager.create_task(task)
        results[val] = tid

    for i in range(5):
        await make_task(i)

    await asyncio.sleep(0.5)

    for val, tid in results.items():
        status = manager.get_status(tid)
        assert status is not None
        assert status.status == "completed"
        assert status.result is not None
        assert status.result.text == str(val)


@pytest.mark.asyncio
async def test_custom_task_id(manager):
    async def dummy():
        return TranscribeResponse(text="custom")

    tid = manager.create_task(dummy, task_id="my-custom-id")
    assert tid == "my-custom-id"

    status = manager.get_status(tid)
    assert status is not None
