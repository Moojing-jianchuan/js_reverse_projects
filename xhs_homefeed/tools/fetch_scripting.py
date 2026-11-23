"""Fetch the current mns/ds payload from as.xiaohongshu.com with a plain HTTP client (no browser)."""
import json
import pathlib
import sys
import time

from curl_cffi import requests

ROOT = pathlib.Path(__file__).resolve().parent.parent
cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))

BODY = {"callFrom": "web", "callback": "", "type": "ds", "appId": "xhs-pc-web"}
headers = {
    "accept": "*/*",
    "accept-language": "zh-CN,zh;q=0.9",
    "content-type": "application/json;charset=utf-8",
    "origin": "https://www.xiaohongshu.com",
    "referer": "https://www.xiaohongshu.com/",
    "cookie": cfg["cookie"],
}
r = requests.post("https://as.xiaohongshu.com/api/sec/v1/scripting", headers=headers,
                  data=json.dumps(BODY, separators=(",", ":")).encode(),
                  impersonate="chrome124", timeout=25)
print(json.dumps({"status": r.status_code, "ct": r.headers.get("content-type"), "len": len(r.text),
                  "head": r.text[:160]}, ensure_ascii=False), flush=True)

if r.status_code == 200:
    try:
        j = r.json()
    except Exception:
        j = None
    if j and j.get("data", {}).get("data"):
        out = ROOT / "samples" / "sdk" / "sec_scripting_live.json"
        out.write_text(json.dumps(j, ensure_ascii=False), encoding="utf-8")
        print("saved ->", out, "code len", len(j["data"]["data"]), "secPoisonId", j.get("secPoisonId", "")[:36])
    else:
        print("no data field; keys:", list(j.keys()) if isinstance(j, dict) else type(j))
