"""Rewrite persisted UI URLs (feedback, diagnose) to FRONTEND_PUBLIC_BASE."""

from __future__ import annotations

from typing import Any
from urllib.parse import parse_qsl, urlencode, urlparse

APP_ROUTE_PREFIXES = (
    "/feedback",
    "/diagnose",
    "/review",
    "/revise-cards",
    "/triaging",
    "/logs",
    "/variables",
    "/dashboard",
    "/signals",
)


def _route_suffix(path: str) -> str | None:
    """Return path from first in-app route segment onward, or None."""
    for prefix in APP_ROUTE_PREFIXES:
        idx = path.find(prefix)
        if idx >= 0:
            return path[idx:]
    return None


def rewrite_stored_app_url(url: str, frontend_base: str) -> str:
    """
    Map ``http://localhost:5173/feedback?…`` (or an old deploy base) to
    ``{frontend_base}/feedback?…``. ``frontend_base`` must include subpath
    without trailing slash (e.g. https://core-stack.org/core-insights).
    """
    text = str(url or "").strip()
    if not text or not frontend_base:
        return text
    parsed = urlparse(text)
    route = _route_suffix(parsed.path or "")
    if not route:
        return text
    base = frontend_base.rstrip("/")
    query = urlencode(parse_qsl(parsed.query, keep_blank_values=True))
    out = f"{base}{route}"
    if query:
        out += f"?{query}"
    if parsed.fragment:
        out += f"#{parsed.fragment}"
    return out


def _rewrite_url_fields(obj: Any, frontend_base: str) -> None:
    if isinstance(obj, dict):
        for key in ("feedback_url", "diagnostics_url"):
            if isinstance(obj.get(key), str):
                obj[key] = rewrite_stored_app_url(obj[key], frontend_base)
        for value in obj.values():
            _rewrite_url_fields(value, frontend_base)
    elif isinstance(obj, list):
        for item in obj:
            _rewrite_url_fields(item, frontend_base)


def rewrite_batch_manifest_urls(manifest: dict[str, Any], frontend_base: str) -> dict[str, Any]:
    """In-place rewrite of nested feedback/diagnostics links; returns manifest."""
    _rewrite_url_fields(manifest, frontend_base)
    return manifest