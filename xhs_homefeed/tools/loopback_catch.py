"""Tiny loopback collector: the page navigates here with ?bc=...&b1=..., we persist them.

Usage: python tools/loopback_catch.py [port]
Writes tools/../signer/page_state.json and exits after the first request with a bc param.
"""
import json
import pathlib
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "signer" / "page_state.json"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8899


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        payload = {k: v[0] for k, v in qs.items()}
        body = b"ok"
        if "bc" in payload:
            OUT.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
            print(f"[catch] bc len={len(payload['bc'])} b1 len={len(payload.get('b1',''))} -> {OUT}", flush=True)
            body = b"caught"
        self.send_response(200)
        self.send_header("content-type", "text/plain")
        self.send_header("access-control-allow-origin", "*")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    print(f"[catch] listening on http://127.0.0.1:{PORT}/", flush=True)
    HTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
