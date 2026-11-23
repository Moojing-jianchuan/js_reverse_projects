import sys, time, json
sys.path.insert(0, ".")
from camoufox.sync_api import Camoufox
with Camoufox(headless=False, os="windows", locale="zh-CN", main_world_eval=True) as b:
    ctx = b.contexts[0] if b.contexts else b.new_context()
    p = ctx.pages[0] if ctx.pages else ctx.new_page()
    p.goto("https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3", wait_until="load", timeout=60000)
    for i in range(5):
        time.sleep(4)
        info = p.evaluate("() => ({mnsv2: typeof window.mnsv2, dsf: typeof window._dsf, cards: document.querySelectorAll('.note-item').length})")
        print("CHECK", i, json.dumps(info), flush=True)
        if info["mnsv2"] == "function":
            print("X3", str(p.evaluate("() => window.mnsv2('/api/sns/web/v1/homefeed{}','u1','p1')"))[:44], flush=True)
            break
