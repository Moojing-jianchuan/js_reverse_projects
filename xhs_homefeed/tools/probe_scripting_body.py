import sys, time, json
sys.path.insert(0, ".")
from camoufox.sync_api import Camoufox
bodies = {}
def on_resp(r):
    if 'scripting' in r.url or '/sec/v1/ds' in r.url:
        try:
            t = r.text()
        except Exception as e:
            t = 'ERR:'+str(e)[:80]
        bodies[r.url] = (r.status, len(t), t[:300])
with Camoufox(headless=False, os="windows", locale="zh-CN") as b:
    p = b.new_page()
    p.on("response", on_resp)
    p.goto("https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3", wait_until="load", timeout=60000)
    time.sleep(8)
    for u,(st,ln,head) in bodies.items():
        print("RESP", st, ln, u[:80], "|", head.replace("\n"," ")[:220], flush=True)
    print("GLOBALS", p.evaluate("() => ({mnsv2: typeof window.mnsv2, dsf: typeof window._dsf})"), flush=True)
