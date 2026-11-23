"""Local signer backed by a headless Camoufox/Playwright page.

The only piece of the xhs signature chain that is not reproducible from plain JS is
`window.mnsv2` (a JSVMP-wrapped device-sign routine shipped by the site). This module
loads the real page once, keeps the session, and evaluates `mnsv2` on demand, so the
collector itself stays a normal HTTP client (curl_cffi + browser TLS fingerprint).
"""
from __future__ import annotations

import time
from typing import Any

DEFAULT_URL = "https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3"


class SignerNotReady(RuntimeError):
    pass


class BrowserSigner:
    def __init__(self, url: str = DEFAULT_URL, headless: bool = True, timeout_ms: int = 60000):
        self.url = url
        self.headless = headless
        self.timeout_ms = timeout_ms
        self._browser = None
        self._page = None
        self._cookie = ""
        self._x_s_common = ""

    # ---- lifecycle ---------------------------------------------------
    def start(self) -> "BrowserSigner":
        from camoufox.sync_api import Camoufox

        self._browser = Camoufox(headless=self.headless, os="windows", locale="zh-CN",
                                 geoip=False, humanize=False)
        self._ctx = self._browser.__enter__()
        self._page = self._ctx.new_page()
        self._page.goto(self.url, wait_until="domcontentloaded", timeout=self.timeout_ms)
        self._page.wait_for_function("() => typeof window.mnsv2 === 'function'", timeout=self.timeout_ms)
        self._cookie = self._build_cookie()
        return self

    def _build_cookie(self) -> str:
        cookies = self._ctx.cookies()
        keep = {}
        for c in cookies:
            dom = c.get("domain", "")
            if "xiaohongshu.com" in dom:
                keep.setdefault(c["name"], c["value"])
        order = ["abRequestId", "ets", "webBuild", "a1", "webId", "gid", "xsecappid", "loadts",
                 "websectiga", "sec_poison_id", "web_session", "unread"]
        parts = [f"{k}={keep[k]}" for k in order if k in keep]
        parts += [f"{k}={v}" for k, v in keep.items() if k not in order]
        return "; ".join(parts)

    def close(self) -> None:
        try:
            if self._browser is not None:
                self._browser.__exit__(None, None, None)
        except Exception:
            pass

    # ---- signing -----------------------------------------------------
    def x3(self, sign_string: str, x5: str, path_md5: str) -> str:
        if self._page is None:
            raise SignerNotReady("call start() first")
        out = self._page.evaluate(
            """([s, x5, p]) => {
                const v = window.mnsv2(s, x5, p);
                return typeof v === 'string' ? v : String(v);
            }""",
            [sign_string, x5, path_md5],
        )
        if not out or not str(out).startswith("mns0301_"):
            raise SignerNotReady(f"unexpected mnsv2 output: {str(out)[:80]}")
        return str(out)

    def refresh(self) -> None:
        """Re-read cookies (they rotate) without reloading the page."""
        try:
            self._cookie = self._build_cookie()
        except Exception:
            pass

    # ---- accessors ---------------------------------------------------
    @property
    def cookie(self) -> str:
        return self._cookie

    @property
    def x_s_common(self) -> str:
        return self._x_s_common

    @x_s_common.setter
    def x_s_common(self, value: str) -> None:
        self._x_s_common = value

    def page_meta(self) -> dict[str, Any]:
        return {
            "url": self._page.url if self._page else None,
            "cookie": self._cookie,
            "ua": self._page.evaluate("() => navigator.userAgent") if self._page else None,
            "web_build": self._page.evaluate("() => (document.cookie.match(/webBuild=([^;]+)/)||[])[1] || null") if self._page else None,
        }
