import json
from curl_cffi import requests as creq
UA = json.load(open(r"D:\ds_work\js_reverse_projects\jd_h5st\captures\creds.json", encoding="utf-8"))["ua"]
sku = "10226481903640"
cands = [
  f"https://cdnware.m.jd.com/c1/skuDetail/0/01/{sku}.json",
  f"https://cdnware.m.jd.com/c1/skuDetail/0/{sku}.json",
  f"https://item.m.jd.com/ware/detail.json?wareId={sku}",
]
for u in cands:
    try:
        r = creq.get(u, headers={"user-agent":UA,"referer":"https://item.m.jd.com/"}, impersonate="firefox147", timeout=15)
        t = r.text
        print(f"{u.split('//')[1][:60]:62} http={r.status_code} len={len(t)}  head={t[:120]!r}")
    except Exception as e:
        print(f"{u} ERR {e}")
