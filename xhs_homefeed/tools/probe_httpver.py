"""Which HTTP versions does edith accept for a validly signed request?"""
import json
import pathlib
import sys
import time

from curl_cffi import CurlHttpVersion, requests

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import xhs_sign as S

ROOT = pathlib.Path(__file__).resolve().parent.parent
tok = json.loads((ROOT / "out" / "page_token.json").read_text(encoding="utf-8-sig"))
sample = json.loads((ROOT / "samples" / "homefeed_request_248.json").read_text(encoding="utf-8"))

versions = {
    "h1": CurlHttpVersion.V1_1,
    "h2": CurlHttpVersion.V2_0,
    "h3": CurlHttpVersion.V3,
    "default": None,
}

BASE = {
    "accept": "application/json, text/plain, */*",
    "content-type": "application/json;charset=utf-8",
    "x-s": tok["xs"],
    "x-t": str(tok["xt"]),
    "x-s-common": sample["headers"]["x-s-common"],
    "xy-direction": "83",
    "origin": "https://www.xiaohongshu.com",
    "referer": "https://www.xiaohongshu.com/",
    "cookie": tok["cookie"],
}

for name, ver in versions.items():
    kw = {"http_version": ver} if ver is not None else {}
    try:
        r = requests.post("https://edith.xiaohongshu.com/api/sns/web/v1/homefeed", headers=BASE,
                          data=tok["body"].encode(), impersonate="chrome124",
                          timeout=20, **kw)
        st, txt = r.status_code, r.text[:100]
        hv = r.http_version
    except Exception as e:
        st, txt, hv = "ERR", str(e)[:120], None
    print(json.dumps({"http": name, "status": st, "http_version": hv, "head": txt}, ensure_ascii=False), flush=True)
    time.sleep(1)

