// Identify which env value the mnsv2 payload tries to .apply() on (the func.apply TypeError).
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const SDK = path.join(ROOT, 'samples', 'sdk');
const payload = JSON.parse(fs.readFileSync(path.join(SDK, 'scripting_mnsv2.json'), 'utf8')).data.data;

const vc = new VirtualConsole();
vc.on('jsdomError', (e) => console.log('[jsdomError]', String(e.message || e).slice(0, 120)));
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'https://www.xiaohongshu.com/explore', pretendToBeVisual: true,
  runScripts: 'outside-only', virtualConsole: vc,
});
const w = dom.window;
for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
  const o = w.Node.prototype[m];
  w.Node.prototype[m] = function (...a) { try { return o.apply(this, a); } catch (e) { return a[1] || a[0] || null; } };
}

// log every apply() whose receiver is not callable, then rethrow
w.eval(`
  (() => {
    const orig = Function.prototype.apply;
    const wrap = function (...args) {
      if (typeof this !== 'function') {
        try { console.error('[apply-on-nonfunction]', Object.prototype.toString.call(this), String(this).slice(0, 120)); } catch (_) {}
        throw new TypeError('func.apply is not a function (logged)');
      }
      return Reflect.apply(orig, this, args);
    };
    Object.defineProperty(Function.prototype, 'apply', { value: wrap, writable: true, configurable: true });
  })();
`);

const logs = [];
w.console.error = (...a) => logs.push(a.join(' '));

try {
  w.eval(payload);
  console.log('payload ok');
} catch (e) {
  console.log('payload ERR:', String(e.message).slice(0, 160));
}
console.log('mnsv2:', w.eval('typeof mnsv2'));
console.log('apply logs:', logs.slice(0, 6));
