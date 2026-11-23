import sys, time, json
sys.path.insert(0, ".")
from camoufox.sync_api import Camoufox
probe = """() => ({mnsv2: typeof window.mnsv2, webmsxyw: typeof window._webmsxyw, dsf: typeof window._dsf, bc: typeof window.__bc, ls: Object.keys(localStorage).length, sdt: (localStorage.getItem('sdt_source_storage_key')||'').length})"""
prof = r"D:\ds_work\js_reverse_projects\xhs_homefeed\prof"
with Camoufox(headless=False, os="windows", locale="zh-CN", persistent_context=True, user_data_dir=prof) as ctx:
    p = ctx.pages[0] if getattr(ctx, "pages", None) else ctx.new_page()
    for attempt in range(2):
        p.goto("https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3", wait_until="load", timeout=60000)
        for i in range(4):
            time.sleep(4)
            info = p.evaluate(probe)
            print("CHECK", attempt, i, json.dumps(info), flush=True)
            if info["mnsv2"] == "function":
                print("X3", str(p.evaluate("() => window.mnsv2('/api/sns/web/v1/homefeed{}','u1','p1')"))[:44], flush=True)
                raise SystemExit(0)
