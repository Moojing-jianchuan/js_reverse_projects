// probe_04_domlog.cjs — 只读：在 jsdom 里记录安装器程序的 DOM 动作序列，定位 removeChild 失败点
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const JSDOMC = [path.join(ROOT, 'harness', 'node_modules', 'jsdom'), path.join(ROOT, 'nodecheck', 'node_modules', 'jsdom')];
let JSDOM, VirtualConsole;
for (const p of JSDOMC) if (fs.existsSync(p)) { const m = require(p); JSDOM = m.JSDOM; VirtualConsole = m.VirtualConsole; break; }

const code = fs.readFileSync(path.join(ROOT, 'signer', 'mns_code.js'), 'utf8');
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'https://www.xiaohongshu.com/explore', referrer: 'https://www.xiaohongshu.com/',
  pretendToBeVisual: true, runScripts: 'dangerously', virtualConsole: new VirtualConsole(),
});
const w = dom.window;
const log = [];
const desc = (v) => (v === null ? 'null' : v === undefined ? 'undefined' : typeof v === 'object' ? `[${v.constructor && v.constructor.name}]` : `${typeof v}:${String(v).slice(0, 30)}`);
const wrap = (obj, name, tag) => {
  const orig = obj[name];
  if (typeof orig !== 'function') return;
  obj[name] = function (...a) {
    log.push(`${tag} ${name}(${a.map(desc).join(',')}) this=${desc(this)}`);
    return orig.apply(this, a);
  };
};
wrap(w.Node.prototype, 'removeChild', 'N');
wrap(w.Node.prototype, 'appendChild', 'N');
wrap(w.Document.prototype, 'createElement', 'D');
wrap(w.Document.prototype, 'getElementById', 'D');
wrap(w.Document.prototype, 'createElementNS', 'D');

let thrown = null;
try { w.eval(code); } catch (e) { thrown = String(e && e.message || e); }
console.log(JSON.stringify({
  thrown, mnsv2: typeof w.mnsv2,
  tail: log.slice(-25),
  count: log.length,
}, null, 2));
