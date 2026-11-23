import sys, time, json
sys.path.insert(0, ".")
from camoufox.sync_api import Camoufox
errs, reqs = [], []
with Camoufox(headless=False, os="windows", locale="zh-CN", main_world_eval=True) as b:
    p = b.pages[0] if b.pages else b.new_page()
    p.on("console", lambda m: errs.append((m.type, m.text[:200])) if m.type in ("error","warning") else None)
    p.on("pageerror", lambda e: errs.append(("pageerror", str(e)[:200])))
    p.on("request", lambda r: reqs.append(r.url))
    p.goto("https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3", wait_until="load", timeout=60000)
    time.sleep(8)
    info = p.evaluate("""() => ({cards: document.querySelectorAll('.note-item').length, title: document.title, mns: typeof window.mnsv2, urls: performance.getEntriesByType('resource').filter(e=>e.name.includes('edith')||e.name.includes('/api/')).map(e=>e.name).slice(0,8)})""")
    print("INFO", json.dumps(info, ensure_ascii=False)[:600], flush=True)
    print("ERRORS", json.dumps(errs[:8], ensure_ascii=False)[:900], flush=True)
    api = [u for u in reqs if 'edith' in u or '/api/' in u]
    print("API_COUNT", len(api), json.dumps(api[:6], ensure_ascii=False)[:400], flush=True)
