// offline/hooks/dump_runtime_bc.cjs — 让 payload 自己把 _ace_a0ebc 导出来，和静态解码对比
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');
const { JSDOM, VirtualConsole } = require(path.join(ROOT, 'nodecheck', 'node_modules', 'jsdom'));

const src = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'sdk', 'scripting_mnsv2.json'), 'utf8')).data.data;
const ANCHOR = 'var _ace_a5908 = [';
const t = src.replace(ANCHOR, 'window.__BC = _ace_a0ebc.map(function (r) { return r.slice(); }); ' + ANCHOR);

const vc = new VirtualConsole(); vc.on('jsdomError', () => {});
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'https://www.xiaohongshu.com/explore', pretendToBeVisual: true, runScripts: 'outside-only', virtualConsole: vc,
});
const w = dom.window;
for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
  const o = w.Node.prototype[m];
  w.Node.prototype[m] = function (...a) { try { return o.apply(this, a); } catch (e) { return a[1] || a[0] || null; } };
}
let err = null;
try { w.eval(t); } catch (e) { err = String(e && e.message).slice(0, 100); }
const bc = w.__BC || [];
console.log('thrown:', err);
console.log('runtime rows:', bc.length);
const flat = [].concat(...bc);
fs.writeFileSync(path.join(__dirname, 'runtime_units.json'), JSON.stringify(flat), 'utf8');
console.log('runtime first 6 rows:', JSON.stringify(bc.slice(0, 6)));
console.log('runtime row 60..66:', JSON.stringify(bc.slice(60, 67)));
let n24 = 0; bc.forEach(r => { if (r[0] === 24) n24++; });
console.log('rows with slot0===24:', n24);
const hit = [];
bc.forEach((r, i) => { if (r[0] === 24 && r[1] === 6 && r[2] === 94) hit.push({ pc: i, row: r }); });
console.log('CALL argc(6,94) rows:', JSON.stringify(hit));
