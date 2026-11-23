import asyncio, json, pathlib
from camoufox.async_api import AsyncCamoufox
DS = json.loads(pathlib.Path("samples/sdk/sec_scripting_resp_103.js").read_text(encoding="utf-8"))["data"]["data"]
MNS = pathlib.Path("signer/mns_code.js").read_text(encoding="utf-8")
SIGN = '/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}'

async def main():
    async with AsyncCamoufox(headless=False, os="windows", locale="zh-CN", main_world_eval=True) as b:
        ctx = b.contexts[0] if b.contexts else await b.new_context()
        page = ctx.pages[0] if ctx.pages else await ctx.new_page()
        await page.goto("https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3", wait_until="load", timeout=60000)
        await asyncio.sleep(2)
        for label, code in (("ds", DS), ("mns", MNS)):
            try:
                await page.evaluate("c => { (0, eval)(c); return true; }", code)
                st = await page.evaluate("() => ({m: typeof window.mnsv2, bc: String(window.__bc||'').length, dsf: typeof window._dsf})")
                print(f"{label}: ok ->", json.dumps(st), flush=True)
            except Exception as e:
                print(f"{label}: ERR", str(e).splitlines()[0][:140], flush=True)
        if await page.evaluate("() => typeof window.mnsv2") == "function":
            out = await page.evaluate("([s,x,p]) => window.mnsv2(s,x,p)", [SIGN, "b59db743d13851dd0ee28e72cc8c936f", "6cb167ba87e1a756420d916fc234803c"])
            print("X3:", str(out)[:48], "len", len(str(out)), flush=True)
            pathlib.Path("signer/out_x3_page.txt").write_text(str(out), encoding="utf-8")
asyncio.run(main())
