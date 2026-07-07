"""PaddleOCR engine wrapper — singleton management."""

import gc
import logging

logger = logging.getLogger(__name__)

_engine = None
_engine_config: dict = {}


def get_engine(use_angle_cls: bool = True, lang: str = "ch",
               use_gpu: bool = True, **kwargs) -> "PaddleOCR":
    """Get or create the PaddleOCR singleton engine."""
    global _engine, _engine_config

    new_config = dict(use_angle_cls=use_angle_cls, lang=lang,
                      use_gpu=use_gpu, **kwargs)

    if _engine is not None:
        # 如果配置变化，重新初始化
        if _engine_config != new_config:
            logger.info("OCR engine config changed, reinitializing")
            _unload()
            _engine_config = new_config
            _engine = _create(new_config)
        return _engine

    _engine_config = new_config
    _engine = _create(new_config)
    return _engine


def _create(config: dict):
    """Create a new PaddleOCR instance."""
    from paddleocr import PaddleOCR

    logger.info("Initializing PaddleOCR: lang=%s use_gpu=%s use_angle_cls=%s",
                config.get("lang"), config.get("use_gpu"), config.get("use_angle_cls"))
    return PaddleOCR(
        use_angle_cls=config.get("use_angle_cls", True),
        lang=config.get("lang", "ch"),
        use_gpu=config.get("use_gpu", True),
        show_log=config.get("show_log", False),
    )


def _unload():
    """Forcefully unload the current engine."""
    global _engine
    if _engine is not None:
        try:
            del _engine
        except Exception:
            pass
        _engine = None
        gc.collect()
        try:
            import torch
            torch.cuda.empty_cache()
        except ImportError:
            pass


def unload_engine():
    """Unload the PaddleOCR engine and free GPU memory."""
    global _engine_config
    _unload()
    _engine_config = {}
    logger.info("PaddleOCR engine unloaded, GPU memory freed")


def run_ocr(image_path: str, lang: str = "ch", **kwargs) -> list:
    """Run OCR on an image file.

    Returns:
        list of detection results: [[[x1,y1],[x2,y1],[x2,y2],[x1,y2]], (text, confidence)]
    """
    engine = get_engine(lang=lang, **{k: v for k, v in kwargs.items()
                                       if k in ("use_angle_cls", "use_gpu")})
    result = engine.ocr(image_path, cls=True)
    # PaddleOCR returns [img_result] where img_result is list of [bbox, (text, score)]
    return result[0] if result else []
