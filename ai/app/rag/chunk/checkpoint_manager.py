"""断点续传管理器

支持大文档处理过程中的进度保存和恢复：
- 处理阶段进度追踪
- 失败后从断点恢复
- 处理状态持久化
"""

import os
import json
import time
from typing import Dict, Any, Optional, List
from dataclasses import dataclass, asdict
from enum import Enum

from loguru import logger


class ProcessingStage(str, Enum):
    """处理阶段"""
    INIT = "init"                    # 初始化
    PARSING = "parsing"              # 解析中
    PARSED = "parsed"                # 解析完成
    CHUNKING = "chunking"            # 分块中
    CHUNKED = "chunked"              # 分块完成
    ENHANCING = "enhancing"          # 元数据增强中
    ENHANCED = "enhanced"            # 增强完成
    VECTORING = "vectoring"          # 向量插入中
    COMPLETED = "completed"          # 全部完成
    FAILED = "failed"                # 处理失败


@dataclass
class CheckpointState:
    """断点状态"""
    document_id: str
    document_name: str
    file_path: str
    stage: str
    progress: int                    # 0-100
    message: str
    timestamp: float
    metadata: Dict[str, Any]

    # 各阶段数据引用
    parsed_elements_file: Optional[str] = None   # 解析结果临时文件
    chunks_file: Optional[str] = None            # 分块结果临时文件
    inserted_count: int = 0                      # 已插入向量数
    total_chunks: int = 0                        # 总分块数


class CheckpointManager:
    """断点续传管理器

    功能：
    1. 保存处理进度到JSON文件
    2. 从断点恢复处理
    3. 清理过期断点
    """

    def __init__(self, checkpoint_dir: str = "./checkpoints"):
        self.checkpoint_dir = checkpoint_dir
        os.makedirs(checkpoint_dir, exist_ok=True)

    def _get_checkpoint_path(self, document_id: str) -> str:
        """获取断点文件路径"""
        return os.path.join(self.checkpoint_dir, f"{document_id}.json")

    def save_checkpoint(
        self,
        document_id: str,
        document_name: str,
        file_path: str,
        stage: ProcessingStage,
        progress: int,
        message: str,
        metadata: Dict[str, Any] = None,
        parsed_elements_file: str = None,
        chunks_file: str = None,
        inserted_count: int = 0,
        total_chunks: int = 0,
    ) -> str:
        """保存断点

        Args:
            document_id: 文档ID
            document_name: 文档名
            file_path: 文件路径
            stage: 当前阶段
            progress: 进度(0-100)
            message: 进度消息
            metadata: 额外元数据
            parsed_elements_file: 解析结果临时文件
            chunks_file: 分块结果临时文件
            inserted_count: 已插入向量数
            total_chunks: 总分块数

        Returns:
            断点文件路径
        """
        state = CheckpointState(
            document_id=document_id,
            document_name=document_name,
            file_path=file_path,
            stage=stage.value,
            progress=progress,
            message=message,
            timestamp=time.time(),
            metadata=metadata or {},
            parsed_elements_file=parsed_elements_file,
            chunks_file=chunks_file,
            inserted_count=inserted_count,
            total_chunks=total_chunks,
        )

        checkpoint_path = self._get_checkpoint_path(document_id)

        try:
            with open(checkpoint_path, 'w', encoding='utf-8') as f:
                json.dump(asdict(state), f, ensure_ascii=False, indent=2)

            logger.info(f"[Checkpoint] 保存断点: {document_id}, stage={stage.value}, progress={progress}")
            return checkpoint_path
        except Exception as e:
            logger.warning(f"[Checkpoint] 保存断点失败: {e}")
            return ""

    def load_checkpoint(self, document_id: str) -> Optional[CheckpointState]:
        """加载断点

        Args:
            document_id: 文档ID

        Returns:
            断点状态，不存在返回None
        """
        checkpoint_path = self._get_checkpoint_path(document_id)

        if not os.path.exists(checkpoint_path):
            return None

        try:
            with open(checkpoint_path, 'r', encoding='utf-8') as f:
                data = json.load(f)

            state = CheckpointState(**data)
            logger.info(f"[Checkpoint] 加载断点: {document_id}, stage={state.stage}, progress={state.progress}")
            return state
        except Exception as e:
            logger.warning(f"[Checkpoint] 加载断点失败: {e}")
            return None

    def delete_checkpoint(self, document_id: str) -> bool:
        """删除断点

        Args:
            document_id: 文档ID

        Returns:
            是否删除成功
        """
        checkpoint_path = self._get_checkpoint_path(document_id)

        if not os.path.exists(checkpoint_path):
            return True

        try:
            os.remove(checkpoint_path)
            logger.info(f"[Checkpoint] 删除断点: {document_id}")
            return True
        except Exception as e:
            logger.warning(f"[Checkpoint] 删除断点失败: {e}")
            return False

    def clean_expired_checkpoints(self, max_age_hours: int = 24) -> int:
        """清理过期断点

        Args:
            max_age_hours: 最大保留时间（小时）

        Returns:
            清理的断点数量
        """
        cleaned = 0
        current_time = time.time()
        max_age_seconds = max_age_hours * 3600

        try:
            for filename in os.listdir(self.checkpoint_dir):
                if not filename.endswith('.json'):
                    continue

                checkpoint_path = os.path.join(self.checkpoint_dir, filename)

                try:
                    with open(checkpoint_path, 'r', encoding='utf-8') as f:
                        data = json.load(f)

                    timestamp = data.get('timestamp', 0)
                    age = current_time - timestamp

                    if age > max_age_seconds:
                        os.remove(checkpoint_path)
                        cleaned += 1
                        logger.debug(f"[Checkpoint] 清理过期断点: {filename}")

                except Exception as e:
                    logger.warning(f"[Checkpoint] 清理断点失败: {filename}, {e}")

            logger.info(f"[Checkpoint] 清理过期断点完成: {cleaned}个")
            return cleaned
        except Exception as e:
            logger.warning(f"[Checkpoint] 清理断点目录失败: {e}")
            return 0

    def get_all_checkpoints(self) -> List[CheckpointState]:
        """获取所有断点

        Returns:
            断点列表
        """
        checkpoints = []

        try:
            for filename in os.listdir(self.checkpoint_dir):
                if not filename.endswith('.json'):
                    continue

                checkpoint_path = os.path.join(self.checkpoint_dir, filename)

                try:
                    with open(checkpoint_path, 'r', encoding='utf-8') as f:
                        data = json.load(f)

                    state = CheckpointState(**data)
                    checkpoints.append(state)
                except Exception as e:
                    logger.warning(f"[Checkpoint] 加载断点失败: {filename}, {e}")

            return checkpoints
        except Exception as e:
            logger.warning(f"[Checkpoint] 读取断点目录失败: {e}")
            return []

    def can_resume(self, document_id: str) -> bool:
        """检查是否可以恢复处理

        Args:
            document_id: 文档ID

        Returns:
            是否可以恢复
        """
        state = self.load_checkpoint(document_id)

        if state is None:
            return False

        # 只有在解析或分块阶段可以恢复
        resumable_stages = [
            ProcessingStage.PARSED.value,
            ProcessingStage.CHUNKED.value,
            ProcessingStage.ENHANCED.value,
        ]

        return state.stage in resumable_stages

    def get_resume_stage(self, document_id: str) -> Optional[ProcessingStage]:
        """获取恢复阶段

        Args:
            document_id: 文档ID

        Returns:
            恢复阶段，不可恢复返回None
        """
        state = self.load_checkpoint(document_id)

        if state is None:
            return None

        try:
            return ProcessingStage(state.stage)
        except ValueError:
            return None


__all__ = ["CheckpointManager", "CheckpointState", "ProcessingStage"]