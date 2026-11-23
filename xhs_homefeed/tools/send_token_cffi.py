import json, sys, pathlib
from curl_cffi import requests

root = pathlib.Path(__file__).resolve().parent.parent
tok = json.loads((root / 'out' / 'page_token.json').read_text(encoding='utf-8-sig'))
sample = json.loads((root / 'samples' / 'homefeed_request_248.json').read_text(encoding='utf-8'))

headers = {
    'accept': 'application/json, text/plain, */*',
    'accept-language': 'zh-CN,zh;q=0.9',
    'content-type': 'application/json;charset=utf-8',
    'x-s': tok['xs'],
    'x-t': str(tok['xt']),
    'x-s-common': sample['headers']['x-s-common'],
    'xy-direction': '83',
    'origin': 'https://www.xiaohongshu.com',
    'referer': 'https://www.xiaohongshu.com/',
    'cookie': tok['cookie'],
}
impersonate = sys.argv[1] if len(sys.argv) > 1 else 'chrome'
r = requests.post('https://edith.xiaohongshu.com/api/sns/web/v1/homefeed',
                  headers=headers, data=tok['body'].encode('utf-8'),
                  impersonate=impersonate, timeout=20)
text = r.text
try:
    j = r.json()
    code = j.get('code'); items = (j.get('data') or {}).get('items')
    n = len(items) if items else None
except Exception:
    code = None; n = None
print(json.dumps({'impersonate': impersonate, 'status': r.status_code, 'code': code,
                  'items': n, 'http_version': r.http_version, 'head': text[:160]}, ensure_ascii=False, indent=2))
