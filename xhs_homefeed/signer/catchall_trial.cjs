// Give the mnsv2 VM a catch-all callable global for every unresolvable name, then see what it produces.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const SRC = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'sdk', 'scripting_mnsv2.json'), 'utf8')).data.data;
const DS = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'sdk', 'sec_scripting_live.json'), 'utf8')).data.data;
const B1 = JSON.parse(fs.readFileSync(path.join(__dirname, 'page_state.json'), 'utf8')).b1;

const SIGN = '/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';

function stubFn(name) {
  const f = function () { return undefined; };
  f.apply = Function.prototype.apply.bind(f);
  f.call = Function.prototype.call.bind(f);
  f.toString = () => 'function ' + name + '() { [stub] }';
  return f;
}

const store = new Map(Object.entries({
  webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}',
  b1b1: '1', b1: B1, p1: '6', dsllt: String(Date.now()),
}));
const el = () => ({
  style: {}, getContext: () => ({ getImageData: () => ({ data: new Uint8ClampedArray(4) }), measureText: () => ({ width: 10 }), fillText() {}, fillRect() {} }),
  appendChild() {}, setAttribute() {}, getAttribute: () => null, addEventListener() {}, removeEventListener() {},
  toDataURL: () => 'data:image/png;base64,', getBoundingClientRect: () => ({ width: 100, height: 20, x: 0, y: 0 }),
});
const base = {
  console, Date, Math, JSON, Object, Array, String, Number, Boolean, Error, TypeError, RangeError, Promise,
  Symbol, Map, Set, WeakMap, WeakSet, Proxy, Reflect, RegExp, Function, BigInt, ArrayBuffer, DataView,
  Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array, Float32Array, Float64Array,
  TextEncoder, TextDecoder, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
  encodeURI, decodeURI, escape, unescape, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask,
  atob: (s) => Buffer.from(s, 'base64').toString('binary'),
  btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
  crypto: globalThis.crypto,
  performance: { now: () => Date.now(), timeOrigin: Date.now() - 1000, getEntriesByType: () => [], mark() {}, measure() {} },
  localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
  sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  navigator: {
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0',
    platform: 'Win32', language: 'zh-CN', languages: ['zh-CN', 'zh'], webdriver: false,
    hardwareConcurrency: 32, maxTouchPoints: 0, vendor: '', plugins: [], mimeTypes: [],
  },
  location: { href: 'https://www.xiaohongshu.com/explore', host: 'www.xiaohongshu.com', pathname: '/explore', protocol: 'https:', origin: 'https://www.xiaohongshu.com', search: '' },
  document: {
    cookie: 'a1=<A1>', referrer: 'https://www.xiaohongshu.com/',
    readyState: 'complete', visibilityState: 'visible', hidden: false, characterSet: 'UTF-8',
    documentElement: { style: {}, clientWidth: 1920, clientHeight: 1005 },
    body: { style: {}, appendChild() {} }, head: { appendChild() {}, removeChild() {} },
    createElement: () => el(), createElementNS: () => el(),
    querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true, hasFocus: () => true,
    currentScript: {},
  },
  screen: { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040, colorDepth: 24, pixelDepth: 24 },
  addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true,
  getComputedStyle: () => ({ getPropertyValue: () => '', length: 0, item: () => '' }),
  matchMedia: () => ({ matches: false, addListener() {}, removeListener() {} }),
  requestAnimationFrame: (cb) => setTimeout(() => cb(Date.now()), 16),
  cancelAnimationFrame: (id) => clearTimeout(id),
  innerWidth: 1920, innerHeight: 1005, outerWidth: 1920, outerHeight: 1040, devicePixelRatio: 1.25,
  isSecureContext: true, origin: 'https://www.xiaohongshu.com', name: '',
};
base.window = base; base.self = base; base.global = base; base.globalThis = base; base.top = base; base.parent = base;

const missing = new Set();
const ctxObj = new Proxy(base, {
  has: () => true,
  get(t, k) {
    if (k in t) return t[k];
    if (typeof k === 'symbol') return undefined;
    missing.add(k);
    return stubFn(k);
  },
  set(t, k, v) { t[k] = v; return true; },
  getOwnPropertyDescriptor(t, k) { return { value: (k in t) ? t[k] : undefined, writable: true, enumerable: true, configurable: true }; },
  ownKeys(t) { return Reflect.ownKeys(t); },
});

const ctx = vm.createContext(ctxObj);
for (const [label, code] of [['ds', DS], ['mnsv2', SRC]]) {
  try { vm.runInContext(code, ctx, { filename: label + '.js', timeout: 20000 }); console.log(label, 'ok | mnsv2=', typeof base.mnsv2); }
  catch (e) { console.log(label, 'ERR', String(e.message).slice(0, 90), '| mnsv2=', typeof base.mnsv2); }
}
console.log('missing globals requested:', [...missing].slice(0, 20).join(', ') || '(none)');
if (typeof base.mnsv2 === 'function') {
  try {
    const out = String(base.mnsv2(SIGN, '<HEX32>', '<HEX32>'));
    console.log('x3:', out.slice(0, 14), 'len', out.length);
  } catch (e) { console.log('call ERR', String(e).slice(0, 90)); }
}
