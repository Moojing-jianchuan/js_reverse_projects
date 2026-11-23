"""Decide whether the locally generated mns0201_ token is accepted by edith."""
import json
import pathlib
import subprocess
import sys
import time

from curl_cffi import requests

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT))
import xhs_sign as S

PATH = "/api/sns/web/v1/homefeed"
cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
BODY = json.dumps({
    "cursor_score": "", "num": 43, "refresh_type": 1, "note_index": 22,
    "unread_begin_note_id": "", "unread_end_note_id": "", "unread_note_count": 0,
    "category": cfg.get("channel_id", "homefeed.fashion_v3"), "search_key": "",
    "need_num": 18, "image_formats": ["jpg", "webp", "avif"], "need_filter_image": False,
}, separators=(",", ":"))

req = json.dumps({"sign": PATH + BODY, "x5": S.md5hex(PATH + BODY), "path": S.md5hex(PATH)})
proc = subprocess.run(["node", str(ROOT / "signer" / "server.mjs")], input=req + "\n\n",
                      capture_output=True, text=True, encoding="utf-8", timeout=120)
print("signer stdout:\n" + proc.stdout.strip())
lines = [l for l in proc.stdout.splitlines() if l.strip()]
x3 = None
for line in lines:
    try:
        obj = json.loads(line)
    except Exception:
        continue
    if obj.get("x3"):
        x3 = obj["x3"]
if not x3:
    print("no x3 from signer; stderr:", proc.stderr[-500:])
    raise SystemExit(2)

sig = S.sign(PATH, BODY, x3)
headers = {
    "accept": "application/json, text/plain, */*",
    "accept-language": "zh-CN,zh;q=0.9",
    "content-type": "application/json;charset=utf-8",
    "x-s": sig["x-s"],
    "x-t": str(int(time.time() * 1000)),
    "x-s-common": cfg["x_s_common"],
    "xy-direction": "83",
    "origin": "https://www.xiaohongshu.com",
    "referer": "https://www.xiaohongshu.com/",
    "cookie": cfg["cookie"],
}
r = requests.post("https://edith.xiaohongshu.com" + PATH, headers=headers, data=BODY.encode(),
                  impersonate="chrome124", timeout=25)
try:
    j = r.json()
    code = j.get("code"); items = (j.get("data") or {}).get("items")
    n = len(items) if items else None
except Exception:
    code, n = None, None
print(json.dumps({"x3_prefix": x3[:9], "x3_len": len(x3), "status": r.status_code,
                  "code": code, "items": n, "head": r.text[:160]}, ensure_ascii=False, indent=2))

