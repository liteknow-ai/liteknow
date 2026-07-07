"""In-memory async task manager for long-running OCR jobs."""

import asyncio
import uuid
import logging
from typing import Callable, Awaitable

from .models import RecognizeResponse, AsyncTaskStatus

logger = logging.getLogger(__name__)


class TaskManager:
    """In-memory async task manager."""

    def __init__(self):
        self._tasks: dict[str, AsyncTaskStatus] = {}

    def create_task(self, coro_factory: Callable[[], Awaitable[RecognizeResponse]],
                    task_id: str | None = None) -> str:
        tid = task_id or f"ocr-{uuid.uuid4().hex[:12]}"
        self._tasks[tid] = AsyncTaskStatus(
            task_id=tid,
            status="pending",
            progress=0.0,
        )
        asyncio.create_task(self._run_task(tid, coro_factory))
        return tid

    async def _run_task(self, task_id: str,
                        coro_factory: Callable[[], Awaitable[RecognizeResponse]]):
        status = self._tasks[task_id]
        status.status = "running"
        try:
            result = await coro_factory()
            status.result = result
            status.status = "completed"
            status.progress = 100.0
            logger.info("Async OCR task %s completed", task_id)
        except Exception as e:
            status.status = "failed"
            status.error = str(e)
            logger.error("Async OCR task %s failed: %s", task_id, e)

    def get_status(self, task_id: str) -> AsyncTaskStatus | None:
        return self._tasks.get(task_id)


# Global singleton
task_manager = TaskManager()
