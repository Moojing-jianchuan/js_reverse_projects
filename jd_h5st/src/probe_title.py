"""probe_title.py — 验证能否纯协议取到商品标题
思路：feed 里没有 name，去详情页 HTML 的 <title> 取。
先用少量 SKU 试探，确认可控再批量。
"""
import json
import re
import sys

from curl_cffi import requests as creq

ROOT = r"D:\ds_work\js_reverse_projects\jd_h5st"
UA = json.load(open(f"{ROOT}\\captures\\creds.json", encoding="utf-8"))["ua"]

# 取 feed 里前几个 sku
skus = []
for line in open(f"{ROOT}\\data\\feed_pure.jsonl", encoding="utf-8"):
    o = json.loads(line)
    for it in o["items"]:
        skus.append(str(it["sku"]))
    if len(skus) >= 3:
        break
skus = skus[:3]
print("待测 SKU:", skus)

PATTERNS = [
    r"<title>([^<]*)</title>",
    r'"skuName"\s*:\s*"([^"]+)"',
    r'"wname"\s*:\s*"([^"]+)"',
    r'"name"\s*:\s*"([^"]{2,120})"',
]

for sku in skus:
    for url in (f"https://item.jd.com/{sku}.html", f"https://item.m.jd.com/product/{sku}.html"):
        try:
            r = creq.get(url, headers={"user-agent": UA}, impersonate="firefox147", timeout=20)
            txt = r.text
            hit = None
            for p in PATTERNS:
                m = re.search(p, txt)
                if m:
                    hit = (p[:16], m.group(1)[:80])
                    break
            print(f"{sku} {url.split('//')[1][:28]:30} http={r.status_code} len={len(txt):7} -> {hit}")
        except Exception as e:  # noqa: BLE001
            print(f"{sku} {url} ERR {e}")
