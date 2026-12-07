"""enrich_titles.py — 给 feed 里的 SKU 补商品标题
来源：https://item.m.jd.com/product/<sku>.html 里的 `"skuName":"..."`（结构化字段，无需清洗）
特性：断点续采（已采过的跳过）、限速、失败重试、JSONL 落盘
用法：python src/enrich_titles.py --limit 20 --delay 0.8
"""
import argparse
import json
import os
import re
import time
import sys
try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

from curl_cffi import requests as creq

ROOT = r"D:\ds_work\js_reverse_projects\jd_h5st"
OUT = os.path.join(ROOT, "data", "titles.jsonl")
FEEDS = [os.path.join(ROOT, "data", "feed_pure.jsonl"), os.path.join(ROOT, "data", "feed_pure2.jsonl")]

UA = json.load(open(os.path.join(ROOT, "captures", "creds.json"), encoding="utf-8"))["ua"]
RE_SKUNAME = re.compile(r'"skuName"\s*:\s*"((?:[^"\\]|\\.)*)"')


def decode_js_string(s):
    """页面里的字符串可能带 \\uXXXX 转义，还原成可读文本"""
    try:
        return json.loads('"' + s + '"')
    except Exception:  # noqa: BLE001
        return s


def load_done():
    done = {}
    if os.path.exists(OUT):
        for line in open(OUT, encoding="utf-8"):
            try:
                o = json.loads(line)
                if o.get("title"):
                    done[str(o["sku"])] = o["title"]
            except Exception:  # noqa: BLE001
                pass
    return done


def feed_skus():
    seen = set()
    out = []
    for f in FEEDS:
        if not os.path.exists(f):
            continue
        for line in open(f, encoding="utf-8"):
            o = json.loads(line)
            for it in o.get("items", []):
                s = str(it["sku"])
                if s not in seen:
                    seen.add(s)
                    out.append(s)
    return out


def fetch_title(sku, timeout=20):
    url = f"https://item.m.jd.com/product/{sku}.html"
    r = creq.get(url, headers={"user-agent": UA, "referer": "https://www.jd.com/"},
                 impersonate="firefox147", timeout=timeout)
    if r.status_code != 200:
        return None, f"http {r.status_code}"
    m = RE_SKUNAME.search(r.text)
    if not m:
        return None, f"no skuName (len {len(r.text)})"
    return decode_js_string(m.group(1)), None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=20)
    ap.add_argument("--delay", type=float, default=0.8)
    ap.add_argument("--retries", type=int, default=2)
    a = ap.parse_args()

    done = load_done()
    skus = [s for s in feed_skus() if s not in done]
    print(f"总 SKU {len(feed_skus())}，已完成 {len(done)}，本次处理 {min(a.limit, len(skus))}")
    skus = skus[: a.limit]

    ok = fail = 0
    with open(OUT, "a", encoding="utf-8") as fh:
        for i, sku in enumerate(skus):
            title, err = None, None
            for attempt in range(a.retries + 1):
                try:
                    title, err = fetch_title(sku)
                except Exception as e:  # noqa: BLE001
                    err = str(e)[:80]
                if title:
                    break
                time.sleep(1.0 + attempt)
            if title:
                fh.write(json.dumps({"sku": sku, "title": title}, ensure_ascii=False) + "\n")
                fh.flush()
                ok += 1
                print(f"[{i+1}/{len(skus)}] {sku} [OK] {title[:60]}")
            else:
                fail += 1
                print(f"[{i+1}/{len(skus)}] {sku} [FAIL] {err}")
            if i < len(skus) - 1:
                time.sleep(a.delay)
    print(f"\n完成 ok={ok} fail={fail}  累计标题 {len(done) + ok} -> {OUT}")


if __name__ == "__main__":
    main()

