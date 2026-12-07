"""bridge.py — 页面签名后 POST 过来，进程内立刻用 curl_cffi（Firefox TLS 指纹）发出。
用途：验证"纯协议"路线 —— 只要 TLS/HTTP2 指纹对了，Node/Python 都能拿数据。
"""
import json
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlencode

from curl_cffi import requests as creq

ROOT = r"D:\ds_work\js_reverse_projects\jd_h5st"

with open(f"{ROOT}\\captures\\cookie_jd.txt", encoding="utf-8") as f:
    COOKIE_RAW = f.read().strip()
CK = {}
for part in COOKIE_RAW.split(";"):
    if "=" in part:
        k, v = part.split("=", 1)
        CK[k.strip()] = v.strip()

WHITELIST = ["__jda", "__jdb", "__jdc", "__jdv", "__jdu", "3AB9D23F7A4B3CSS",
             "3AB9D23F7A4B3C9B", "sdtoken", "PCSYCityID", "areaId", "ipLoc-djd",
             "wlfstk_smdl", "shshshfpa", "shshshfpx", "shshshfpb"]
COOKIE = "; ".join(f"{k}={CK[k]}" for k in WHITELIST if k in CK)

with open(f"{ROOT}\\captures\\creds.json", encoding="utf-8") as f:
    UA = json.load(f)["ua"]

def _merge_cookie(live):
    """文件里的完整 cookie 打底，页面 document.cookie 覆盖上去。
    注意 document.cookie 读不到 httpOnly 项（如 __jda / eid 可能是），所以不能整份替换。"""
    merged = dict(CK)
    if live:
        for part in str(live).split(";"):
            if "=" in part:
                k, v = part.split("=", 1)
                merged[k.strip()] = v.strip()
    return "; ".join(f"{k}={merged[k]}" for k in WHITELIST if k in merged)

IMPERSONATE = sys.argv[1] if len(sys.argv) > 1 else "firefox"


class Handler(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "https://www.jd.com")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Cache-Control", "no-store")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_POST(self):
        if not self.path.startswith("/sign"):
            self.send_response(404)
            self._cors()
            self.end_headers()
            self.wfile.write(b"nf")
            return
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n).decode("utf-8")
        t0 = time.time()
        try:
            j = json.loads(raw)
            qs = urlencode({
                "appid": "www-jd-com", "client": "pc", "clientVersion": "1.0.0",
                "t": str(j["t"]), "uuid": j.get("uuid") or CK.get("__jda", ""),
                "body": j["body"], "functionId": "pc_home_feed",
                "h5st": j["h5st"],
                "x-api-eid-token": j.get("eid") or CK.get("3AB9D23F7A4B3CSS", ""),
                "loginType": "3",
            })
            headers = {
                "accept": "application/json, text/plain, */*",
                "accept-language": "zh-CN,zh;q=0.9",
                "x-referer-page": "https://www.jd.com/",
                "x-rp-client": "h5_2.2.0",
                "origin": "https://www.jd.com",
                "referer": "https://www.jd.com/",
                "cookie": _merge_cookie(j.get("cookie")),
                "sec-fetch-dest": "empty",
                "sec-fetch-mode": "cors",
                "sec-fetch-site": "same-site",
                "user-agent": (j.get("ua") or UA),
            }
            r = creq.get("https://api.m.jd.com/?" + qs, headers=headers,
                         impersonate=(j.get("imp") or IMPERSONATE), timeout=15)
            txt = r.text
            code, items = None, -1
            try:
                p = json.loads(txt)
                code = p.get("code")
                data = p.get("data") or {}
                lst = data.get("feedList") or data.get("list") or []
                items = len(lst)
            except Exception:
                pass
            out = {"http": r.status_code, "bytes": len(txt), "code": code, "items": items,
                   "ageMs": int(time.time() * 1000) - int(j["t"]),
                   "wallMs": int((time.time() - t0) * 1000), "impersonate": (j.get("imp") or IMPERSONATE)}
            print("[bridge.py]", json.dumps(out), flush=True)
            body = json.dumps(out).encode()
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except Exception as e:  # noqa: BLE001
            print("[bridge.py] ERR", e, flush=True)
            body = json.dumps({"error": str(e)}).encode()
            self.send_response(500)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    print(f"[bridge.py] listening 8902  impersonate={IMPERSONATE}  ua={UA[:50]}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", 8902), Handler).serve_forever()





