// Locate the non-function value the mnsv2 VM tries to call, by patching the call opcode in a copy.
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const src = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'sdk', 'scripting_mnsv2.json'), 'utf8')).data.data;

const NEEDLE = 'var func = _ace_2c26d(ref);_ace_403bb(func.apply(';
if (!src.includes(NEEDLE)) {
  console.log('needle not found; count of "func.apply":', (src.match(/func\.apply/g) || []).length);
}
const injected = src.replace(
  NEEDLE,
  'var func = _ace_2c26d(ref);' +
  'if(typeof func!=="function"){try{console.log("NONFUNC", typeof func, String(func).slice(0,60), "refKeys", Object.keys(ref||{}).slice(0,8).join(","), "refStr", String(ref).slice(0,80));}catch(e){console.log("NONFUNC-log-err",String(e).slice(0,60));}}' +
  '_ace_403bb(func.apply('
);
console.log('patched sites:', (src.match(/var func = _ace_2c26d\(ref\);/g) || []).length);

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
const logs = [];
w.console.log = (...a) => { const s = a.map(String).join(' '); if (s.startsWith('NONFUNC')) logs.push(s); };

try { w.eval(injected); console.log('payload ok'); }
catch (e) { console.log('payload ERR:', String(e.message).slice(0, 120)); }
console.log('mnsv2:', w.eval('typeof mnsv2'));
console.log('NONFUNC logs:', logs.slice(0, 5));
