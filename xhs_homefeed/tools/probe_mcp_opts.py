import sys, time, json
sys.path.insert(0, ".")
from camoufox.sync_api import Camoufox
probe = """() => ({mnsv2: typeof window.mnsv2, webmsxyw: typeof window._webmsxyw, dsf: typeof window._dsf, bc: typeof window.__bc})"""
opts = dict(headless=False, os="windows", locale="zh-CN", main_world_eval=True, i_know_what_im_doing=True, humanize=False, geoip=False, enable_cache=True)
with Camoufox(**opts) as b:
    p = b.new_page()
    p.goto("https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3", wait_until="load", timeout=60000)
    for i in range(5):
        time.sleep(4)
        info = p.evaluate(probe)
        print("CHECK", i, json.dumps(info), flush=True)
        if info["mnsv2"] == "function":
            print("X3", str(p.evaluate("() => window.mnsv2('/api/sns/web/v1/homefeed{}','u1','p1')"))[:44], flush=True)
            break
