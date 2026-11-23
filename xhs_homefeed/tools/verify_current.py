"""Verify the local client against the current site state (site now redirects to rednote, webBuild 7.0.0).

Tries: (a) stored x-s-common, (b) no x-s-common at all.
"""
import json
import pathlib
import sys
import time

from curl_cffi import requests

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import xhs_sign as S  # noqa: E402

PATH = "/api/sns/web/v1/homefeed"
BODY = json.dumps({
    "cursor_score": "", "num": 43, "refresh_type": 1, "note_index": 22,
    "unread_begin_note_id": "", "unread_end_note_id": "", "unread_note_count": 0,
    "category": "homefeed.fashion_v3", "search_key": "", "need_num": 18,
    "image_formats": ["jpg", "webp", "avif"], "need_filter_image": False,
}, separators=(",", ":"))

X3 = sys.argv[1] if len(sys.argv) > 1 else None
COOKIE = sys.argv[2] if len(sys.argv) > 2 else None
if not X3 or not COOKIE:
    print("usage: python tools/verify_current.py <x3> <cookie>")
    raise SystemExit(2)

cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
sig = S.sign(PATH, BODY, X3)

for label, common in (("with-old-common", cfg.get("x_s_common") or None), ("no-common", None)):
    headers = {
        "accept": "application/json, text/plain, */*",
        "accept-language": "zh-CN,zh;q=0.9",
        "content-type": "application/json;charset=utf-8",
        "x-s": sig["x-s"],
        "x-t": str(int(time.time() * 1000)),
        "xy-direction": "83",
        "origin": "https://www.xiaohongshu.com",
        "referer": "https://www.xiaohongshu.com/",
        "cookie": COOKIE,
    }
    if common:
        headers["x-s-common"] = common
    r = requests.post("https://edith.xiaohongshu.com" + PATH, headers=headers,
                      data=BODY.encode(), impersonate="chrome124", timeout=25)
    try:
        j = r.json()
        code = j.get("code")
        items = (j.get("data") or {}).get("items")
        n = len(items) if items else None
    except Exception:
        code, n = None, None
    print(json.dumps({"variant": label, "status": r.status_code, "code": code, "items": n,
                      "head": r.text[:120]}, ensure_ascii=False), flush=True)
    time.sleep(1)
