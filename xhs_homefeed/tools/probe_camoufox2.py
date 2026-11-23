import sys, time, json
sys.path.insert(0, ".")
from camoufox.sync_api import Camoufox
urls = []
with Camoufox(headless=False, os="windows", locale="zh-CN") as b:
    p = b.new_page()
    p.on("request", lambda r: urls.append(r.url))
    p.on("console", lambda m: None)
    p.goto("https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3", wait_until="load", timeout=60000)
    time.sleep(5)
    p.mouse.wheel(0, 1200); time.sleep(3)
    p.mouse.wheel(0, 1500); time.sleep(4)
    info = p.evaluate("""() => ({mnsv2: typeof window.mnsv2, dsf: typeof window._dsf, bc: typeof window.__bc})""")
    print("INFO", json.dumps(info), flush=True)
    sec = [u for u in urls if 'sec' in u or 'edith' in u]
    print("SEC_URLS", json.dumps(sec[:12], ensure_ascii=False), flush=True)
    print("N_REQ", len(urls), flush=True)
    try:
        print("X3", str(p.evaluate("() => window.mnsv2('/api/sns/web/v1/homefeed{}','u1','p1')"))[:40])
    except Exception as e:
        print("ERR", str(e)[:150])
