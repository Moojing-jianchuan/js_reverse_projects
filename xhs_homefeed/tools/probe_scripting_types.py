"""Probe which `type` values the scripting endpoint accepts (hunting for the mns program)."""
import json
import pathlib

from curl_cffi import requests

ROOT = pathlib.Path(__file__).resolve().parent.parent
cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
headers = {
    "accept": "*/*",
    "accept-language": "zh-CN,zh;q=0.9",
    "content-type": "application/json;charset=utf-8",
    "origin": "https://www.xiaohongshu.com",
    "referer": "https://www.xiaohongshu.com/",
    "cookie": cfg["cookie"],
}
for t in ["ds", "mns", "mnsv2", "sign", "sdt", "fingerprint"]:
    body = {"callFrom": "web", "callback": "", "type": t, "appId": "xhs-pc-web"}
    try:
        r = requests.post("https://as.xiaohongshu.com/api/sec/v1/scripting", headers=headers,
                          data=json.dumps(body, separators=(",", ":")).encode(),
                          impersonate="chrome124", timeout=20)
        try:
            j = r.json()
            code = j.get("code")
            data = (j.get("data") or {}).get("data") or ""
            extra = {k: str(v)[:40] for k, v in j.items() if k not in ("data",)}
        except Exception:
            code, data, extra = "non-json", r.text, {}
        print(json.dumps({"type": t, "status": r.status_code, "code": code,
                          "codeLen": len(data), "head": str(data)[:60], "extra": extra},
                         ensure_ascii=False), flush=True)
        if data and len(data) > 1000:
            (ROOT / "samples" / "sdk" / f"scripting_{t}.json").write_text(
                json.dumps(j, ensure_ascii=False), encoding="utf-8")
    except Exception as e:
        print(json.dumps({"type": t, "err": str(e)[:120]}, ensure_ascii=False), flush=True)
