// Send a page-generated x-s token from Node to check whether transport is acceptable.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const t = readJson(path.join(ROOT, 'out', 'page_token.json'));
const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'homefeed_request_248.json'), 'utf8'));

const headers = {
  'accept': 'application/json, text/plain, */*',
  'accept-language': 'zh-CN,zh;q=0.9',
  'content-type': 'application/json;charset=utf-8',
  'x-s': t.xs,
  'x-t': String(t.xt),
  'x-s-common': sample.headers['x-s-common'],
  'xy-direction': '83',
  'origin': 'https://www.xiaohongshu.com',
  'referer': 'https://www.xiaohongshu.com/',
  'cookie': t.cookie,
  'accept-encoding': 'gzip, deflate, br',
};

const res = await fetch('https://edith.xiaohongshu.com/api/sns/web/v1/homefeed', {
  method: 'POST', headers, body: t.body,
});
const text = await res.text();
let code = null, n = null;
try { const j = JSON.parse(text); code = j.code; n = j.data && j.data.items ? j.data.items.length : null; } catch {}
console.log(JSON.stringify({ status: res.status, code, items: n, head: text.slice(0, 200) }, null, 2));
