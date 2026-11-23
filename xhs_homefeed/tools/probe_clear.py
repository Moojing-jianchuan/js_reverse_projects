import sys, time, json
sys.path.insert(0, ".")
from camoufox.sync_api import Camoufox
with Camoufox(headless=False, os="windows", locale="zh-CN", main_world_eval=True) as b:
    ctx = b.contexts[0] if b.contexts else b.new_context()
    p = ctx.pages[0] if ctx.pages else ctx.new_page()
    p.goto("https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3", wait_until="load", timeout=60000)
    time.sleep(3)
    p.evaluate("() => { localStorage.clear(); sessionStorage.clear(); }")
    ctx.clear_cookies()
    p.goto("https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3", wait_until="load", timeout=60000)
    for i in range(10):
        time.sleep(4)
        st = p.evaluate("() => ({m: typeof window.mnsv2, d: typeof window._dsf, b: typeof window.__bc, cards: document.querySelectorAll('.note-item').length})")
        print("CHECK", i, json.dumps(st), flush=True)
        if st["m"] == "function":
            out = p.evaluate("() => window.mnsv2('/api/sns/web/v1/homefeed{}','u1','p1')")
            print("X3", str(out)[:46], "len", len(str(out)), flush=True)
            break
