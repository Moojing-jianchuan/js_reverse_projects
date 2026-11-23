// Extract the eval'd mns body from a vendor-dynamic module file, then run it offline in jsdom.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const modPath = process.argv[2] || path.join(ROOT, 'samples', 'sdk', 'module_67758.js');
const outPath = process.argv[3] || path.join(__dirname, 'mns_code_067.js');
const B1 = JSON.parse(fs.readFileSync(path.join(ROOT, 'signer', 'page_state.json'), 'utf8')).b1;
const SIGN = '/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';

// 1) extract the code string that signV2Init evals
let text = fs.readFileSync(modPath, 'utf8');
text = text.slice(text.indexOf('function')).replace(/[,\s]+$/, '');
let captured = null;
const sandbox = {
  console, Object, String, Number, Boolean, Array, JSON, Math, Date, Error, TypeError, RegExp, Symbol, Map, Set,
  parseInt, parseFloat, encodeURIComponent, decodeURIComponent, unescape, Uint8Array, Promise, setTimeout, clearTimeout,
  eval: (c) => { captured = c; return undefined; },
  __webpack_exports__: {}, __unused_webpack_module: {},
  __webpack_require__: Object.assign((id) => ({ default: {}, n: (m) => m }), {
    d: (exp, def) => { for (const k of Object.keys(def)) Object.defineProperty(exp, k, { get: def[k], enumerable: true }); },
    n: (m) => () => m, r: () => {}, o: () => true,
  }),
};
sandbox.window = sandbox; sandbox.globalThis = sandbox;
const fctx = vm.createContext(sandbox);
const factory = vm.runInContext('(' + text + ')', fctx, { filename: modPath });
const exportsObj = {};
factory({ exports: {} }, exportsObj, sandbox.__webpack_require__);
const init = exportsObj.C || exportsObj.a || Object.values(exportsObj)[0];
if (typeof init === 'function') { try { init(); } catch (e) {} }
if (!captured) { console.log('extract FAILED'); process.exit(1); }
fs.writeFileSync(outPath, captured, 'utf8');
console.log('extracted', captured.length, '->', outPath);

// 2) run it in jsdom
const vc = new VirtualConsole();
vc.on('jsdomError', () => {});
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'https://www.xiaohongshu.com/explore', pretendToBeVisual: true,
  runScripts: 'outside-only', virtualConsole: vc,
});
const w = dom.window;
for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
  const o = w.Node.prototype[m];
  w.Node.prototype[m] = function (...a) { try { return o.apply(this, a); } catch (e) { return a[1] || a[0] || null; } };
}
Object.defineProperty(w.navigator, 'userAgent', {
  get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0', configurable: true,
});
for (const [k, v] of Object.entries({
  webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}', b1b1: '1', b1: B1, p1: '6',
})) w.localStorage.setItem(k, v);
try { w.eval(captured); } catch (e) { console.log('mns eval ERR', String(e.message).slice(0, 80)); }
const t = w.eval('typeof mnsv2');
console.log('mnsv2:', t);
if (t === 'function') {
  const out = String(w.eval(`mnsv2(${JSON.stringify(SIGN)},"b59db743d13851dd0ee28e72cc8c936f","6cb167ba87e1a756420d916fc234803c")`));
  console.log('x3:', out.slice(0, 14), 'len', out.length);
}
