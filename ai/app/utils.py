"""公共工具模块 - 日志配置和异步任务管理器"""

import sys
import uuid
import threading
import time
from typing import Dict, Any, Optional, Callable
from enum import Enum
from loguru import logger


# ==================== 日志配置 ====================

def setup_logging(level: str = "INFO"):
    """配置应用日志

    Args:
        level: 日志级别，默认INFO

    Returns:
        配置好的loguru Logger
    """
    logger.remove()
    logger.add(
        sys.stdout,
        level=level.upper(),
        format="[{time:YYYY-MM-DD HH:mm:ss}] {level} {name} - {message}",
    )
    return logger


# ==================== 异步任务管理器 ====================

class TaskStatus(str, Enum):
    """任务状态枚举"""
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    STOPPED = "stopped"


class TaskInfo:
    """任务信息"""

    def __init__(self, task_id: str, task_name: str, params: Dict[str, Any]):
        self.task_id = task_id
        self.task_name = task_name
        self.params = params
        self.status: TaskStatus = TaskStatus.PENDING
        self.progress: float = 0.0
        self.result: Optional[Any] = None
        self.error: Optional[str] = None
        self.created_at: float = time.time()
        self.started_at: Optional[float] = None
        self.finished_at: Optional[float] = None
        self._stop_flag: threading.Event = threading.Event()

    def to_dict(self) -> Dict[str, Any]:
        """转换为字典，用于API响应"""
        return {
            "task_id": self.task_id,
            "task_name": self.task_name,
            "params": self.params,
            "status": self.status.value,
            "progress": self.progress,
            "result": self.result,
            "error": self.error,
            "created_at": self.created_at,
            "started_at": self.started_at,
            "finished_at": self.finished_at,
        }

    def mark_running(self):
        """标记任务开始运行"""
        self.status = TaskStatus.RUNNING
        self.started_at = time.time()
        logger.info(f"任务 {self.task_id} ({self.task_name}) 开始运行")

    def mark_completed(self, result: Any = None):
        """标记任务完成"""
        self.status = TaskStatus.COMPLETED
        self.progress = 100.0
        self.result = result
        self.finished_at = time.time()
        logger.info(f"任务 {self.task_id} ({self.task_name}) 完成")

    def mark_failed(self, error: str):
        """标记任务失败"""
        self.status = TaskStatus.FAILED
        self.error = error
        self.finished_at = time.time()
        logger.error(f"任务 {self.task_id} ({self.task_name}) 失败: {error}")

    def mark_stopped(self):
        """标记任务被停止"""
        self.status = TaskStatus.STOPPED
        self.finished_at = time.time()
        logger.info(f"任务 {self.task_id} ({self.task_name}) 已被停止")

    def request_stop(self):
        """请求停止任务"""
        self._stop_flag.set()
        logger.info(f"请求停止任务 {self.task_id} ({self.task_name})")

    def should_stop(self) -> bool:
        """检查是否应该停止"""
        return self._stop_flag.is_set()

    def update_progress(self, progress: float):
        """更新进度"""
        self.progress = min(max(progress, 0.0), 100.0)


class AsyncTaskManager:
    """异步任务管理器 - 管理长时间运行的任务(如微调训练)"""

    def __init__(self):
        self._tasks: Dict[str, TaskInfo] = {}
        self._lock = threading.Lock()

    def create_task(self, task_name: str, params: Dict[str, Any] = None) -> TaskInfo:
        """创建新任务

        Args:
            task_name: 任务名称
            params: 任务参数

        Returns:
            TaskInfo实例
        """
        task_id = str(uuid.uuid4())
        task_info = TaskInfo(task_id=task_id, task_name=task_name, params=params or {})
        with self._lock:
            self._tasks[task_id] = task_info
        logger.info(f"创建任务 {task_id} ({task_name})")
        return task_info

    def get_task(self, task_id: str) -> Optional[TaskInfo]:
        """获取任务信息

        Args:
            task_id: 任务ID

        Returns:
            TaskInfo实例，不存在则返回None
        """
        with self._lock:
            return self._tasks.get(task_id)

    def list_tasks(self, status: Optional[TaskStatus] = None) -> list:
        """列出所有任务

        Args:
            status: 可选状态过滤

        Returns:
            任务信息列表
        """
        with self._lock:
            tasks = list(self._tasks.values())
        if status:
            tasks = [t for t in tasks if t.status == status]
        return [t.to_dict() for t in tasks]

    def run_task(self, task_info: TaskInfo, func: Callable, *args, **kwargs) -> threading.Thread:
        """在后台线程中运行任务

        Args:
            task_info: 任务信息
            func: 要执行的函数
            *args, **kwargs: 函数参数

        Returns:
            运行任务的线程对象
        """
        task_info.mark_running()

        def _run():
            try:
                result = func(task_info, *args, **kwargs)
                if task_info.should_stop():
                    task_info.mark_stopped()
                else:
                    task_info.mark_completed(result)
            except Exception as e:
                logger.exception(f"任务 {task_info.task_id} 执行异常")
                task_info.mark_failed(str(e))

        thread = threading.Thread(target=_run, name=f"task-{task_info.task_id}", daemon=True)
        thread.start()
        return thread

    def stop_task(self, task_id: str) -> bool:
        """停止任务

        Args:
            task_id: 任务ID

        Returns:
            是否成功请求停止
        """
        task_info = self.get_task(task_id)
        if task_info is None:
            logger.warning(f"任务 {task_id} 不存在")
            return False
        if task_info.status not in (TaskStatus.RUNNING, TaskStatus.PENDING):
            logger.warning(f"任务 {task_id} 状态为 {task_info.status.value}，无法停止")
            return False
        task_info.request_stop()
        return True

    def cleanup_old_tasks(self, max_age_hours: float = 24.0):
        """清理过期的已完成/失败任务

        Args:
            max_age_hours: 最大保留时间(小时)
        """
        now = time.time()
        max_age_seconds = max_age_hours * 3600
        with self._lock:
            to_remove = []
            for task_id, task_info in self._tasks.items():
                if task_info.finished_at and (now - task_info.finished_at) > max_age_seconds:
                    to_remove.append(task_id)
            for task_id in to_remove:
                del self._tasks[task_id]
        if to_remove:
            logger.info(f"清理了 {len(to_remove)} 个过期任务")


# 全局任务管理器实例
task_manager = AsyncTaskManager()