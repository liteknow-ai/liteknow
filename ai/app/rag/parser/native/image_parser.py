"""图片解析器 - Pytesseract版本

核心能力：
1. 使用pytesseract进行图片文字识别
2. 支持中英文混合识别
3. 提取图片中的关键文本信息
4. 生成可检索的文本内容

依赖：
- pytesseract Python包
- Tesseract-OCR二进制程序（需单独安装）

Windows安装Tesseract-OCR：
1. 下载: https://github.com/UB-Mannheim/tesseract/wiki
2. 安装到: C:\\Program Files\\Tesseract-OCR
3. 添加中文语言包: chi_sim.traineddata
"""

import os
import sys
from typing import List, Dict, Any, Optional, Callable
from loguru import logger

from ...chunk.models import (
    StructuredDoc, DocumentType, ParseStatus,
    HeadingNode, SectionIndex
)
from .base_parser import BaseParser

# Tesseract路径配置
TESSERACT_PATHS = [
    "C:\\Program Files\\Tesseract-OCR\\tesseract.exe",
    "C:\\Program Files (x86)\\Tesseract-OCR\\tesseract.exe",
    "/usr/bin/tesseract",
    "/usr/local/bin/tesseract",
]


def find_tesseract():
    """查找Tesseract可执行文件"""
    for path in TESSERACT_PATHS:
        if os.path.exists(path):
            return path
    # 尝试从PATH中查找
    try:
        import subprocess
        result = subprocess.run(["tesseract", "--version"], capture_output=True, timeout=5)
        if result.returncode == 0:
            return "tesseract"  # 在PATH中
    except:
        pass
    return None


def configure_tesseract():
    """配置pytesseract路径"""
    tesseract_cmd = find_tesseract()
    if tesseract_cmd and tesseract_cmd != "tesseract":
        try:
            import pytesseract
            pytesseract.pytesseract.tesseract_cmd = tesseract_cmd
            logger.info(f"[ImageParser] Tesseract路径: {tesseract_cmd}")
            return True
        except ImportError:
            logger.warning("[ImageParser] pytesseract未安装")
            return False
    elif tesseract_cmd == "tesseract":
        return True
    else:
        logger.warning("[ImageParser] Tesseract-OCR未安装")
        logger.warning("[ImageParser] 请从 https://github.com/UB-Mannheim/tesseract/wiki 下载安装")
        return False


# 初始化状态
_tesseract_available = configure_tesseract()


class ImageParser(BaseParser):
    """图片解析器 - Pytesseract版本

    使用pytesseract进行图片OCR识别
    """

    @property
    def supported_types(self) -> List[DocumentType]:
        return [DocumentType.IMAGE]

    def parse(self, file_path: str, metadata: Dict[str, Any] = None, progress_callback: Optional[Callable[[int, int, str], None]] = None) -> StructuredDoc:
        """解析图片文档（OCR识别）- 无fallback机制"""
        document_name = os.path.basename(file_path)
        doc_id = metadata.get("document_id", document_name) if metadata else document_name

        # 检查文件是否存在
        if not os.path.exists(file_path):
            logger.error(f"[ImageParser] 文件不存在: {file_path}")
            return StructuredDoc(
                document_type=DocumentType.IMAGE,
                parse_status=ParseStatus.FAILED,
                file_path=file_path,
                full_content="",
                metadata={"document_id": doc_id, "document_name": document_name}
            )

        # 检查Tesseract是否可用
        if not _tesseract_available:
            logger.error(f"[ImageParser] Tesseract-OCR未安装，无法解析图片: {document_name}")
            logger.error("[ImageParser] 请从 https://github.com/UB-Mannheim/tesseract/wiki 下载安装")
            return StructuredDoc(
                document_type=DocumentType.IMAGE,
                parse_status=ParseStatus.FAILED,
                file_path=file_path,
                full_content="",
                metadata={
                    "document_id": doc_id,
                    "document_name": document_name,
                    "error": "Tesseract-OCR未安装",
                }
            )

        # 执行OCR识别
        ocr_content = self._perform_ocr(file_path)

        if ocr_content:
            parse_status = ParseStatus.SUCCESS
            logger.info(f"[ImageParser] OCR识别成功: {document_name}, 文本长度: {len(ocr_content)}")
        else:
            # OCR失败，直接返回FAILED状态
            logger.error(f"[ImageParser] OCR识别失败: {document_name}")
            return StructuredDoc(
                document_type=DocumentType.IMAGE,
                parse_status=ParseStatus.FAILED,
                file_path=file_path,
                full_content="",
                metadata={
                    "document_id": doc_id,
                    "document_name": document_name,
                    "error": "OCR识别失败，图片无文字或质量过低",
                }
            )

        # 创建标题
        root_heading = HeadingNode(
            level=1,
            title=document_name,
            raw_title=document_name,
            position=0,
        )

        # 创建章节
        section = SectionIndex(
            section_id="section-0",
            heading=root_heading,
            start_offset=0,
            end_offset=len(ocr_content),
        )

        return StructuredDoc(
            document_type=DocumentType.IMAGE,
            parse_status=parse_status,
            headings=[root_heading],
            sections=[section],
            tables=[],
            images=[],
            equations=[],
            metadata={
                "document_id": doc_id,
                "document_name": document_name,
                "ocr_status": "completed",
                **(metadata or {})
            },
            file_path=file_path,
            full_content=ocr_content,
        )

    def _perform_ocr(self, file_path: str) -> str:
        """执行OCR识别"""
        if not _tesseract_available:
            logger.warning("[ImageParser] Tesseract未配置，跳过OCR")
            return ""

        try:
            import pytesseract
            from PIL import Image

            # 打开图片
            img = Image.open(file_path)

            # 尝试中文识别，失败则用英文
            try:
                text = pytesseract.image_to_string(img, lang='chi_sim+eng')
                logger.info(f"[ImageParser] 使用中英文识别")
            except Exception as e:
                logger.warning(f"[ImageParser] 中文语言包不可用: {e}, 使用英文识别")
                text = pytesseract.image_to_string(img, lang='eng')

            # 清理结果
            text = text.strip()
            if text:
                logger.info(f"[ImageParser] OCR提取文本: {len(text)}字符")
                return text
            else:
                logger.warning(f"[ImageParser] 图片无文字内容")
                return ""

        except Exception as e:
            logger.error(f"[ImageParser] OCR识别异常: {e}")
            return ""


__all__ = ["ImageParser"]