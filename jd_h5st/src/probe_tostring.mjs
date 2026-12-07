// probe_tostring.mjs —— 验证 extend 的 bu*/wk 是否为 toString 泄漏量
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

const WATCH = ['wd', 'l', 'ls', 'wk', 'bu3', 'bu4', 'bu5', 'bu6', 'bu7', 'bu8', 'bu13', 'bu15'];
const fmt = (p) => WATCH.map((k) => `${k}=${JSON.stringify((p?.extend || {})[k])}`).join(' ');

// 把 toString 全部伪装成原生
function makeAllNative(w) {
  const FN = w.Function;
  const orig = FN.prototype.toString;
  const FAKE = 'function () {\n    [native code]\n}';
  const patched = new Map();
  // 直接替换原型上的 toString
  Object.defineProperty(FN.prototype, 'toString', {
    value: function toString() {
      const src = (() => { try { return orig.call(this); } catch { return ''; } })();
      if (/\[native code\]/.test(src)) return src;
      return FAKE;
    },
    writable: true, configurable: true,
  });
  // 顺便把常用对象的构造器名对齐
  const mark = (o) => {
    if (!o) return;
    try {
      for (const k of Object.getOwnPropertyNames(o)) {
        const d = Object.getOwnPropertyDescriptor(o, k);
        if (d && typeof d.value === 'function') patched.set(k, 1);
      }
    } catch { /* ignore */ }
  };
  [w.Document, w.Element, w.HTMLElement, w.Node, w.XMLHttpRequest, w.HTMLCanvasElement, w.Navigator, w.Screen, w.Location].forEach((C) => mark(C && C.prototype));
  return patched.size;
}

const base = plain(null);
console.log('基线      :', fmt(base));

const a = plain(makeAllNative);
console.log('toString伪装:', fmt(a));

// 也试 order：先伪装再让 SDK 读
if (base && a) {
  const diffs = WATCH.filter((k) => JSON.stringify(base.extend?.[k]) !== JSON.stringify(a.extend?.[k]));
  console.log('\n变化的字段:', diffs.length ? diffs.join(', ') : '(无变化 → 不是 toString 泄漏)');
}

// 额外：把整份 window 的全局属性名数量对齐（部分指纹用 getOwnPropertyNames(window).length）
const b = plain((w) => {
  try { Object.defineProperty(w, 'name', { get: () => 'a'.repeat(4096), configurable: true }); } catch {}
});
console.log('window.name 大:', fmt(b));
