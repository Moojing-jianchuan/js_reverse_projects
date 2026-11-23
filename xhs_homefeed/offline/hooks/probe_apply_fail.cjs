// offline/hooks/probe_apply_fail.cjs
// 装上 stub 后仍然抛 func.apply —— 精确定位是哪个 CALL、func 是什么
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');
const { JSDOM, VirtualConsole } = require(path.join(ROOT, 'nodecheck', 'node_modules', 'jsdom'));

const NAME = 'fbejkbakrbadskfe';
const src = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'sdk', 'scripting_mnsv2.json'), 'utf8')).data.data;

const CALL_EXPR = '_ace_403bb(func.apply(typeof ref._ace_72e9 == "undefined" ? _ace_63d00 : ref._ace_72e9, args), _ace_90b0, _ace_90b0, 0);';
if (!src.includes(CALL_EXPR)) throw new Error('call expr not found');
let t = src.replace(CALL_EXPR, '_ace_403bb(__DOAPPLY(func, ref, args), _ace_90b0, _ace_90b0, 0);');

const ANCHOR = 'var _ace_a5908 = [';
const HELPER = [
  'var __DOAPPLY = function (func, ref, args) {',
  '  try { return func.apply(typeof ref._ace_72e9 == "undefined" ? _ace_63d00 : ref._ace_72e9, args); }',
  '  catch (e) {',
  '    var ft, at, fs2;',
  '    try { ft = typeof func; } catch (x) { ft = "typeofThrow"; }',
  '    try { fs2 = String(func).slice(0, 80); } catch (x) { fs2 = "?"; }',
  '    try { at = typeof func.apply; } catch (x) { at = "accessThrow"; }',
  '    window.__APPLYFAIL.push({ msg: String(e && e.message), funcType: ft, applyType: at, funcStr: fs2,',
  '      key: ref && ref._ace_79887, ownerWin: !!(ref && ref._ace_72e9 === _ace_63d00), argc: args.length });',
  '    throw e;',
  '  }',
  '};',
  '',
].join('\n');
t = t.replace(ANCHOR, HELPER + ANCHOR);

const vc = new VirtualConsole(); vc.on('jsdomError', () => {});
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'https://www.xiaohongshu.com/explore', pretendToBeVisual: true, runScripts: 'outside-only', virtualConsole: vc,
});
const w = dom.window;
for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
  const o = w.Node.prototype[m];
  w.Node.prototype[m] = function (...a) { try { return o.apply(this, a); } catch (e) { return a[1] || a[0] || null; } };
}
w.__APPLYFAIL = [];
let hookCalls = 0;
const stub = function () { hookCalls++; return {}; };
w[NAME] = stub;

let err = null;
try { w.eval(t); } catch (e) { err = String(e && e.message).slice(0, 140); }
console.log('thrown:', err, '| hookCalls:', hookCalls, '| applyFails:', w.__APPLYFAIL.length);
console.log(JSON.stringify(w.__APPLYFAIL.slice(0, 3), null, 2));
