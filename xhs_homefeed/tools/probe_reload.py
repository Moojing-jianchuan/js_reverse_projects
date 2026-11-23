import sys, time, json
sys.path.insert(0, ".")
from camoufox.sync_api import Camoufox
with Camoufox(headless=False, os="windows", locale="zh-CN") as b:
    p = b.new_page()
    probe = """() => ({mnsv2: typeof window.mnsv2, webmsxyw: typeof window._webmsxyw, dsf: typeof window._dsf, bc: typeof window.__bc, cookie: (document.cookie||'').slice(0,60)})"""
    for attempt in range(3):
        p.goto("https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3", wait_until="load", timeout=60000)
        time.sleep(6)
        info = p.evaluate(probe)
        print("ATTEMPT", attempt, json.dumps(info, ensure_ascii=False), flush=True)
        if info["mnsv2"] == "function":
            print("X3", str(p.evaluate("() => window.mnsv2('/api/sns/web/v1/homefeed{}','u1','p1')"))[:40], flush=True)
            break
        time.sleep(2)
