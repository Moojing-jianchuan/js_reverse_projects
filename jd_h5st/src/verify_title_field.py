import json, urllib.parse
from curl_cffi import requests as creq
ROOT = r"D:\ds_work\js_reverse_projects\jd_h5st"
creds = json.load(open(ROOT+r"\captures\creds.json", encoding="utf-8"))
raw = open(ROOT+r"\captures\cookie_jd.txt", encoding="utf-8").read().strip()
ck = {}
for p in raw.split(";"):
    if "=" in p:
        k,v = p.split("=",1); ck[k.strip()]=v.strip()
WL = ["__jda","__jdb","__jdc","__jdv","__jdu","3AB9D23F7A4B3CSS","3AB9D23F7A4B3C9B","sdtoken","PCSYCityID","areaId","ipLoc-djd","wlfstk_smdl","shshshfpa","shshshfpx","shshshfpb"]
cookie = "; ".join(f"{k}={ck[k]}" for k in WL if k in ck)

# 用你的 body（带 area）取一份签名
body = json.dumps({"page":2,"pagesize":25,"area":"4_629403_629449_0.6231798829","source":"pc-home","kuangjia":1,"notJsonp":True}, separators=(",",":"), ensure_ascii=False)
sg = creq.get("http://127.0.0.1:8903/sign?page=2&pagesize=25", timeout=10).json()
body = sg["body"]
qs = urllib.parse.urlencode({"appid":"www-jd-com","client":"pc","clientVersion":"1.0.0","t":str(sg["t"]),
  "uuid":ck.get("__jda",""),"body":body,"functionId":"pc_home_feed","h5st":sg["h5st"],
  "x-api-eid-token":ck.get("3AB9D23F7A4B3CSS",""),"loginType":"3"})
r = creq.get("https://api.m.jd.com/?"+qs, headers={"user-agent":creds["ua"],"accept":"application/json, text/plain, */*",
  "x-referer-page":"https://www.jd.com/","x-rp-client":"h5_2.2.0","origin":"https://www.jd.com",
  "referer":"https://www.jd.com/","cookie":cookie,"sec-fetch-dest":"empty","sec-fetch-mode":"cors","sec-fetch-site":"same-site"},
  impersonate="firefox147", timeout=20)
print("http", r.status_code, "len", len(r.text))
j = json.loads(r.text); d = j.get("data") or {}
lst = d.get("feedList") or []
print("code", j.get("code"), "items", len(lst))
if lst:
    print("\nfeedList[0] 全部字段:")
    print(" ", ", ".join(sorted(lst[0].keys())))
    has = [k for k in lst[0] if any(w in k.lower() for w in ("name","title","wname"))]
    print(" 含 name/title 的键:", has or "【无】")
pm = d.get("productMap") or {}
if pm:
    k0 = list(pm)[0]
    print("\nproductMap[0] keys:", list(pm[k0].keys()), " 值:", json.dumps(pm[k0], ensure_ascii=False)[:200])
