import sys, time, json
sys.path.insert(0, ".")
from xhs_browser import BrowserSigner
s = BrowserSigner(headless=False, timeout_ms=45000)
t0 = time.time()
try:
    s.start()
    print("started in", round(time.time()-t0,1), "s")
    print("cookie len", len(s.cookie))
    sig = "/api/sns/web/v1/homefeed{}"
    print("x3:", s.x3(sig, "u1", "p1")[:40])
    print("ua:", s.page_meta().get("ua"))
except Exception as e:
    print("ERR", type(e).__name__, str(e)[:400])
finally:
    s.close()
