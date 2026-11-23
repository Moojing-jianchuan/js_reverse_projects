// offline/hooks/trace_name_build.cjs
// 定位钩子名的字符来源：ADD 处理器的两个操作数分别是什么（含 instruction operand 槽）
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');
const { JSDOM, VirtualConsole } = require(path.join(ROOT, 'nodecheck', 'node_modules', 'jsdom'));

const src = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'sdk', 'scripting_mnsv2.json'), 'utf8')).data.data;

const ADD = '_ace_7cd9c(p0, p1) + _ace_7cd9c(p2, p3)';
const PATCH =
  '(function(){' +
  'var _a=_ace_7cd9c(p0,p1), _b=_ace_7cd9c(p2,p3), _r=_a+_b;' +
  'try{if(typeof _r==="string"&&_r.indexOf("fbej")>=0)window.__HIT.push({v:_r,a:_a,b:_b,ops:[p0,p1,p2,p3],row:(p6&&p6[p4])?p6[p4].slice():null,pc:p4});}catch(e){}' +
  'return _r;})()';
if (!src.includes(ADD)) throw new Error('ADD handler missing');
const t = src.replace(ADD, PATCH);

const vc = new VirtualConsole(); vc.on('jsdomError', () => {});
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'https://www.xiaohongshu.com/explore', pretendToBeVisual: true, runScripts: 'outside-only', virtualConsole: vc,
});
const w = dom.window;
for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
  const o = w.Node.prototype[m];
  w.Node.prototype[m] = function (...a) { try { return o.apply(this, a); } catch (e) { return a[1] || a[0] || null; } };
}
w.__HIT = [];
let err = null;
try { w.eval(t); } catch (e) { err = String(e && e.message).slice(0, 120); }
fs.writeFileSync(path.join(__dirname, 'trace_namebuild.json'), JSON.stringify({ thrown: err, n: w.__HIT.length, hits: w.__HIT }, null, 2), 'utf8');
console.log('thrown:', err, '| hits', w.__HIT.length);
for (const h of w.__HIT) console.log(JSON.stringify(h));
