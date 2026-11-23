// offline/hooks/probe_hook_return_use.cjs — 钩子返回值到底被怎么用（是否被属性访问/调用/当构造函数）
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');
const { JSDOM, VirtualConsole } = require(path.join(ROOT, 'nodecheck', 'node_modules', 'jsdom'));

const NAME = 'fbejkbakrbadskfe';
const src = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'sdk', 'scripting_mnsv2.json'), 'utf8')).data.data;

const vc = new VirtualConsole(); vc.on('jsdomError', () => {});
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'https://www.xiaohongshu.com/explore', pretendToBeVisual: true, runScripts: 'outside-only', virtualConsole: vc,
});
const w = dom.window;
for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
  const o = w.Node.prototype[m];
  w.Node.prototype[m] = function (...a) { try { return o.apply(this, a); } catch (e) { return a[1] || a[0] || null; } };
}

const trace = [];
let callArgs = null;
w[NAME] = function (...a) {
  callArgs = a.map(x => x === undefined ? 'undefined' : (x === null ? 'null' : typeof x));
  const target = { __hook: true };
  return new Proxy(target, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => '';
      if (k === 'then') return undefined;
      trace.push({ op: 'get', key: String(k) });
      return t[k];
    },
    set(t, k, v) { trace.push({ op: 'set', key: String(k), vType: typeof v }); t[k] = v; return true; },
    apply(t, th, a) { trace.push({ op: 'apply', argc: a.length }); return t; },
    construct(t, a) { trace.push({ op: 'construct', argc: a.length }); return t; },
    has(t, k) { trace.push({ op: 'has', key: String(k) }); return k in t; },
  });
};

let err = null;
try { w.eval(src); } catch (e) { err = String(e && e.message).slice(0, 120); }
console.log('thrown :', err);
console.log('hook args:', JSON.stringify(callArgs));
console.log('hook return usage trace:', JSON.stringify(trace.slice(0, 15)), '| total', trace.length);

// 顺带：seccallback 是否会被调用
let secCalled = 0;
w.seccallback = function () { secCalled++; };
console.log('seccallback installed, rerun with both stubs:');
w[NAME] = function () { return {}; };
try { w.eval(src); } catch (e) { err = String(e && e.message).slice(0, 120); }
console.log('  thrown :', err, '| seccallback calls:', secCalled);
