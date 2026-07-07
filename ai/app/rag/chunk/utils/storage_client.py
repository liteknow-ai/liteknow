"""存储服务客户端

调用Java后端存储服务上传图片等资源
使用multipart/form-data上传，避免OOM问题
"""
import os
import tempfile
import uuid
from typing import Dict, List, Any, Optional
from loguru import logger


class StorageClient:
    """存储服务客户端

    调用Java StorageController接口:
    - /storage/upload-image: 单图片上传（MultipartFile模式）

    流程:
    1. Python端将二进制内容写入临时文件
    2. 使用multipart/form-data上传临时文件
    3. Java端接收MultipartFile，保存到临时文件后流式上传
    4. Java端清理临时文件
    """

    def __init__(self, base_url: str = None):
        """初始化客户端

        Args:
            base_url: Java后端地址，默认从配置文件获取
        """
        if base_url:
            self.base_url = base_url
        else:
            try:
                from app.settings import settings
                self.base_url = settings.STORAGE_SERVICE_URL
            except ImportError:
                self.base_url = 'http://localhost:8080'

        # 临时文件目录
        self.temp_dir = None
        try:
            from app.settings import settings
            self.temp_dir = os.path.join(settings.UPLOAD_DIR, 'temp', 'images')
        except ImportError:
            pass

        if not self.temp_dir:
            self.temp_dir = os.path.join(tempfile.gettempdir(), 'liteknow_images')

        # 确保临时目录存在
        try:
            os.makedirs(self.temp_dir, exist_ok=True)
        except Exception as e:
            logger.warning(f"[StorageClient] 无法创建临时目录: {e}")

    def _create_temp_file(self, content: bytes, suffix: str = ".tmp") -> str:
        """创建临时文件保存二进制内容

        Args:
            content: 二进制内容
            suffix: 文件扩展名

        Returns:
            临时文件绝对路径
        """
        filename = f"{uuid.uuid4().hex}{suffix}"
        file_path = os.path.join(self.temp_dir, filename)

        with open(file_path, 'wb') as f:
            f.write(content)

        logger.debug(f"[StorageClient] 创建临时文件: {file_path}, size={len(content)}")
        return file_path

    def _get_extension_from_content_type(self, content_type: str) -> str:
        """根据MIME类型获取文件扩展名"""
        type_map = {
            "image/png": ".png",
            "image/jpeg": ".jpg",
            "image/gif": ".gif",
            "image/bmp": ".bmp",
            "image/webp": ".webp",
            "image/tiff": ".tiff",
        }
        return type_map.get(content_type, ".png")

    def _cleanup_temp_file(self, file_path: str):
        """清理临时文件"""
        try:
            if file_path and os.path.exists(file_path):
                os.unlink(file_path)
                logger.debug(f"[StorageClient] 清理临时文件: {file_path}")
        except Exception as e:
            logger.warning(f"[StorageClient] 清理临时文件失败: {file_path}, {e}")

    def _sign_headers(self, method: str, path: str) -> dict:
        """生成 AK/SK 签名头"""
        try:
            from app.auth import sign_request
            return sign_request(method, path)
        except ImportError:
            return {}

    def upload_image(
        self,
        document_id: int,
        image_id: str,
        filename: str,
        content: bytes,
        content_type: str = "image/png",
    ) -> Optional[str]:
        """上传单个图片

        流程:
        1. 将图片内容保存到临时文件
        2. 使用multipart/form-data上传（带AK/SK签名）
        3. Java端接收后流式上传到存储

        Args:
            document_id: 文档ID
            image_id: 图片唯一标识
            filename: 图片文件名
            content: 图片二进制内容
            content_type: MIME类型

        Returns:
            图片访问URL，失败返回None
        """
        try:
            import httpx

            # 获取文件扩展名并创建临时文件
            ext = self._get_extension_from_content_type(content_type)
            temp_file_path = self._create_temp_file(content, ext)

            url = f"{self.base_url}/api/storage/upload-image"
            timeout = httpx.Timeout(30.0, connect=5.0)

            # AK/SK 签名：multipart 请求体由 httpx 构造，用空 body hash
            from urllib.parse import urlparse
            path = urlparse(url).path
            sign_headers = self._sign_headers("POST", path)

            with httpx.Client(timeout=timeout) as client:
                # 使用 multipart/form-data 上传
                # httpx 的 files 参数会自动设置 Content-Type: multipart/form-data
                with open(temp_file_path, 'rb') as f:
                    response = client.post(
                        url,
                        params={
                            "documentId": document_id,
                            "imageId": image_id,
                        },
                        files={
                            "file": (filename, f, content_type),
                        },
                        headers=sign_headers,
                    )

                if response.status_code == 200:
                    result = response.json()
                    if result.get("code") == 200:
                        access_url = result.get("data", "")
                        logger.info(
                            f"[StorageClient] 图片上传成功: imageId={image_id}, url={access_url}"
                        )
                        return access_url
                    else:
                        logger.error(f"[StorageClient] 上传失败: {result.get('message')}")
                else:
                    logger.error(f"[StorageClient] HTTP错误: {response.status_code}")

        except Exception as e:
            logger.error(f"[StorageClient] 图片上传异常: {e}")

        finally:
            # 清理临时文件
            if 'temp_file_path' in dir():
                self._cleanup_temp_file(temp_file_path)

        return None

    def upload_images(
        self,
        document_id: int,
        images: List[Dict[str, Any]],
    ) -> List[str]:
        """批量上传图片

        逐个上传每个图片，返回访问URL列表

        Args:
            document_id: 文档ID
            images: 图片列表，每个包含:
                - imageId: 图片ID
                - filename: 文件名
                - content: 二进制内容
                - contentType: MIME类型 (可选)

        Returns:
            图片访问URL列表，失败项返回空字符串
        """
        access_urls = []

        for img in images:
            try:
                image_id = img.get("imageId")
                filename = img.get("filename")
                content = img.get("content")
                content_type = img.get("contentType", "image/png")

                if not content:
                    logger.warning(f"[StorageClient] 图片内容为空: {image_id}")
                    access_urls.append("")
                    continue

                # 调用单个图片上传
                access_url = self.upload_image(
                    document_id=document_id,
                    image_id=image_id,
                    filename=filename,
                    content=content,
                    content_type=content_type,
                )

                access_urls.append(access_url or "")

            except Exception as e:
                logger.warning(f"[StorageClient] 单个图片上传失败: {img.get('imageId')}, {e}")
                access_urls.append("")

        success_count = len([u for u in access_urls if u])
        logger.info(
            f"[StorageClient] 批量上传完成: total={len(images)}, success={success_count}"
        )

        return access_urls

    def get_image_url(self, object_key: str, expiry_seconds: int = 604800) -> Optional[str]:
        """获取图片访问URL

        Args:
            object_key: 存储路径
            expiry_seconds: URL有效期（秒）

        Returns:
            访问URL
        """
        return f"{self.base_url}/api/storage/{object_key}"


__all__ = ["StorageClient"]