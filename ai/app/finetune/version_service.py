"""版本管理服务 - LoRA 参数版本管理"""

import os
import json
import shutil
from pathlib import Path
from typing import Dict, List, Any, Optional
from datetime import datetime

from loguru import logger
from app.settings import settings
from app.models.model_manager import model_manager


class VersionService:
    """LoRA 版本管理服务

    功能:
    - 版本列表查询
    - 版本切换加载
    - 版本合并导出
    - 版本删除
    - 效果对比测试
    """

    def __init__(self):
        self.output_dir = Path(settings.FINETUNE_OUTPUT_DIR)
        self.output_dir.mkdir(parents=True, exist_ok=True)

        # 版本元数据存储
        self.metadata_dir = self.output_dir / ".metadata"
        self.metadata_dir.mkdir(parents=True, exist_ok=True)

    def list_versions(self) -> List[Dict[str, Any]]:
        """列出所有 LoRA 版本

        Returns:
            版本列表
        """
        versions = []

        for version_dir in self.output_dir.iterdir():
            if not version_dir.is_dir():
                continue
            if version_dir.name.startswith("."):
                continue

            # 检查是否是有效的 LoRA 输出
            adapter_config = version_dir / "adapter_config.json"
            if not adapter_config.exists():
                continue

            try:
                version_info = self._load_version_info(version_dir)
                versions.append(version_info)
            except Exception as e:
                logger.warning(f"读取版本信息失败: {version_dir}, {e}")

        # 按创建时间倒序排列
        return sorted(versions, key=lambda x: x["created_at"], reverse=True)

    def get_version(self, version_name: str) -> Dict[str, Any]:
        """获取单个版本详情

        Args:
            version_name: 版本名称

        Returns:
            版本详细信息
        """
        version_dir = self.output_dir / version_name
        if not version_dir.exists():
            return {"success": False, "error": "版本不存在"}

        try:
            version_info = self._load_version_info(version_dir)
            return {"success": True, "version": version_info}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def load_version(self, version_name: str) -> Dict[str, Any]:
        """加载指定 LoRA 版本到当前模型

        Args:
            version_name: 版本名称

        Returns:
            加载结果
        """
        version_dir = self.output_dir / version_name
        if not version_dir.exists():
            return {"success": False, "error": "版本不存在"}

        adapter_path = version_dir

        # 检查当前模型状态
        status = model_manager.get_status()
        if status["status"] != "ready":
            return {"success": False, "error": "请先加载基座模型"}

        try:
            # 调用 model_manager 加载 LoRA adapter
            result = model_manager.load_adapter(str(adapter_path))

            # 更新版本元数据（记录加载次数）
            self._update_load_count(version_name)

            logger.info(f"LoRA 版本已加载: {version_name}")
            return {
                "success": True,
                "version": version_name,
                "adapter_path": str(adapter_path),
                "message": "LoRA 参数已加载生效",
            }

        except Exception as e:
            logger.error(f"加载 LoRA 版本失败: {version_name}, {e}")
            return {"success": False, "error": str(e)}

    def unload_version(self) -> Dict[str, Any]:
        """卸载当前 LoRA adapter

        Returns:
            卸载结果
        """
        try:
            result = model_manager.unload_adapter()
            return {
                "success": True,
                "message": "LoRA 参数已卸载，恢复为基座模型",
            }
        except Exception as e:
            return {"success": False, "error": str(e)}

    def merge_version(
        self,
        version_name: str,
        output_name: Optional[str] = None,
    ) -> Dict[str, Any]:
        """合并 LoRA 参数到基座模型，导出完整模型

        Args:
            version_name: LoRA 版本名称
            output_name: 导出模型名称（不指定则使用 version_name_merged）

        Returns:
            合并导出结果
        """
        version_dir = self.output_dir / version_name
        if not version_dir.exists():
            return {"success": False, "error": "版本不存在"}

        # 获取基座模型路径
        status = model_manager.get_status()
        if status["status"] != "ready" or not status["model_path"]:
            return {"success": False, "error": "请先加载基座模型"}

        base_model_path = status["model_path"]

        # 输出路径
        if not output_name:
            output_name = f"{version_name}_merged"
        output_path = self.output_dir / "merged" / output_name
        output_path.mkdir(parents=True, exist_ok=True)

        try:
            # 调用 llamafactory 合并命令
            import subprocess

            cmd = [
                "llamafactory-cli",
                "export",
                "--model_name_or_path",
                base_model_path,
                "--adapter_name_or_path",
                str(version_dir),
                "--output_dir",
                str(output_path),
            ]

            result = subprocess.run(cmd, capture_output=True, text=True)

            if result.returncode != 0:
                raise Exception(f"合并失败: {result.stderr}")

            # 保存合并元数据
            merge_meta = {
                "source_version": version_name,
                "base_model": base_model_path,
                "merged_at": datetime.now().isoformat(),
                "output_path": str(output_path),
            }
            with open(output_path / "merge_meta.json", "w", encoding="utf-8") as f:
                json.dump(merge_meta, f, ensure_ascii=False, indent=2)

            logger.info(f"LoRA 参数已合并导出: {output_path}")
            return {
                "success": True,
                "output_path": str(output_path),
                "output_name": output_name,
                "message": "完整模型已导出",
            }

        except Exception as e:
            logger.error(f"合并导出失败: {version_name}, {e}")
            return {"success": False, "error": str(e)}

    def delete_version(self, version_name: str) -> Dict[str, Any]:
        """删除 LoRA 版本

        Args:
            version_name: 版本名称

        Returns:
            删除结果
        """
        version_dir = self.output_dir / version_name
        if not version_dir.exists():
            return {"success": False, "error": "版本不存在"}

        try:
            shutil.rmtree(version_dir)
            logger.info(f"LoRA 版本已删除: {version_name}")
            return {"success": True, "deleted": version_name}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def rename_version(
        self,
        old_name: str,
        new_name: str,
    ) -> Dict[str, Any]:
        """重命名版本

        Args:
            old_name: 原版本名称
            new_name: 新版本名称

        Returns:
            重命名结果
        """
        old_dir = self.output_dir / old_name
        new_dir = self.output_dir / new_name

        if not old_dir.exists():
            return {"success": False, "error": "原版本不存在"}
        if new_dir.exists():
            return {"success": False, "error": "新名称已存在"}

        try:
            old_dir.rename(new_dir)
            logger.info(f"版本已重命名: {old_name} -> {new_name}")
            return {"success": True, "old_name": old_name, "new_name": new_name}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def compare_versions(
        self,
        version_names: List[str],
        test_questions: List[str],
    ) -> Dict[str, Any]:
        """对比多个版本的输出效果

        Args:
            version_names: 待对比的版本名称列表
            test_questions: 测试问题列表

        Returns:
            对比结果
        """
        results = {}

        for question in test_questions:
            results[question] = {}

            # 先用基座模型测试
            try:
                base_output = model_manager.generate(
                    prompt=question,
                    max_new_tokens=256,
                    temperature=0.7,
                )
                results[question]["base_model"] = base_output
            except Exception as e:
                results[question]["base_model"] = f"生成失败: {e}"

            # 逐个加载 LoRA 版本测试
            for version_name in version_names:
                # 加载版本
                load_result = self.load_version(version_name)
                if not load_result["success"]:
                    results[question][version_name] = f"加载失败: {load_result['error']}"
                    continue

                try:
                    output = model_manager.generate(
                        prompt=question,
                        max_new_tokens=256,
                        temperature=0.7,
                    )
                    results[question][version_name] = output
                except Exception as e:
                    results[question][version_name] = f"生成失败: {e}"

        # 卸载 LoRA，恢复基座
        self.unload_version()

        return {
            "success": True,
            "test_questions": test_questions,
            "versions": ["base_model"] + version_names,
            "results": results,
        }

    def _load_version_info(self, version_dir: Path) -> Dict[str, Any]:
        """加载版本信息

        Args:
            version_dir: 版本目录路径

        Returns:
            版本信息字典
        """
        # 读取 adapter_config
        adapter_config_path = version_dir / "adapter_config.json"
        with open(adapter_config_path, "r", encoding="utf-8") as f:
            adapter_config = json.load(f)

        # 读取训练日志（如有）
        train_log = None
        train_log_path = version_dir / "train_log.json"
        if train_log_path.exists():
            with open(train_log_path, "r", encoding="utf-8") as f:
                train_log = json.load(f)

        # 读取版本元数据
        metadata = None
        meta_path = self.metadata_dir / f"{version_dir.name}.json"
        if meta_path.exists():
            with open(meta_path, "r", encoding="utf-8") as f:
                metadata = json.load(f)

        # 计算大小
        size_mb = sum(
            f.stat().st_size for f in version_dir.rglob("*") if f.is_file()
        ) / (1024 * 1024)

        return {
            "name": version_dir.name,
            "path": str(version_dir),
            "adapter_config": adapter_config,
            "train_log": train_log,
            "metadata": metadata,
            "size_mb": round(size_mb, 2),
            "created_at": version_dir.stat().st_ctime,
            "lora_rank": adapter_config.get("r", 8),
            "lora_alpha": adapter_config.get("lora_alpha", 16),
            "target_modules": adapter_config.get("target_modules", []),
        }

    def _update_load_count(self, version_name: str) -> None:
        """更新版本加载次数

        Args:
            version_name: 版本名称
        """
        meta_path = self.metadata_dir / f"{version_name}.json"

        metadata = {}
        if meta_path.exists():
            with open(meta_path, "r", encoding="utf-8") as f:
                metadata = json.load(f)

        metadata["load_count"] = metadata.get("load_count", 0) + 1
        metadata["last_loaded_at"] = datetime.now().isoformat()

        with open(meta_path, "w", encoding="utf-8") as f:
            json.dump(metadata, f, ensure_ascii=False, indent=2)


# 全局版本服务实例
version_service = VersionService()