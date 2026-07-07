"""Language support definitions for OCR engine."""

LANGUAGE_MAP: dict[str, str] = {
    "auto": "auto",  # 自动检测
    "ch": "ch",  # 中文（简体）
    "en": "en",  # 英文
    "japan": "japan",  # 日语
    "korean": "korean",  # 韩语
    "fr": "fr",  # 法语
    "de": "de",  # 德语
    "es": "es",  # 西班牙语
    "pt": "pt",  # 葡萄牙语
    "it": "it",  # 意大利语
    "ru": "ru",  # 俄语
    "ar": "ar",  # 阿拉伯语
    "hi": "hi",  # 印地语
    "th": "th",  # 泰语
    "vi": "vi",  # 越南语
    "tr": "tr",  # 土耳其语
    "nl": "nl",  # 荷兰语
}

LANGUAGE_INFO: list[dict] = [
    {"code": "ch", "name": "中文（简体）", "accuracy": "excellent"},
    {"code": "en", "name": "英文", "accuracy": "excellent"},
    {"code": "japan", "name": "日语", "accuracy": "good"},
    {"code": "korean", "name": "韩语", "accuracy": "good"},
    {"code": "fr", "name": "法语", "accuracy": "good"},
    {"code": "de", "name": "德语", "accuracy": "good"},
    {"code": "es", "name": "西班牙语", "accuracy": "good"},
    {"code": "pt", "name": "葡萄牙语", "accuracy": "good"},
    {"code": "it", "name": "意大利语", "accuracy": "good"},
    {"code": "ru", "name": "俄语", "accuracy": "good"},
    {"code": "ar", "name": "阿拉伯语", "accuracy": "fair"},
    {"code": "hi", "name": "印地语", "accuracy": "fair"},
    {"code": "th", "name": "泰语", "accuracy": "fair"},
    {"code": "vi", "name": "越南语", "accuracy": "fair"},
    {"code": "tr", "name": "土耳其语", "accuracy": "fair"},
    {"code": "nl", "name": "荷兰语", "accuracy": "fair"},
    {"code": "auto", "name": "自动检测", "accuracy": "-"},
]


def is_language_supported(code: str) -> bool:
    return code in LANGUAGE_MAP
