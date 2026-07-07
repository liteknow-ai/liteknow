"""OCR orchestration: download → preprocess → layout → OCR → table → format."""

import logging
import math
import shutil
import tempfile
import time
from pathlib import Path

import httpx

from .models import Block, Page, RecognizeResponse
from .ocr_engine import run_ocr
from .preprocessor import preprocess
from .layout import analyze_layout
from .table_recognizer import recognize_table
from .pdf_handler import is_pdf, extract_text_pages, render_page_as_image, split_pdf_pages, get_page_count
from .languages import is_language_supported

logger = logging.getLogger(__name__)

# 文件大小限制
MAX_IMAGE_SIZE = 20 * 1024 * 1024  # 20MB
MAX_PDF_SIZE = 50 * 1024 * 1024  # 50MB
MAX_PDF_PAGES = 50


async def download_file(url: str) -> Path:
    """Download file from URL to a temporary location."""
    tmp_dir = Path(tempfile.mkdtemp(prefix="ocr_"))
    ext = _infer_ext(url)
    dest = tmp_dir / f"input{ext}"

    logger.info("Downloading file from %s", url)
    async with httpx.AsyncClient(timeout=300.0, follow_redirects=True) as client:
        resp = await client.get(url)
        resp.raise_for_status()
        content = resp.read()

    dest.write_bytes(content)
    logger.info("Downloaded %d bytes to %s", len(content), dest)
    return dest


async def recognize(image_url: str, language: str = "auto",
                    page_number: int = 0,
                    table_recognition: bool = True,
                    layout_analysis: bool = True,
                    response_format: str = "markdown") -> RecognizeResponse:
    """Full OCR recognition pipeline."""
    start_time = time.time()

    file_path = await download_file(image_url)

    try:
        # 文件大小检查
        file_size = file_path.stat().st_size
        if is_pdf(file_path):
            if file_size > MAX_PDF_SIZE:
                raise ValueError(f"PDF 文件超过大小限制 ({MAX_PDF_SIZE // 1024 // 1024}MB)")
        elif file_size > MAX_IMAGE_SIZE:
            raise ValueError(f"图片文件超过大小限制 ({MAX_IMAGE_SIZE // 1024 // 1024}MB)")

        if is_pdf(file_path):
            result = await _process_pdf(file_path, language, page_number,
                                        table_recognition, layout_analysis,
                                        response_format)
        else:
            result = await _process_image(file_path, language,
                                          table_recognition, layout_analysis,
                                          response_format)

        elapsed = int((time.time() - start_time) * 1000)
        result.processing_time_ms = elapsed
        return result

    finally:
        try:
            shutil.rmtree(file_path.parent)
        except Exception:
            pass


async def _process_image(file_path: Path, language: str,
                         table_recognition: bool, layout_analysis: bool,
                         response_format: str) -> RecognizeResponse:
    """Process a single image through the full OCR pipeline."""
    img = preprocess(file_path)
    h, w = img.shape[:2]

    if layout_analysis:
        layout_result = analyze_layout(img)
        regions = layout_result.regions
    else:
        from .layout import Region
        regions = [Region(type="paragraph", bbox=[0, 0, 1, 1], confidence=1.0)]

    blocks = []
    page_text_parts = []

    for region in regions:
        lang = language if language != "auto" else "ch"
        ocr_results = run_ocr(str(file_path), lang=lang)

        # Filter OCR results to those within this region's bbox
        region_bbox = region.bbox
        region_texts = []
        region_confidence = 0.0

        for det in ocr_results:
            if _is_inside_bbox(_det_center(det), region_bbox):
                text = det[1][0] if len(det[1]) > 0 else ""
                conf = det[1][1] if len(det[1]) > 1 else 0.0
                region_texts.append(text)
                region_confidence = max(region_confidence, conf)

        combined_text = "".join(region_texts)

        # Table recognition for table regions
        if table_recognition and region.type == "table":
            try:
                table_text = recognize_table(img)
                if table_text and not table_text.startswith("<!--"):
                    combined_text = table_text
            except Exception as e:
                logger.warning("Table recognition error: %s", e)

        if region.type == "title":
            combined_text = f"# {combined_text}"
        elif region.type == "header":
            combined_text = f"*[{combined_text}]*"
        elif region.type == "figure":
            combined_text = f"![图片]({region.bbox})"

        block = Block(
            type=region.type,
            text=combined_text,
            bbox=region.bbox,
            confidence=region_confidence,
        )
        blocks.append(block)
        if combined_text.strip():
            page_text_parts.append(combined_text)

    # Format page text
    if response_format == "text":
        page_text = "\n\n".join(page_text_parts)
    elif response_format == "json":
        page_text = "\n\n".join(page_text_parts)
    else:  # markdown
        page_text = _format_markdown(blocks)

    return RecognizeResponse(
        text=page_text,
        pages=[Page(page=1, width=w, height=h, text=page_text, blocks=blocks)],
        page_count=1,
        language_detected=language if language != "auto" else "ch",
        processing_time_ms=0,
    )


async def _process_pdf(file_path: Path, language: str, page_number: int,
                       table_recognition: bool, layout_analysis: bool,
                       response_format: str) -> RecognizeResponse:
    """Process PDF: extract text pages or OCR scan pages."""
    total_pages = get_page_count(file_path)
    text_pages = extract_text_pages(file_path)

    # Determine which pages to process
    if page_number > 0:
        pages_to_process = [page_number]
    else:
        pages_to_process = list(range(1, min(total_pages, MAX_PDF_PAGES) + 1))

    result_pages = []
    all_text_parts = []

    for pn in pages_to_process:
        idx = pn - 1
        if idx >= len(text_pages):
            break

        tp = text_pages[idx]

        if tp["has_text"] and len(tp["text"]) > 50:
            # Text-based page — direct extraction
            block = Block(type="paragraph", text=tp["text"],
                          bbox=[0, 0, 1, 1], confidence=1.0)
            page = Page(page=pn, width=tp["width"], height=tp["height"],
                        text=tp["text"], blocks=[block])
            result_pages.append(page)
            all_text_parts.append(tp["text"])
        else:
            # Scanned page — render and OCR
            rendered = render_page_as_image(file_path, idx)
            ocr_response = await _process_image(rendered, language,
                                                 table_recognition,
                                                 layout_analysis,
                                                 response_format)
            if ocr_response.pages:
                page = ocr_response.pages[0]
                page.page = pn
                result_pages.append(page)
                all_text_parts.append(page.text)

    full_text = _join_pages_text(result_pages, response_format)

    return RecognizeResponse(
        text=full_text,
        pages=result_pages,
        page_count=len(result_pages),
        language_detected=language if language != "auto" else "ch",
        processing_time_ms=0,
    )


def _format_markdown(blocks: list[Block]) -> str:
    """Format blocks as Markdown text."""
    parts = []
    for block in blocks:
        text = block.text.strip()
        if not text:
            continue

        if block.type == "title":
            parts.append(text)  # Already has # prefix
        elif block.type == "table":
            parts.append(text)
        elif block.type == "paragraph":
            parts.append(text)
        elif block.type == "figure":
            parts.append(text)
        elif block.type == "header":
            parts.append(text)
        elif block.type == "footer":
            parts.append(text)

    return "\n\n".join(parts)


def _join_pages_text(pages: list[Page], fmt: str) -> str:
    """Join multiple pages into a single text."""
    separator = "\n\n---\n\n" if fmt == "markdown" else "\n\n"
    return separator.join(p.text for p in pages if p.text.strip())


def _infer_ext(url: str) -> str:
    """Infer file extension from URL."""
    import re
    match = re.search(r"\.([a-zA-Z0-9]+)(?:\?|$)", url)
    if match:
        ext = match.group(1).lower()
        if ext in ("jpg", "jpeg", "png", "bmp", "tiff", "tif",
                    "webp", "pdf", "gif"):
            return f".{ext}"
    return ".png"


def _det_center(det) -> tuple[float, float]:
    """Get center point of a detection bbox."""
    bbox = det[0]
    xs = [p[0] for p in bbox]
    ys = [p[1] for p in bbox]
    return (sum(xs) / len(xs), sum(ys) / len(ys))


def _is_inside_bbox(center: tuple[float, float], bbox: list[float]) -> bool:
    """Check if a point is inside a normalized bbox."""
    # If bbox is normalized (0-1 range), assume image coords range 0-1
    # We need to handle both normalized and pixel coords
    cx, cy = center
    x1, y1, x2, y2 = bbox
    return x1 <= cx <= x2 and y1 <= cy <= y2
