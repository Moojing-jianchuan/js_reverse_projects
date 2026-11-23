import sys, time, json
sys.path.insert(0, ".")
from camoufox.sync_api import Camoufox
with Camoufox(headless=False, os="windows", locale="zh-CN") as b:
    p = b.new_page()
    p.goto("https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3", wait_until="domcontentloaded", timeout=45000)
    for i in range(6):
        time.sleep(3)
        info = p.evaluate("""() => ({url: location.href, mnsv2: typeof window.mnsv2, webmsxyw: typeof window._webmsxyw, dsf: typeof window._dsf, bc: typeof window.__bc, scripts: document.scripts.length, title: document.title})""")
        print(json.dumps(info, ensure_ascii=False), flush=True)
        if info.get("mnsv2") == "function":
            break
    try:
        print("x3:", str(p.evaluate("() => window.mnsv2('/api/sns/web/v1/homefeed{}','u1','p1')"))[:50])
    except Exception as e:
        print("call err", str(e)[:200])
