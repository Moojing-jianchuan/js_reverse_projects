"""edith.xiaohongshu.com client: local signature construction + browser-grade TLS.

Signature chain recovered from the site bundle (vendor-dynamic.js -> seccore_signv2):

    sign_string = path_with_query + json_body
    x5 = md5_hex(sign_string)
    x3 = mnsv2(sign_string, x5, md5_hex(path))          # JSVMP routine, see xhs_browser.py
    x-s  = "XYS_" + custom_b64(utf8(json({"x0":"4.4.3","x1":"xhs-pc-web","x2":"Windows",
                                          "x3":x3,"x4":"object","x5":x5})))
    x-t  = now_ms
    x-s-common = same custom_b64 over the device/session envelope
"""
from __future__ import annotations

import json
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Iterator

from curl_cffi import requests

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
import xhs_sign as S  # noqa: E402

HOST = "https://edith.xiaohongshu.com"
PATHS = {
    "homefeed": "/api/sns/web/v1/homefeed",
}


class StaticSigner:
    """Use a single pre-computed x3 (mns token) - handy for楠岃瘉 a known-good value."""

    def __init__(self, x3: str, cookie: str):
        self._x3 = x3
        self.cookie = cookie

    def x3(self, sign_string: str, x5: str, path_md5: str) -> str:
        return self._x3

    def close(self) -> None:
        pass


class OfflineSigner:
    """Fully offline x3: jsdom + the site's mns entity (signer/mns_code.js) + page b1 state.

    No browser, no network. Backed by offline/gen_x3_offline.cjs (line protocol).
    """

    def __init__(self, script: Path | None = None, cookie: str = ""):
        self.script = script or (ROOT / "offline" / "gen_x3_offline.cjs")
        self.cookie = cookie
        self.proc = subprocess.Popen(
            ["node", str(self.script)],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, encoding="utf-8", bufsize=1, cwd=str(ROOT),
        )
        ready = self.proc.stdout.readline() if self.proc.stdout else ""
        try:
            hello = json.loads(ready)
        except Exception:
            hello = {}
        if not hello.get("ready"):
            raise RuntimeError(f"offline signer failed to start: {ready!r} {self._stderr()}")

    def _stderr(self) -> str:
        try:
            if self.proc.stderr:
                return self.proc.stderr.read(2000)
        except Exception:
            pass
        return ""

    def x3(self, sign_string: str, x5: str, path_md5: str) -> str:
        assert self.proc.stdin
        self.proc.stdin.write(json.dumps({"sign": sign_string, "x5": x5, "path": path_md5}) + "\n")
        self.proc.stdin.flush()
        line = self.proc.stdout.readline() if self.proc.stdout else ""
        try:
            out = json.loads(line)
        except Exception:
            out = {"error": line.strip()[:200]}
        if not out.get("x3"):
            raise RuntimeError(f"offline signer error: {out} {self._stderr()}")
        return out["x3"]

    def refresh(self) -> None:
        pass

    def close(self) -> None:
        try:
            if self.proc.stdin:
                self.proc.stdin.close()
            self.proc.wait(timeout=5)
        except Exception:
            self.proc.kill()


class HomefeedClient:
    def __init__(self, config: dict[str, Any], signer=None):
        self.cfg = config
        if signer is None:
            mode = config.get("signer", "offline")
            if mode == "browser":
                from xhs_browser import BrowserSigner
                signer = BrowserSigner(url=config.get("page_url") or
                                       "https://www.xiaohongshu.com/explore?channel_id=" + config.get("channel_id", ""),
                                       headless=config.get("headless", True))
                signer.start()
            else:
                signer = OfflineSigner(cookie=config.get("cookie", ""))
        self.signer = signer
        self.owns_signer = True
        self.session = requests.Session(impersonate=config.get("impersonate", "chrome124"))
        self.x_s_common = config.get("x_s_common") or getattr(signer, "x_s_common", "") or ""

    # ---- signing -----------------------------------------------------
    def build_headers(self, path: str, body: str) -> dict[str, str]:
        x5 = S.md5hex(path + body)
        x3 = self.signer.x3(path + body, x5, S.md5hex(path))
        sig = S.sign(path, body, x3)
        if hasattr(self.signer, "refresh"):
            self.signer.refresh()  # cookies rotate; keep the request and the page in sync
        headers = {
            "accept": "application/json, text/plain, */*",
            "accept-language": "zh-CN,zh;q=0.9",
            "content-type": "application/json;charset=utf-8",
            "x-s": sig["x-s"],
            "x-t": str(int(time.time() * 1000)),
            "xy-direction": "83",
            "origin": "https://www.xiaohongshu.com",
            "referer": "https://www.xiaohongshu.com/",
            "cookie": self.signer.cookie or self.cfg.get("cookie", ""),
        }
        if self.x_s_common:
            headers["x-s-common"] = self.x_s_common
        return headers

    # ---- request -----------------------------------------------------
    def post(self, path: str, payload: dict[str, Any]) -> tuple[int, dict[str, Any]]:
        body = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
        headers = self.build_headers(path, body)
        r = self.session.post(HOST + path, headers=headers, data=body.encode("utf-8"), timeout=25)
        try:
            data = r.json()
        except Exception:
            data = {"code": None, "raw": r.text[:300]}
        return r.status_code, data

    def homefeed(self, cursor_score: str = "", note_index: int = 22) -> tuple[int, dict[str, Any]]:
        cfg = self.cfg
        payload = {
            "cursor_score": cursor_score,
            "num": cfg.get("num", 43),
            "refresh_type": 0 if cursor_score else 1,
            "note_index": note_index,
            "unread_begin_note_id": "",
            "unread_end_note_id": "",
            "unread_note_count": 0,
            "category": cfg.get("channel_id", ""),
            "search_key": "",
            "need_num": cfg.get("need_num", 18),
            "image_formats": cfg.get("image_formats", ["jpg", "webp", "avif"]),
            "need_filter_image": False,
        }
        return self.post(PATHS["homefeed"], payload)

    def pages(self, pages: int, delay_ms: int = 6000) -> Iterator[dict[str, Any]]:
        cursor, note_index = "", 22
        for i in range(pages):
            status, data = self.homefeed(cursor, note_index)
            yield {"page": i, "status": status, "data": data}
            body = data.get("data") or {}
            cursor = body.get("cursor_score") or ""
            items = body.get("items") or []
            note_index += len(items)
            if status != 200 or data.get("code") != 0 or not cursor or not items:
                break
            time.sleep(delay_ms / 1000)

    def close(self) -> None:
        if self.owns_signer and hasattr(self.signer, "close"):
            self.signer.close()

