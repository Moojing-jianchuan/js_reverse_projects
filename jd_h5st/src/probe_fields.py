import json, re
from curl_cffi import requests as creq
UA = json.load(open(r"D:\ds_work\js_reverse_projects\jd_h5st\captures\creds.json", encoding="utf-8"))["ua"]
sku = "10226481903640"
r = creq.get(f"https://item.m.jd.com/product/{sku}.html", headers={"user-agent":UA}, impersonate="firefox147", timeout=20)
t = r.text
print("len", len(t))
for key in ["skuName","wareName","wname","\"name\"","shareTitle","title"]:
    for m in list(re.finditer(re.escape(key), t))[:2]:
        s = t[max(0,m.start()-60):m.start()+180].replace("\n"," ")
        print(f"\n[{key}] {s}")
