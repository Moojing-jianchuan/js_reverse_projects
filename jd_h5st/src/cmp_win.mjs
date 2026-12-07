// cmp_win.mjs —— windows 会话：浏览器明文 vs 离线明文，逐字段
import { readFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const browserRaw = JSON.parse(readFileSync('captures/browser_plain_win.json', 'utf8')).plain;
const theirs = JSON.parse(browserRaw);
const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();

const s = createSigner({
  sdk: 'v014_inject.js',
  ua: creds.ua,
  fingerprint: creds.fp,
  token: creds.token,
  appId: 'b5216',
  cookies: cookie,
  profile: { headChild: 32, bodyChild: 22, scrollMaxX: 0, scrollMaxY: 3560, screenX: 0, screenY: 0 },
  racPath: 'artifacts/js-security-v3-rac.js',
});
s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: '{"page":1}', t: Date.now() });
const enc = (s.win.__ENC || []).map(String).filter((x) => x.length > 200).sort((a, b) => b.length - a.length);
const oursRaw = enc[0];
const ours = JSON.parse(oursRaw);

console.log('浏览器明文 len =', browserRaw.length);
console.log('离线明文   len =', oursRaw.length);
console.log('浏览器是缩进 JSON:', browserRaw.includes('\n  '), ' 离线:', oursRaw.includes('\n  '));

const flat = (o, p = '') => {
  const r = {};
  for (const [k, v] of Object.entries(o || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(r, flat(v, p + k + '.'));
    else r[p + k] = v;
  }
  return r;
};
const A = flat(theirs);
const B = flat(ours);
const keys = [...new Set([...Object.keys(A), ...Object.keys(B)])];
console.log('\n字段'.padEnd(20), '浏览器'.padEnd(28), '离线');
console.log('-'.repeat(84));
let same = 0;
const RANDOM = new Set(['random', 'extend.random', 'bu14', 't']);
for (const k of keys) {
  const a = JSON.stringify(A[k]);
  const b = JSON.stringify(B[k]);
  const ok = a === b;
  if (ok) same++;
  const tag = RANDOM.has(k) ? ' (随机)' : '';
  if (!ok) console.log(k.padEnd(20), String(a).slice(0, 26).padEnd(28), String(b).slice(0, 26), tag);
}
console.log(`\n一致 ${same}/${keys.length}`);
try { s.win.close(); } catch { /* ignore */ }
process.exit(0);
