"""Collect xiaohongshu homefeed pages through a locally signed request.

Usage:
    python collect.py                 # uses config.json (2 pages)
    python collect.py --pages 3 --channel homefeed.fashion_v3 --out out/feed.jsonl
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from xhs_client import HomefeedClient  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pages", type=int, default=None)
    ap.add_argument("--channel", default=None)
    ap.add_argument("--out", default=None)
    ap.add_argument("--headless", default=None, choices=["1", "0"])
    ap.add_argument("--config", default=str(ROOT / "config.json"))
    ap.add_argument("--x3", default=None, help="use this pre-computed mns token instead of launching a browser")
    args = ap.parse_args()

    cfg = json.loads(pathlib.Path(args.config).read_text(encoding="utf-8"))
    if args.pages is not None:
        cfg["pages"] = args.pages
    if args.channel:
        cfg["channel_id"] = args.channel
        cfg["page_url"] = f"https://www.xiaohongshu.com/explore?channel_id={args.channel}"
    if args.headless is not None:
        cfg["headless"] = args.headless == "1"
    out_path = pathlib.Path(args.out) if args.out else ROOT / "out" / "homefeed.jsonl"
    out_path.parent.mkdir(parents=True, exist_ok=True)

    t0 = time.time()
    if args.x3:
        from xhs_client import StaticSigner
        client = HomefeedClient(cfg, signer=StaticSigner(args.x3, cfg["cookie"]))
        signer_kind = "static-x3"
    else:
        client = HomefeedClient(cfg)
        signer_kind = "offline(jsdom+mns_code)" if cfg.get("signer", "offline") != "browser" else "camoufox+mnsv2"
    print(json.dumps({"signer": signer_kind, "page": cfg.get("page_url"), "channel": cfg["channel_id"]},
                     ensure_ascii=False))
    total = 0
    try:
        with out_path.open("w", encoding="utf-8") as fh:
            for res in client.pages(cfg.get("pages", 2), cfg.get("delay_ms", 6000)):
                data = res["data"] or {}
                body = data.get("data") or {}
                items = body.get("items") or []
                rec = {
                    "page": res["page"],
                    "http_status": res["status"],
                    "code": data.get("code"),
                    "msg": data.get("msg"),
                    "cursor_score": body.get("cursor_score"),
                    "notes": [
                        {
                            "id": it.get("id"),
                            "xsec_token": it.get("xsec_token"),
                            "type": (it.get("note_card") or {}).get("type"),
                            "title": (it.get("note_card") or {}).get("display_title"),
                            "liked_count": ((it.get("note_card") or {}).get("interact_info") or {}).get("liked_count"),
                            "user": ((it.get("note_card") or {}).get("user") or {}).get("nickname"),
                            "cover": ((it.get("note_card") or {}).get("cover") or {}).get("url_default"),
                        }
                        for it in items
                    ],
                }
                fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
                total += len(items)
                print(json.dumps({"page": rec["page"], "http": rec["http_status"], "code": rec["code"],
                                  "notes": len(items), "cursor": rec["cursor_score"]}, ensure_ascii=False),
                      flush=True)
                if rec["http_status"] != 200 or rec["code"] != 0:
                    print("stop: request rejected ->", json.dumps(data, ensure_ascii=False)[:300], flush=True)
                    break
    finally:
        client.close()

    print(json.dumps({"saved": str(out_path), "notes": total, "seconds": round(time.time() - t0, 1)},
                     ensure_ascii=False))
    return 0 if total else 1


if __name__ == "__main__":
    raise SystemExit(main())
