import sys, time, json
sys.path.insert(0, ".")
from camoufox.sync_api import Camoufox
with Camoufox(headless=False, os="windows", locale="zh-CN", main_world_eval=True) as b:
    ctx = b.contexts[0] if b.contexts else b.new_context()
    p = ctx.pages[0] if ctx.pages else ctx.new_page()
    p.goto("https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3", wait_until="load", timeout=60000)
    time.sleep(6)
    print("DRIVER", json.dumps(p.evaluate("""() => ({wd: navigator.webdriver, ua: navigator.userAgent, hc: navigator.hardwareConcurrency, dpr: devicePixelRatio, screen:[screen.width,screen.height,screen.colorDepth], plugins: navigator.plugins.length, mns: typeof window.mnsv2})""")), flush=True)
