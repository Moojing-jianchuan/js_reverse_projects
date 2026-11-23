// Log every global assignment made by the extracted bundle to find where mnsv2 would come from.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sign = '/api/sns/web/v1/homefeed{}';
const base = {
  console, Date, Math, JSON, Object, Array, String, Number, Boolean, Error, TypeError, RegExp, Symbol,
  Map, Set, WeakMap, Promise, parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent,
  unescape, escape, TextEncoder, TextDecoder, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int32Array,
  Float64Array, ArrayBuffer, DataView, Reflect, Function, Infinity, NaN, undefined: undefined,
  setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask,
  atob: (s) => Buffer.from(s, 'base64').toString('binary'),
  btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
  crypto: globalThis.crypto,
  performance: { now: () => Date.now() },
  navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0', platform: 'Win32', language: 'zh-CN', languages: ['zh-CN'], webdriver: false, hardwareConcurrency: 8, maxTouchPoints: 0, vendor: '' },
  location: { href: 'https://www.xiaohongshu.com/explore', protocol: 'https:', host: 'www.xiaohongshu.com', hostname: 'www.xiaohongshu.com', pathname: '/explore', search: '', origin: 'https://www.xiaohongshu.com' },
  document: { cookie: '', referrer: 'https://www.xiaohongshu.com/', createElement: () => ({}), addEventListener() {}, documentElement: {}, head: { appendChild() {} }, body: {}, currentScript: {}, scripts: [] },
  screen: { width: 1920, height: 1080, colorDepth: 24, pixelDepth: 24 },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  sessionStorage: { getItem: () => null, setItem() {} },
  addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true,
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
};
base.window = base; base.self = base; base.global = base; base.globalThis = base; base.top = base; base.parent = base;

const sets = [];
const gets = new Set();
const ctxObj = new Proxy(base, {
  has: (t, k) => (k in t) || true,
  get(t, k) {
    if (!(k in t) && typeof k === 'string') gets.add(k);
    return t[k];
  },
  set(t, k, v) {
    if (typeof k === 'string') sets.push({ key: k, type: typeof v, preview: typeof v === 'function' ? 'fn' : String(v).slice(0, 30) });
    t[k] = v;
    return true;
  },
  getOwnPropertyDescriptor(t, k) { return { value: t[k], writable: true, enumerable: true, configurable: true }; },
  ownKeys(t) { return Reflect.ownKeys(t); },
});
const ctx = vm.createContext(ctxObj);
const code = fs.readFileSync(path.join(__dirname, 'mns_code.js'), 'utf8');
try { vm.runInContext(code, ctx, { filename: 'mns_code.js', timeout: 20000 }); console.log('eval ok'); }
catch (e) { console.log('eval ERR', String(e && e.message || e).slice(0, 200)); }
console.log('assignments:', sets.filter((s) => !/^_[0-9a-f]{32}$/.test(s.key)).map((s) => `${s.key}(${s.type})`).join(', '));
console.log('guid assignments:', sets.filter((s) => /^_[0-9a-f]{32}$/.test(s.key)).length);
console.log('missing gets:', [...gets].filter((k) => !(k in base)).slice(0, 40).join(', '));
const out = ctxObj.mnsv2;
console.log('mnsv2 on ctx:', typeof out);
