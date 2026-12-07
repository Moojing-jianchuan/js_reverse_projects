"""collect_final.py — 纯协议采集：向本地签名服务取 h5st，用 curl_cffi 发请求，落 JSONL。
用法： python src/collect_final.py --pages 1-10 --out data/feed_pure.jsonl
"""
import argparse
import json
import time
from urllib.parse import urlencode

from curl_cffi import requests as creq

ROOT = r"D:\ds_work\js_reverse_projects\jd_h5st"
SIGN_URL = "http://127.0.0.1:8903/sign"

WHITELIST = ["__jda", "__jdb", "__jdc", "__jdv", "__jdu", "3AB9D23F7A4B3CSS",
             "3AB9D23F7A4B3C9B", "sdtoken", "PCSYCityID", "areaId", "ipLoc-djd",
             "wlfstk_smdl", "shshshfpa", "shshshfpx", "shshshfpb"]


def load_ctx():
    with open(f"{ROOT}\\captures\\creds.json", encoding="utf-8") as f:
        creds = json.load(f)
    with open(f"{ROOT}\\captures\\cookie_jd.txt", encoding="utf-8") as f:
        raw = f.read().strip()
    ck = {}
    for part in raw.split(";"):
        if "=" in part:
            k, v = part.split("=", 1)
            ck[k.strip()] = v.strip()
    return creds, ck


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pages", default="1-5")
    ap.add_argument("--out", default="data/feed_pure.jsonl")
    ap.add_argument("--delay", type=float, default=1.2)
    ap.add_argument("--pagesize", type=int, default=25)
    a = ap.parse_args()

    creds, ck = load_ctx()
    ua = creds["ua"]
    cookie_header = "; ".join(f"{k}={ck[k]}" for k in WHITELIST if k in ck)

    pages = []
    for part in a.pages.split(","):
        if "-" in part:
            s, e = part.split("-")
            pages.extend(range(int(s), int(e) + 1))
        else:
            pages.append(int(part))

    out_path = f"{ROOT}\\{a.out.replace('/', chr(92))}"
    ok = fail = 0
    total = 0
    with open(out_path, "w", encoding="utf-8") as fh:
        for idx, page in enumerate(pages):
            try:
                r0 = creq.get(f"{SIGN_URL}?page={page}&pagesize={a.pagesize}", timeout=20)
                j = r0.json()
            except Exception as e:  # noqa: BLE001
                print(f"page={page} SIGN_ERR {e}")
                fail += 1
                continue

            qs = urlencode({
                "appid": "www-jd-com", "client": "pc", "clientVersion": "1.0.0",
                "t": str(j["t"]), "uuid": ck.get("__jda", ""), "body": j["body"],
                "functionId": "pc_home_feed", "h5st": j["h5st"],
                "x-api-eid-token": ck.get("3AB9D23F7A4B3CSS", ""), "loginType": "3",
            })
            headers = {
                "user-agent": ua,
                "accept": "application/json, text/plain, */*",
                "accept-language": "zh-CN,zh;q=0.9",
                "x-referer-page": "https://www.jd.com/",
                "x-rp-client": "h5_2.2.0",
                "origin": "https://www.jd.com",
                "referer": "https://www.jd.com/",
                "cookie": cookie_header,
                "sec-fetch-dest": "empty", "sec-fetch-mode": "cors", "sec-fetch-site": "same-site",
            }
            try:
                r = creq.get("https://api.m.jd.com/?" + qs, headers=headers,
                             impersonate="firefox147", timeout=20)
                txt = r.text
                p = json.loads(txt) if txt else {}
            except Exception as e:  # noqa: BLE001
                print(f"page={page} REQ_ERR {e}")
                fail += 1
                continue

            data = p.get("data") or {}
            lst = data.get("feedList") or data.get("list") or []
            prices = {x.get("id"): x for x in (data.get("priceList") or [])}
            code = p.get("code")
            print(f"page={page}\thttp={r.status_code}\tcode={code}\titems={len(lst)}\tbytes={len(txt)}")
            if r.status_code == 200 and code == 0 and lst:
                ok += 1
                recs = []
                for it in lst:
                    sku = it.get("sku") or ""
                    if not sku:
                        continue
                    pr = prices.get("J_" + str(sku), {})
                    recs.append({
                        "page": page, "sku": sku,
                        "title": it.get("t") or "",
                        "spu": it.get("spu") or "",
                        "endTime": it.get("endTime") or "",
                        "jdPrice": pr.get("p") or it.get("jp") or "",
                        "originPrice": pr.get("op") or it.get("op") or "",
                        "marketPrice": pr.get("mp") or it.get("mp") or "",
                        "subsidy": pr.get("subsidyPrice") or "",
                        "img": ("https://img14.360buyimg.com/n1/" + it["img"]) if it.get("img") else "",
                        "url": it.get("target_url") or f"https://item.jd.com/{sku}.html",
                        "source": it.get("source") or "",
                    })
                total += len(recs)
                fh.write(json.dumps({"page": page, "items": recs}, ensure_ascii=False) + "\n")
                fh.flush()
            else:
                fail += 1
                if fail >= 3 and ok == 0:
                    print("[abort] 连续失败，停止")
                    break
            if idx < len(pages) - 1:
                time.sleep(a.delay)

    print(f"\n完成 ok={ok} fail={fail} 商品数={total} -> {out_path}")


if __name__ == "__main__":
    main()

