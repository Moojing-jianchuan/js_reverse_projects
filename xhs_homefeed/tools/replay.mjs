// Replay probe for edith homefeed. Modes: control | fresh-t | x2
// One request per run. Prints status + business code + first 300 chars.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'homefeed_request_248.json'), 'utf8'));
const mode = process.argv[2] || 'control';
const override = process.argv[3] ? JSON.parse(fs.readFileSync(path.resolve(process.argv[3]), 'utf8')) : {};

const DROP = new Set(['host', 'content-length', 'connection', 'accept-encoding', 'sec-fetch-dest', 'sec-fetch-mode', 'sec-fetch-site']);
const headers = {};
for (const [k, v] of Object.entries(sample.headers)) {
  if (!DROP.has(k.toLowerCase())) headers[k] = v;
}
headers['accept-encoding'] = 'gzip, deflate, br';
headers['cookie'] = sample.cookies;

let body = sample.body;
if (mode === 'control') {
  // nothing changes
} else if (mode === 'fresh-t') {
  headers['x-t'] = String(Date.now());
} else if (mode === 'x2') {
  headers['x-t'] = String(override['X-t']);
  headers['x-s'] = override['X-s'];
} else if (mode === 'custom') {
  for (const [k, v] of Object.entries(override.headers || {})) headers[k.toLowerCase()] = v;
  if (override.cookies) headers['cookie'] = override.cookies;
  if (override.body) body = override.body;
}

const t0 = Date.now();
const res = await fetch(sample.url, { method: 'POST', headers, body });
const text = await res.text();
let code = null, msg = null;
try { const j = JSON.parse(text); code = j.code; msg = j.msg + '/' + j.success; } catch {}
const out = {
  mode,
  ms: Date.now() - t0,
  status: res.status,
  code,
  msg,
  bytes: text.length,
  head: text.slice(0, 300),
  xT: headers['x-t'],
  xSpre: String(headers['x-s'] || '').slice(0, 6),
};
console.log(JSON.stringify(out, null, 2));
fs.writeFileSync(path.join(ROOT, 'out', `replay_${mode}_${Date.now()}.json`), JSON.stringify(out, null, 2));
