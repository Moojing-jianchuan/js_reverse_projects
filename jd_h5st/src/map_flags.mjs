// map_flags.mjs —— 定位 extend.bu3/bu4/bu6/bu7/bu8/bu13/wk/l 的来源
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
  try {
    s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: '{"page":1}', t: 1796406259819 });
  } catch { return null; }
  const enc = (s.win.__ENC || []).map(String).filter((x) => x.length > 200);
  if (!enc.length) return null;
  try { return JSON.parse(enc[0]); } catch { return null; }
}

const WATCH = ['wd', 'l', 'ls', 'wk', 'bu3', 'bu4', 'bu5', 'bu6', 'bu7', 'bu8', 'bu13', 'bu15', 'bu10', 'bu11', 'bu12'];
const ext = (p) => (p && p.extend) || {};
const fmt = (e) => WATCH.map((k) => `${k}=${JSON.stringify(e[k])}`).join(' ');

const base = plain(null);
console.log('基线:', fmt(ext(base)), '\n');

const del = (name) => (w) => { try { delete w[name]; w[name] = undefined; } catch { /* ignore */ } };
const probes = {
  'del Worker': del('Worker'),
  'del RTCPeerConnection': del('RTCPeerConnection'),
  'del AudioContext': del('AudioContext'),
  'del OfflineAudioContext': del('OfflineAudioContext'),
  'del Notification': del('Notification'),
  'del caches': del('caches'),
  'del indexedDB': del('indexedDB'),
  'del speechSynthesis': del('speechSynthesis'),
  'del customElements': del('customElements'),
  'del visualViewport': del('visualViewport'),
  'del matchMedia': del('matchMedia'),
  'del requestIdleCallback': del('requestIdleCallback'),
  'del WebGL(全禁)': (w) => { w.HTMLCanvasElement.prototype.getContext = () => null; },
  'canvas 2d 禁': (w) => { const o = w.HTMLCanvasElement.prototype.getContext; w.HTMLCanvasElement.prototype.getContext = function (t) { return String(t) === '2d' ? null : o.call(this, t); }; },
  'perf.memory 加': (w) => Object.defineProperty(w.performance, 'memory', { get: () => ({ jsHeapSizeLimit: 1, totalJSHeapSize: 2, usedJSHeapSize: 3 }), configurable: true }),
  'doc.fonts 删': (w) => { try { delete w.document.fonts; } catch { /* ignore */ } },
  'screen.orientation 加': (w) => Object.defineProperty(w.screen, 'orientation', { get: () => ({ type: 'landscape-primary', angle: 0 }), configurable: true }),
  'nav.mimeTypes=0': (w) => Object.defineProperty(w.navigator, 'mimeTypes', { get: () => ({ length: 0 }), configurable: true }),
  'nav.maxTouchPoints=5': (w) => Object.defineProperty(w.navigator, 'maxTouchPoints', { get: () => 5, configurable: true }),
  'nav.doNotTrack=1': (w) => Object.defineProperty(w.navigator, 'doNotTrack', { get: () => '1', configurable: true }),
  'nav.pdfViewer=false': (w) => Object.defineProperty(w.navigator, 'pdfViewerEnabled', { get: () => false, configurable: true }),
  'nav.cookieEnabled=false': (w) => Object.defineProperty(w.navigator, 'cookieEnabled', { get: () => false, configurable: true }),
  'nav.onLine=false': (w) => Object.defineProperty(w.navigator, 'onLine', { get: () => false, configurable: true }),
  'doc.hasFocus=false': (w) => { w.document.hasFocus = () => false; },
  'isSecureContext=false': (w) => Object.defineProperty(w, 'isSecureContext', { get: () => false, configurable: true }),
  'doc.visibility=hidden': (w) => Object.defineProperty(w.document, 'visibilityState', { get: () => 'hidden', configurable: true }),
  'localStorage 清空': (w) => { try { w.localStorage.clear(); } catch { /* ignore */ } },
  'sessionStorage 清空': (w) => { try { w.sessionStorage.clear(); } catch { /* ignore */ } },
  'cookie 清空': (w) => { try { for (const c of w.document.cookie.split(';')) { const k = c.split('=')[0].trim(); if (k) w.document.cookie = k + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT'; } } catch { /* ignore */ } },
};

const baseExt = ext(base);
const hits = [];
for (const [name, fn] of Object.entries(probes)) {
  const p = plain(fn);
  if (!p) { console.log(name.padEnd(24), '捕获失败'); continue; }
  const e = ext(p);
  const diffs = WATCH.filter((k) => JSON.stringify(baseExt[k]) !== JSON.stringify(e[k]))
    .map((k) => `${k}:${JSON.stringify(baseExt[k])}->${JSON.stringify(e[k])}`);
  if (diffs.length) { console.log(name.padEnd(24), diffs.join(' ; ')); hits.push(name); }
}
console.log('\n有响应的探针数 =', hits.length);
