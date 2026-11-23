import sys, time, json
sys.path.insert(0, ".")
from camoufox.sync_api import Camoufox
probe = """() => ({mnsv2: typeof window.mnsv2, dsf: typeof window._dsf, bc: typeof window.__bc})"""
with Camoufox(headless=False, os="windows", locale="zh-CN", main_world_eval=True) as b:
    p = b.new_page()
    p.goto("https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3", wait_until="load", timeout=60000)
    for i in range(4):
        time.sleep(5)
        print("CHECK", i, json.dumps(p.evaluate(probe)), flush=True)
        if p.evaluate("() => typeof window.mnsv2") == "function":
            print("X3", str(p.evaluate("() => window.mnsv2('/api/sns/web/v1/homefeed{}','u1','p1')"))[:44], flush=True)
            break
