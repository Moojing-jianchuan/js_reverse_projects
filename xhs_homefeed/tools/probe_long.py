import sys, time, json
sys.path.insert(0, ".")
from camoufox.sync_api import Camoufox
with Camoufox(headless=False, os="windows", locale="zh-CN", main_world_eval=True) as b:
    ctx = b.contexts[0] if b.contexts else b.new_context()
    p = ctx.pages[0] if ctx.pages else ctx.new_page()
    p.goto("https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3", wait_until="load", timeout=60000)
    t0 = time.time()
    for i in range(18):
        time.sleep(5)
        st = p.evaluate("() => ({m: typeof window.mnsv2, d: typeof window._dsf, b: typeof window.__bc})")
        print("T+%ds" % int(time.time()-t0), json.dumps(st), flush=True)
        if st["m"] == "function":
            print("X3", str(p.evaluate("() => window.mnsv2('/api/sns/web/v1/homefeed{}','u1','p1')"))[:44], flush=True)
            break
        if i == 5:
            p.mouse.wheel(0, 2000)
