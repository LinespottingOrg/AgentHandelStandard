from __future__ import annotations

import json
from typing import Any


def canonicalize(value: Any) -> str:
    """RFC 8785 JSON Canonicalization Scheme."""
    return _serialize(value)


def _serialize(value: Any) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int) and not isinstance(value, bool):
        return str(value)
    if isinstance(value, float):
        return json.dumps(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, list):
        return "[" + ",".join(_serialize(item) for item in value) + "]"
    if isinstance(value, dict):
        parts = []
        for key in sorted(value):
            item = value[key]
            if item is None and key not in value:
                continue
            parts.append(json.dumps(key, ensure_ascii=False) + ":" + _serialize(item))
        return "{" + ",".join(parts) + "}"
    raise TypeError("JCS cannot canonicalize this value")
