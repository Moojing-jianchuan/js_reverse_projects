// status_final.mjs —— 当前离线的 seg8 明文 vs 浏览器，看还差什么
import { readFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const theirUrl = 'captures/browser_plain.json';
const theirs = JSON.parse(readFileSync(theirUrl, 'utf8'));

// 用「浏览器当前会话」的 UA / fp（来自 seg8 明文）
const browserUA = 'Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0';
const browserFp = theirs.fp;
const browserToken = readFileSync('captures/creds.json', 'utf8');
const creds = JSON.parse(browserToken);
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();

const s = createSigner({
  sdk: 'v014_inject.js',
  ua: browserUA,
  fingerprint: browserFp,
  token: creds.token,
  appId: creds.appId,
  cookies: cookie,
  bundlePath: 'captures/env_bundle.json',
  profile: { headChild: 32, bodyChild: 22, scrollMaxX: 0, scrollMaxY: 3560, screenX: 0, screenY: 0 }, racPath: "artifacts/js-security-v3-rac.js",
});

const out = s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: '{"page":1}', t: theirs.t });
const seg8 = String(out.h5st).split(';')[7];
const enc = (s.win.__ENC || []).map(String).filter((x) => x.length > 200).sort((a, b) => b.length - a.length);
const ours = JSON.parse(enc[0]);

console.log('浏览器明文 len =', JSON.stringify(theirs).length, ' 离线明文 len =', JSON.stringify(ours).length);
console.log('浏览器 seg8 len = 615(stable)  离线 seg8 len =', seg8.length, '\n');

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
console.log('字段'.padEnd(18), '浏览器'.padEnd(26), '离线');
console.log('-'.repeat(78));
let same = 0;
for (const k of keys) {
  const a = JSON.stringify(A[k]);
  const b = JSON.stringify(B[k]);
  const ok = a === b;
  if (ok) same++;
  if (!ok) console.log(k.padEnd(18), String(a).slice(0, 24).padEnd(26), String(b).slice(0, 24));
}
console.log(`\n一致字段 ${same}/${keys.length}`);



try { s.win.close(); } catch {}
process.exit(0);
