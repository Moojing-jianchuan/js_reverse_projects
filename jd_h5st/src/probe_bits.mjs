// probe_bits.mjs —— 定向探测 extend 位标记的来源
import { readFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();

function plain(mutate) {
  const s = createSigner({
    sdk: 'v014_inject.js',
    fingerprint: creds.fp, token: creds.token, appId: creds.appId,
    ua: creds.ua, cookies: cookie, bundlePath: 'captures/env_bundle.json',
  });
  try { mutate?.(s.win); } catch { /* ignore */ }
  try { s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: '{"page":1}', t: 1796406259819 }); } catch { return null; }
  const enc = (s.win.__ENC || []).map(String).filter((x) => x.length > 200);
  if (!enc.length) return null;
  try { return JSON.parse(enc[0]); } catch { return null; }
}

const W = ['wd', 'l', 'ls', 'wk', 'bu3', 'bu4', 'bu5', 'bu6', 'bu7', 'bu8', 'bu13', 'bu15', 'bu10', 'bu11'];
const fmt = (p) => W.map((k) => `${k}=${JSON.stringify((p?.extend || {})[k])}`).join(' ');

const base = plain(null);
console.log('基线        :', fmt(base));

const probes = {
  'Error.stack 伪装 FF': (w) => {
    const E = w.Error;
    Object.defineProperty(E, 'prepareStackTrace', {
      value: () => 'x@https://www.jd.com/:1:1\n', writable: true, configurable: true,
    });
    Object.defineProperty(E, 'stackTraceLimit', { value: 10, writable: true, configurable: true, enumerable: false });
  },
  'window 属性数对齐': (w) => {
    // 浏览器侧 window 自有属性 1186；jsdom 约 1200 → 补齐/裁剪意义不大，改为探测其影响
    try { w.__pad = new Array(200).fill(0).reduce((a, _, i) => { try { w['__p' + i] = i; } catch {} return a; }, 0); } catch {}
  },
  'document.all 伪装': (w) => {
    try { Object.defineProperty(w.document, 'all', { get: () => undefined, configurable: true }); } catch {}
  },
  'innerHTML 很长': (w) => {
    try {
      const d = w.document.createElement('div');
      d.innerHTML = '<i></i>'.repeat(400);
      w.document.body.appendChild(d);
    } catch {}
  },
  'performance.now 粗化': (w) => {
    try {
      const t0 = Date.now();
      Object.defineProperty(w.performance, 'now', { value: () => Math.round(Date.now() - t0), writable: true, configurable: true });
    } catch {}
  },
  'navigator.appVersion': (w) => Object.defineProperty(w.navigator, 'appVersion', { get: () => '5.0 (X11)', configurable: true }),
  'window.external 加': (w) => { try { w.external = { AddSearchProvider: () => {} }; } catch {} },
  'chrome 加对象': (w) => { try { w.chrome = { runtime: {} }; } catch {} },
  'document.documentElement.lang': (w) => { try { w.document.documentElement.setAttribute('lang', 'zh-CN'); } catch {} },
  '插件对象带 item/namedItem': (w) => {
    try {
      const pl = w.navigator.plugins;
      for (const p of pl) { p.item = () => null; p.namedItem = () => null; }
      pl.item = (i) => pl[i] || null; pl.namedItem = () => null; pl.refresh = () => {};
    } catch {}
  },
  'mimeTypes 真实两条': (w) => {
    try {
      const arr = [{ type: 'application/pdf' }, { type: 'text/pdf' }];
      arr.item = (i) => arr[i] || null; arr.namedItem = () => null;
      Object.defineProperty(w.navigator, 'mimeTypes', { get: () => arr, configurable: true });
    } catch {}
  },
};

for (const [name, fn] of Object.entries(probes)) {
  const p = plain(fn);
  if (!p) { console.log(name.padEnd(26), 'capture failed'); continue; }
  const e = (p.extend) || {};
  const b = (base.extend) || {};
  const d = W.filter((k) => JSON.stringify(b[k]) !== JSON.stringify(e[k])).map((k) => `${k}:${JSON.stringify(b[k])}->${JSON.stringify(e[k])}`);
  console.log(name.padEnd(26), d.length ? d.join(' ; ') : '(no change)');
}
