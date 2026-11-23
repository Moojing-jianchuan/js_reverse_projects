import asyncio, json, sys
from camoufox_reverse_mcp.browser import BrowserManager

async def main():
    mgr = BrowserManager()
    res = await mgr.launch({"headless": False, "os": "windows", "locale": "zh-CN"})
    print("LAUNCH", json.dumps({k: res[k] for k in ("status","headless","main_world_eval")}, ensure_ascii=False), flush=True)
    page = mgr.pages["default"]
    await page.goto("https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3", wait_until="domcontentloaded", timeout=60000)
    for i in range(8):
        await asyncio.sleep(4)
        st = await page.evaluate("() => ({m: typeof window.mnsv2, d: typeof window._dsf, b: typeof window.__bc})")
        print("CHECK", i, json.dumps(st), flush=True)
        if st["m"] == "function":
            out = await page.evaluate("() => window.mnsv2('/api/sns/web/v1/homefeed{}','u1','p1')")
            print("X3", str(out)[:50], "len", len(str(out)), flush=True)
            break
asyncio.run(main())
