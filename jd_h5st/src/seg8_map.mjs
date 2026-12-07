// seg8_map.mjs —— 逐个扰动环境字段，定位它对应 seg8 的哪一位
// 原理：seg8 是环境的确定性函数；改一个字段 → 只有它编码后的那段会变
import { readFileSync } from 'node:fs';
import { createSigner, feedParams } from './signer.mjs';

const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();
const braw = readFileSync('captures/browser_linux.txt', 'utf8').trim().split('|');
const bEnv = (() => { try { return JSON.parse(braw[3] || '{}'); } catch { return {}; } })();

const BASE_PROFILE = { scrollMaxX: 0, scrollMaxY: 3560, screenX: 0, screenY: 0, audioSampleRate: 44100 };
const BT = Number(braw[0]);
const BODY = braw[1];

function signWith(mutate) {
  const s = createSigner({
    fingerprint: creds.fp,
    token: creds.token,
    appId: creds.appId,
    bundlePath: 'captures/env_bundle.json',
    cookies: cookie,
    profile: BASE_PROFILE,
    ua: bEnv.ua,
  });
  mutate?.(s.win, s);
  return String(s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: BODY, t: BT }).h5st).split(';')[7];
}

const base = signWith(null);
console.log('基线 seg8 len =', base.length);
console.log('基线 head =', base.slice(0, 70), '\n');

// 每个探针：名称 -> 施加扰动
const probes = {
  'ua(尾加)': (w) => Object.defineProperty(w.navigator, 'userAgent', { get: () => bEnv.ua + 'X', configurable: true }),
  'platform': (w) => Object.defineProperty(w.navigator, 'platform', { get: () => 'XPLAT', configurable: true }),
  'oscpu': (w) => Object.defineProperty(w.navigator, 'oscpu', { get: () => 'XOSCPU', configurable: true }),
  'hardwareConcurrency': (w) => Object.defineProperty(w.navigator, 'hardwareConcurrency', { get: () => 3, configurable: true }),
  'deviceMemory': (w) => Object.defineProperty(w.navigator, 'deviceMemory', { get: () => 3, configurable: true }),
  'width': (w) => Object.defineProperty(w.screen, 'width', { get: () => 1234, configurable: true }),
  'height': (w) => Object.defineProperty(w.screen, 'height', { get: () => 1234, configurable: true }),
  'innerWidth': (w) => Object.defineProperty(w, 'innerWidth', { get: () => 1234, configurable: true }),
  'innerHeight': (w) => Object.defineProperty(w, 'innerHeight', { get: () => 1234, configurable: true }),
  'dpr': (w) => Object.defineProperty(w, 'devicePixelRatio', { get: () => 2.75, configurable: true }),
  'colorDepth': (w) => Object.defineProperty(w.screen, 'colorDepth', { get: () => 30, configurable: true }),
  'languages': (w) => Object.defineProperty(w.navigator, 'languages', { get: () => ['xx-XX'], configurable: true }),
  'plugins.length': (w) => Object.defineProperty(w.navigator, 'plugins', { get: () => ({ length: 9 }), configurable: true }),
  'timezone': (w) => { w.Date.prototype.getTimezoneOffset = () => -300; },
  'scrollMaxY': (w) => Object.defineProperty(w, 'scrollMaxY', { get: () => 12345, configurable: true }),
  'gpc': (w) => Object.defineProperty(w.navigator, 'globalPrivacyControl', { get: () => true, configurable: true }),
  'cookie': (w) => { w.document.cookie = 'zz=' + 'Q'.repeat(40); },
  'canvas': (w) => { w.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,' + 'Z'.repeat(600); },
  'webgl.renderer': (w) => {
    const orig = w.HTMLCanvasElement.prototype.getContext;
    w.HTMLCanvasElement.prototype.getContext = function (t) {
      const c = orig.call(this, t);
      if (String(t).includes('webgl')) {
        const op = c.getParameter;
        c.getParameter = (p) => (p === 37446 ? 'XXXRENDERER' : op(p));
      }
      return c;
    };
  },
};

const rows = [];
for (const [name, mutate] of Object.entries(probes)) {
  let seg;
  try { seg = signWith(mutate); } catch (e) { rows.push([name, 'ERR ' + e.message, -1]); continue; }
  let k = 0;
  const n = Math.min(base.length, seg.length);
  while (k < n && base[k] === seg[k]) k++;
  rows.push([name, seg.length, k]);
}

rows.sort((a, b) => a[2] - b[2]);
console.log('字段                扰动后len   首次差异位置');
console.log('-'.repeat(56));
for (const [name, len, pos] of rows) {
  console.log(`${String(name).padEnd(18)} ${String(len).padStart(9)}   ${pos < 0 ? 'ERR' : pos}`);
}
