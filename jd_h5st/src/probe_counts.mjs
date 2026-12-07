// probe_counts.mjs —— 定 wk / bu4 / bu7 / bu8，并验证 head=33 / body=22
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

const W = ['wk', 'bu3', 'bu4', 'bu5', 'bu6', 'bu7', 'bu8', 'bu13'];
const fmt = (p) => W.map((k) => `${k}=${JSON.stringify((p?.extend || {})[k])}`).join(' ');
const base = plain(null);
console.log('基线        :', fmt(base));
console.log('  实测 head.childElementCount =', (() => { const s = createSigner({ sdk: 'v014_inject.js', fingerprint: creds.fp, token: creds.token, appId: creds.appId, ua: creds.ua, cookies: cookie, bundlePath: 'captures/env_bundle.json' }); return s.win.document.head.childElementCount + ' / body=' + s.win.document.body.childElementCount + ' / all=' + s.win.document.getElementsByTagName('*').length + ' / frames=' + s.win.length; })());

const b = base?.extend || {};
const probes = {
  '总元素 +2000': (w) => { const d = w.document.createElement('div'); for (let i = 0; i < 2000; i++) d.appendChild(w.document.createElement('b')); w.document.documentElement.appendChild(d); },
  'frames 5': (w) => { for (let i = 0; i < 5; i++) w.document.body.appendChild(w.document.createElement('iframe')); },
  'forms 7': (w) => { for (let i = 0; i < 7; i++) w.document.body.appendChild(w.document.createElement('form')); },
  'styleSheets 4': (w) => { for (let i = 0; i < 4; i++) { const l = w.document.createElement('link'); l.rel = 'stylesheet'; w.document.head.appendChild(l); } },
  'scripts 12': (w) => { for (let i = 0; i < 12; i++) w.document.head.appendChild(w.document.createElement('script')); },
  'images 9': (w) => { for (let i = 0; i < 9; i++) w.document.body.appendChild(w.document.createElement('img')); },
  'head=33 body=22': (w) => {
    const h = w.document.head;
    while (h.childElementCount < 33) h.appendChild(w.document.createElement('meta'));
    const bd = w.document.body;
    while (bd.childElementCount < 22) bd.appendChild(w.document.createElement('div'));
  },
};

for (const [name, fn] of Object.entries(probes)) {
  const p = plain(fn);
  if (!p) { console.log(name.padEnd(18), 'capture failed'); continue; }
  const e = p.extend || {};
  const d = W.filter((k) => JSON.stringify(b[k]) !== JSON.stringify(e[k])).map((k) => `${k}:${JSON.stringify(b[k])}->${JSON.stringify(e[k])}`);
  console.log(name.padEnd(18), d.length ? d.join(' ; ') : '(no change)');
}
