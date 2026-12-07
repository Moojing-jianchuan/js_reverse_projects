// probe_quant.mjs —— 用"数量"维度扫 extend 位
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

const W = ['wk', 'bu3', 'bu4', 'bu5', 'bu6', 'bu7', 'bu8', 'bu13', 'l'];
const fmt = (p) => W.map((k) => `${k}=${JSON.stringify((p?.extend || {})[k])}`).join(' ');
const base = plain(null);
console.log('基线              :', fmt(base), '\n');

const addEls = (n) => (w) => {
  const c = w.document.createElement('div');
  for (let i = 0; i < n; i++) { const d = w.document.createElement('span'); c.appendChild(d); }
  w.document.body.appendChild(c);
};

const probes = {
  'DOM +100': addEls(100),
  'DOM +1000': addEls(1000),
  'DOM +5000': addEls(5000),
  'DOM +20000': addEls(20000),
  'cookie 20 条': (w) => { for (let i = 0; i < 20; i++) w.document.cookie = 'k' + i + '=' + 'v'.repeat(70); },
  'localStorage 20 项': (w) => { for (let i = 0; i < 20; i++) w.localStorage.setItem('k' + i, 'v'.repeat(200)); },
  'sessionStorage 20 项': (w) => { for (let i = 0; i < 20; i++) w.sessionStorage.setItem('k' + i, 'v'.repeat(200)); },
  'script 标签 30 个': (w) => { for (let i = 0; i < 30; i++) { const s = w.document.createElement('script'); w.document.head.appendChild(s); } },
  'link 标签 20 个': (w) => { for (let i = 0; i < 20; i++) { const l = w.document.createElement('link'); w.document.head.appendChild(l); } },
  'style 10 个': (w) => { for (let i = 0; i < 10; i++) { const s = w.document.createElement('style'); w.document.head.appendChild(s); } },
  'iframe 3 个': (w) => { for (let i = 0; i < 3; i++) { const f = w.document.createElement('iframe'); w.document.body.appendChild(f); } },
  'img 40 个': (w) => { for (let i = 0; i < 40; i++) { const m = w.document.createElement('img'); w.document.body.appendChild(m); } },
};

const b = base?.extend || {};
for (const [name, fn] of Object.entries(probes)) {
  const p = plain(fn);
  if (!p) { console.log(name.padEnd(20), 'capture failed'); continue; }
  const e = p.extend || {};
  const d = W.filter((k) => JSON.stringify(b[k]) !== JSON.stringify(e[k])).map((k) => `${k}:${JSON.stringify(b[k])}->${JSON.stringify(e[k])}`);
  console.log(name.padEnd(20), d.length ? d.join(' ; ') : '(no change)');
}
