"""send_offline.py — 读 captures/req.json，用 curl_cffi(FF TLS) + 强制 UA 发出。
这是「纯协议」链路的最后一环：签名由 Node 离线算，传输由 Python 仿真。
"""
import json
import sys
import time
from urllib.parse import urlencode

from curl_cffi import requests as creq

ROOT = r"D:\ds_work\js_reverse_projects\jd_h5st"
with open(f"{ROOT}\\captures\\req.json", encoding="utf-8") as f:
    j = json.load(f)

WHITELIST = ["__jda", "__jdb", "__jdc", "__jdv", "__jdu", "3AB9D23F7A4B3CSS",
             "3AB9D23F7A4B3C9B", "sdtoken", "PCSYCityID", "areaId", "ipLoc-djd",
             "wlfstk_smdl", "shshshfpa", "shshshfpx", "shshshfpb"]
ck = {}
for part in str(j.get("cookie") or "").split(";"):
    if "=" in part:
        k, v = part.split("=", 1)
        ck[k.strip()] = v.strip()
cookie_header = "; ".join(f"{k}={ck[k]}" for k in WHITELIST if k in ck)

qs = urlencode({
    "appid": "www-jd-com", "client": "pc", "clientVersion": "1.0.0",
    "t": str(j["t"]), "uuid": j.get("uuid", ""), "body": j["body"],
    "functionId": "pc_home_feed", "h5st": j["h5st"],
    "x-api-eid-token": j.get("eid", ""), "loginType": "3",
})
headers = {
    "user-agent": j["ua"],          # ← 关键：必须与 h5st 里的 sua 一致
    "accept": "application/json, text/plain, */*",
    "accept-language": "zh-CN,zh;q=0.9",
    "x-referer-page": "https://www.jd.com/",
    "x-rp-client": "h5_2.2.0",
    "origin": "https://www.jd.com",
    "referer": "https://www.jd.com/",
    "cookie": cookie_header,
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-site",
}

t0 = time.time()
r = creq.get("https://api.m.jd.com/?" + qs, headers=headers, impersonate="firefox147", timeout=20)
txt = r.text
code, items = None, -1
try:
    p = json.loads(txt)
    code = p.get("code")
    d = p.get("data") or {}
    items = len(d.get("feedList") or d.get("list") or [])
except Exception:
    pass

print(json.dumps({
    "http": r.status_code, "bytes": len(txt), "code": code, "items": items,
    "ageMs": int(time.time() * 1000) - int(j["t"]),
    "wallMs": int((time.time() - t0) * 1000),
}, ensure_ascii=False))

if items > 0:
    p = json.loads(txt)
    d = p["data"]
    lst = d.get("feedList") or d.get("list")
    print("首条:", json.dumps(lst[0], ensure_ascii=False)[:300])
