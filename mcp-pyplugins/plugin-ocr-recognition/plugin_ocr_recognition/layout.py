"""Layout analysis: region detection, classification, reading-order sorting."""

import logging
from dataclasses import dataclass, field

import numpy as np

logger = logging.getLogger(__name__)


@dataclass
class Region:
    """A detected layout region."""
    type: str  # title / paragraph / table / figure / header / footer
    bbox: list[float]  # [x1, y1, x2, y2] (normalized or pixel)
    text: str = ""
    confidence: float = 0.0


@dataclass
class LayoutResult:
    """Full layout analysis result."""
    regions: list[Region] = field(default_factory=list)
    width: int = 0
    height: int = 0


def analyze_layout(img: np.ndarray) -> LayoutResult:
    """Analyze image layout using PaddleOCR's layout model.

    Falls back to a simple full-page paragraph region if layout model unavailable.
    """
    try:
        return _paddle_layout(img)
    except Exception as e:
        logger.warning("Layout analysis failed, using full-page fallback: %s", e)
        return _fallback_layout(img)


def _paddle_layout(img: np.ndarray) -> LayoutResult:
    """Run PaddleOCR layout analysis."""
    from paddleocr import PPStructure

    h, w = img.shape[:2]
    engine = PPStructure(show_log=False, lang='ch')
    result = engine(img)

    regions = []
    for item in result:
        region_type = item.get("type", "paragraph")
        bbox = _normalize_bbox(item.get("bbox", [0, 0, w, h]), w, h)
        text = item.get("res", {}).get("text", "") if isinstance(item.get("res"), dict) else ""
        confidence = item.get("confidence", 0.0)

        if region_type == "table":
            # 表格结果在 res 中
            html = item.get("res", {}).get("html", "") if isinstance(item.get("res"), dict) else ""
            text = html

        regions.append(Region(type=_map_type(region_type), bbox=bbox,
                              text=text, confidence=confidence))

    return LayoutResult(regions=_sort_by_reading_order(regions), width=w, height=h)


def _fallback_layout(img: np.ndarray) -> LayoutResult:
    """Simple fallback: treat entire image as one paragraph region."""
    h, w = img.shape[:2]
    return LayoutResult(
        regions=[Region(type="paragraph", bbox=[0, 0, w, h], confidence=1.0)],
        width=w, height=h,
    )


def _map_type(t: str) -> str:
    mapping = {
        "text": "paragraph",
        "title": "title",
        "figure": "figure",
        "table": "table",
        "header": "header",
        "footer": "footer",
        "reference": "paragraph",
        "equation": "figure",
    }
    return mapping.get(t, "paragraph")


def _normalize_bbox(bbox: list[float], img_w: int, img_h: int) -> list[float]:
    """Convert bbox to [x1, y1, x2, y2] normalized to 0-1 range."""
    if len(bbox) == 4:
        x1, y1, x2, y2 = bbox
    elif len(bbox) == 8:
        xs = bbox[0::2]
        ys = bbox[1::2]
        x1, y1, x2, y2 = min(xs), min(ys), max(xs), max(ys)
    else:
        return [0, 0, img_w, img_h]

    return [
        max(0, x1) / img_w,
        max(0, y1) / img_h,
        min(img_w, x2) / img_w,
        min(img_h, y2) / img_h,
    ]


def _sort_by_reading_order(regions: list[Region]) -> list[Region]:
    """Sort regions in reading order: top-to-bottom, left-to-right (Z-order)."""
    if not regions:
        return regions

    # Sort by vertical position first, then horizontal
    # Cluster into rows by vertical overlap
    sorted_regions = sorted(regions, key=lambda r: (r.bbox[1], r.bbox[0]))

    # Simple approach: sort by y-center, then x-center within same row
    rows: list[list[Region]] = []
    current_row: list[Region] = []
    row_threshold = 0.02  # normalized vertical tolerance

    for region in sorted_regions:
        y_center = (region.bbox[1] + region.bbox[3]) / 2
        if not current_row:
            current_row.append(region)
        else:
            ref_y = (current_row[0].bbox[1] + current_row[0].bbox[3]) / 2
            if abs(y_center - ref_y) <= row_threshold:
                current_row.append(region)
            else:
                rows.append(sorted(current_row, key=lambda r: r.bbox[0]))
                current_row = [region]

    if current_row:
        rows.append(sorted(current_row, key=lambda r: r.bbox[0]))

    result = []
    for row in rows:
        result.extend(row)
    return result
