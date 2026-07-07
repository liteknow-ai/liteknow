"""Image preprocessing: format normalization, scaling, denoising, deskew."""

import logging
from pathlib import Path

import cv2
import numpy as np

logger = logging.getLogger(__name__)

# 最大宽度（保持宽高比缩放）
MAX_WIDTH = 1920
# 最大高度
MAX_HEIGHT = 2560


def load_image(path: str | Path) -> np.ndarray:
    """Load image from path, returns BGR numpy array."""
    img = cv2.imread(str(path))
    if img is None:
        raise ValueError(f"无法加载图片: {path}")
    return img


def preprocess(image_path: str | Path) -> np.ndarray:
    """Full preprocessing pipeline: scale → denoise → deskew → return.

    Returns:
        Preprocessed BGR image as numpy array.
    """
    img = load_image(image_path)
    img = _scale_to_max(img, MAX_WIDTH, MAX_HEIGHT)
    img = _denoise(img)
    img = _deskew(img)
    return img


def _scale_to_max(img: np.ndarray, max_w: int, max_h: int) -> np.ndarray:
    """Scale image keeping aspect ratio, so width <= max_w and height <= max_h."""
    h, w = img.shape[:2]
    scale = min(max_w / w, max_h / h, 1.0)  # 只缩小不放大
    if scale < 1.0:
        new_w = int(w * scale)
        new_h = int(h * scale)
        logger.debug("Scaling image: %dx%d -> %dx%d", w, h, new_w, new_h)
        return cv2.resize(img, (new_w, new_h), interpolation=cv2.INTER_AREA)
    return img


def _denoise(img: np.ndarray) -> np.ndarray:
    """Light denoising — bilateral filter preserves edges."""
    return cv2.bilateralFilter(img, 9, 75, 75)


def _deskew(img: np.ndarray) -> np.ndarray:
    """Deskew image by detecting text line angle."""
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    gray = cv2.bitwise_not(gray)
    thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)[1]

    coords = np.column_stack(np.where(thresh > 0))
    if len(coords) < 10:
        return img

    angle = cv2.minAreaRect(coords)[-1]
    if angle < -45:
        angle = 90 + angle
    if abs(angle) < 0.5:
        return img

    logger.debug("Deskew angle: %.2f°", angle)
    h, w = img.shape[:2]
    center = (w // 2, h // 2)
    matrix = cv2.getRotationMatrix2D(center, angle, 1.0)
    return cv2.warpAffine(img, matrix, (w, h),
                          flags=cv2.INTER_CUBIC,
                          borderMode=cv2.BORDER_REPLICATE)
