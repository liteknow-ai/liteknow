"""AK/SK 签名 — 对 Python → Java 的出站请求签名（路径+时间戳+随机数）"""

import hashlib
import hmac
import os
import re
import time
import uuid

from app.settings import settings

_AK: str | None = None
_SK: str | None = None


def _get_ak() -> str:
    global _AK
    if _AK is None:
        cfg = getattr(settings, '_yaml_config', {}).get('auth', {})
        _AK = cfg.get('ak', 'liteknow-internal')
    return _AK


def _resolve_placeholder(value: str) -> str:
    m = re.match(r'^\$\{(\w+):(.*)\}$', value)
    if m:
        return os.getenv(m.group(1), m.group(2))
    return value


def _get_sk() -> str:
    global _SK
    if _SK is None:
        raw = getattr(settings, '_yaml_config', {}).get('auth', {}).get('sk', 'dev-insecure-sk')
        _SK = _resolve_placeholder(raw)
    return _SK


def _hmac_sha256(key: str, data: str) -> str:
    return hmac.new(key.encode(), data.encode(), hashlib.sha256).hexdigest()


def sign_request(method: str, path: str) -> dict:
    """生成 AK/SK 签名头（路径+时间戳+随机数，不对请求体签名）"""
    ak = _get_ak()
    sk = _get_sk()
    timestamp = str(int(time.time() * 1000))
    nonce = uuid.uuid4().hex[:16]
    sign_str = f"{ak}\n{timestamp}\n{nonce}\n{method.upper()}\n{path}"
    return {
        "X-Ak": ak,
        "X-Timestamp": timestamp,
        "X-Nonce": nonce,
        "X-Sign": _hmac_sha256(sk, sign_str),
    }
