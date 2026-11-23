// offline/hooks/verify_which_pc.cjs — 装 stub 跑通后，记录到底是哪个 CALL 点调了 seccallback
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');
const { JSDOM, VirtualConsole } = require(path.join(ROOT, 'nodecheck', 'node_modules', 'jsdom'));

const stub = fs.readFileSync(path.join(__dirname, 'hook_stub.js'), 'utf8').replace('var DEBUG = false;', 'var DEBUG = true;');
const srcRaw = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'sdk', 'scripting_mnsv2.json'), 'utf8')).data.data;

const src = srcRaw.replace(/var func = (\w+)\(ref\);/g, (m, f) => m + `
   try { var __row = (p6 && p6[p4]) ? p6[p4].slice() : null;
     __CALLS.push({ pc: p4, row: __row, argc: argc, ok: typeof func === "function" }); } catch (e) {}`);

const vc = new VirtualConsole(); vc.on('jsdomError', () => {});
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'https://www.xiaohongshu.com/explore', pretendToBeVisual: true, runScripts: 'outside-only', virtualConsole: vc,
});
const w = dom.window;
for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
  const o = w.Node.prototype[m];
  w.Node.prototype[m] = function (...a) { try { return o.apply(this, a); } catch (e) { return a[1] || a[0] || null; } };
}
w.__CALLS = [];
w.eval(stub);
let delivered = null;
w.seccallback = function (a) { delivered = { argc: arguments.length, a: String(a) }; };
let err = null;
try { w.eval(src); } catch (e) { err = String(e && e.message).slice(0, 120); }

console.log('thrown:', err);
console.log('delivered:', JSON.stringify(delivered));
console.log('total CALLs:', w.__CALLS.length);
const tail = w.__CALLS.slice(-6);
console.log('最后 6 次 CALL:');
for (const c of tail) console.log('   pc=' + c.pc, 'row=' + JSON.stringify(c.row), 'argc=' + c.argc, 'ok=' + c.ok);
const suspect = w.__CALLS.filter(c => c.row && c.row[0] === 24 && c.row[1] === 6 && c.row[2] === 106);
console.log('argc=(6,106) 实际执行到的 CALL:', JSON.stringify(suspect));
