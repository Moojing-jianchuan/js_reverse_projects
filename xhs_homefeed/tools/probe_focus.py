import asyncio, json
from camoufox.async_api import AsyncCamoufox

async def main():
    async with AsyncCamoufox(headless=False, os="windows", locale="zh-CN", main_world_eval=True) as b:
        ctx = b.contexts[0] if b.contexts else await b.new_context()
        page = ctx.pages[0] if ctx.pages else await ctx.new_page()
        await page.goto("https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3", wait_until="load", timeout=60000)
        await page.bring_to_front()
        await asyncio.sleep(1)
        try:
            await page.mouse.move(400, 300); await page.mouse.click(400, 300)
        except Exception as e:
            print("click err", str(e)[:80], flush=True)
        print("focus:", await page.evaluate("() => document.hasFocus()"), flush=True)
        for i in range(6):
            await asyncio.sleep(4)
            st = await page.evaluate("() => ({m: typeof window.mnsv2, b: String(window.__bc||'').length, f: document.hasFocus()})")
            print("CHECK", i, json.dumps(st), flush=True)
            if st["m"] == "function":
                out = await page.evaluate("() => window.mnsv2('/api/sns/web/v1/homefeed{}','u1','p1')")
                print("X3", str(out)[:44], "len", len(str(out)), flush=True)
                break
asyncio.run(main())
