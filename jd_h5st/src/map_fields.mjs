// map_fields.mjs —— 逐字段扰动，定位 bu* 的来源
import { readFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();

function plain(mutate) {
  const s = createSigner({
    sdk: 'v014_inject.js',
    fingerprint: creds.fp,
    token: creds.token,
    appId: creds.appId,
    ua: creds.ua,
    cookies: cookie,
    bundlePath: 'captures/env_bundle.json',
  });
  try { mutate?.(s.win); } catch { /* ignore */ }
  s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: '{"page":1}', t: 1796406259819 });
  const enc = (s.win.__ENC || []).map(String).filter((x) => x.length > 200).sort((a, b) => b.length - a.length);
  if (!enc.length) return null;
  try { return JSON.parse(enc[0]); } catch { return null; }
}

const base = plain(null);
if (!base) { console.log('基线捕获失败'); process.exit(1); }
const flat = (o, p = '') => {
  const out = {};
  for (const [k, v] of Object.entries(o || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(out, flat(v, p + k + '.'));
    else out[p + k] = v;
  }
  return out;
};
const baseF = flat(base);
console.log('基线字段数 =', Object.keys(baseF).length, '\n');

const probes = {
  'plugins.length=0': (w) => Object.defineProperty(w.navigator, 'plugins', { get: () => [], configurable: true }),
  'webgl 关闭': (w) => { w.HTMLCanvasElement.prototype.getContext = () => null; },
  'canvas.toDataURL 改': (w) => { w.HTMLCanvasElement.prototype.toDataURL = () => 'data:x'; },
  'UA 改': (w) => Object.defineProperty(w.navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Windows NT 10.0; rv:1.0) Gecko/20100101 Firefox/1.0', configurable: true }),
  'hardwareConcurrency=99': (w) => Object.defineProperty(w.navigator, 'hardwareConcurrency', { get: () => 99, configurable: true }),
  'deviceMemory=99': (w) => Object.defineProperty(w.navigator, 'deviceMemory', { get: () => 99, configurable: true }),
  'platform 改': (w) => Object.defineProperty(w.navigator, 'platform', { get: () => 'XPLAT', configurable: true }),
  'webdriver=true': (w) => Object.defineProperty(w.navigator, 'webdriver', { get: () => true, configurable: true }),
  'languages=5': (w) => Object.defineProperty(w.navigator, 'languages', { get: () => ['a', 'b', 'c', 'd', 'e'], configurable: true }),
  'width=1111': (w) => Object.defineProperty(w.screen, 'width', { get: () => 1111, configurable: true }),
};

for (const [name, fn] of Object.entries(probes)) {
  const p = plain(fn);
  if (!p) { console.log(name.padEnd(24), '捕获失败'); continue; }
  const f = flat(p);
  const changed = [];
  for (const k of new Set([...Object.keys(baseF), ...Object.keys(f)])) {
    const a = JSON.stringify(baseF[k]);
    const b = JSON.stringify(f[k]);
    if (a !== b) changed.push(`${k}: ${a} -> ${b}`);
  }
  console.log(name.padEnd(24), changed.length ? changed.join(' ; ') : '(无变化)');
}
