"""Probe more `type` values on the scripting endpoint, looking for the runtime mns installer."""
import json
import pathlib

from curl_cffi import requests

ROOT = pathlib.Path(__file__).resolve().parent.parent
cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
headers = {
    "accept": "*/*",
    "content-type": "application/json;charset=utf-8",
    "origin": "https://www.xiaohongshu.com",
    "referer": "https://www.xiaohongshu.com/",
    "cookie": cfg["cookie"],
}
types = ["sdt_source", "sdtSource", "source", "core", "main", "v2", "webmssdk", "webmsxyw",
         "protect", "signv2", "platform", "base", "mns0301", "mns3", "ds2", "sdk"]
for t in types:
    body = {"callFrom": "web", "callback": "", "type": t, "appId": "xhs-pc-web"}
    try:
        r = requests.post("https://as.xiaohongshu.com/api/sec/v1/scripting", headers=headers,
                          data=json.dumps(body, separators=(",", ":")).encode(),
                          impersonate="chrome124", timeout=20)
        try:
            j = r.json()
            code = j.get("code")
            data = (j.get("data") or {}).get("data") or ""
        except Exception:
            code, data = "non-json", r.text
        marker = ""
        if data:
            for kw in ("signV2Init", "_0x31ad27", "mnsv2", "_ace_"):
                if kw in data:
                    marker += kw + ","
        print(json.dumps({"type": t, "status": r.status_code, "code": code,
                          "len": len(data), "head": data[:40], "marks": marker},
                         ensure_ascii=False), flush=True)
        if data and len(data) > 60000:
            (ROOT / "samples" / "sdk" / f"scripting_{t}.json").write_text(
                json.dumps(j, ensure_ascii=False), encoding="utf-8")
    except Exception as e:
        print(json.dumps({"type": t, "err": str(e)[:100]}, ensure_ascii=False), flush=True)
