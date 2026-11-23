"""Probe whether the gateway really validates x3 (mnsv2) content, or only its shape."""
import json
import pathlib
import sys
import time

from curl_cffi import requests

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import xhs_sign as S

ROOT = pathlib.Path(__file__).resolve().parent.parent
sample = json.loads((ROOT / "samples" / "homefeed_request_248.json").read_text(encoding="utf-8"))
COOKIE = sample["cookies"]
PATH = "/api/sns/web/v1/homefeed"
BODY = sample["body"]
COMMON = sample["headers"]["x-s-common"]

variants = {
    "real_len_random": S.fake_mns(seed=b"\xa5"),
    "all_A": S.fake_mns(char="A"),
    "prefix_only": "mns0301_" + "A" * 8,
}

out = []
for name, x3 in variants.items():
    sig = S.sign(PATH, BODY, x3)
    headers = {
        "accept": "application/json, text/plain, */*",
        "content-type": "application/json;charset=utf-8",
        "x-s": sig["x-s"],
        "x-t": str(int(time.time() * 1000)),
        "x-s-common": COMMON,
        "xy-direction": "83",
        "origin": "https://www.xiaohongshu.com",
        "referer": "https://www.xiaohongshu.com/",
        "cookie": COOKIE,
    }
    r = requests.post("https://edith.xiaohongshu.com" + PATH, headers=headers,
                      data=BODY.encode(), impersonate="chrome124", timeout=20)
    try:
        j = r.json()
        code = j.get("code")
        items = (j.get("data") or {}).get("items")
        n = len(items) if items else None
    except Exception:
        code, n = None, None
    out.append({"variant": name, "x3len": len(x3), "status": r.status_code, "code": code,
                "items": n, "head": r.text[:120]})
    print(json.dumps(out[-1], ensure_ascii=False), flush=True)
    time.sleep(1)

(ROOT / "out" / "x3_probe.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")

