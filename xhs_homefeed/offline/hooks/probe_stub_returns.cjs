// offline/hooks/probe_stub_returns.cjs
// 用不同返回值形态的 stub 顶替 window.fbejkbakrbadskfe，看 payload 能推进多远 -> 推断期望返回
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');
const { JSDOM, VirtualConsole } = require(path.join(ROOT, 'nodecheck', 'node_modules', 'jsdom'));

const NAME = 'fbejkbakrbadskfe';
const variants = {
  'undefined': () => undefined,
  'null': () => null,
  'emptyObject': () => ({}),
  'emptyArray': () => [],
  'fn': () => function () {},
  'string': () => '',
  'zero': () => 0,
  'throwing': () => { throw new Error('stub-throw'); },
};

function run(payloadName, mk) {
  const src = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'sdk', payloadName + '.json'), 'utf8')).data.data;
  const vc = new VirtualConsole(); vc.on('jsdomError', () => {});
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://www.xiaohongshu.com/explore', pretendToBeVisual: true, runScripts: 'outside-only', virtualConsole: vc,
  });
  const w = dom.window;
  for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
    const o = w.Node.prototype[m];
    w.Node.prototype[m] = function (...a) { try { return o.apply(this, a); } catch (e) { return a[1] || a[0] || null; } };
  }
  let calls = 0; let lastArgs = null;
  w[NAME] = function (...a) { calls++; lastArgs = a.map(x => typeof x); return mk(); };
  let err = null;
  try { w.eval(src); } catch (e) { err = String(e && e.message).slice(0, 140); }
  // payload 是否导出了 mnsv2 之类的东西
  const exported = Object.keys(w).filter(k => /^(mnsv2?|mns|sign|sdt|_dsf|_dsn|_dsl)$/.test(k));
  return { err, calls, lastArgs, exported };
}

for (const [label, mk] of Object.entries(variants)) {
  const r = run('scripting_mnsv2', mk);
  console.log(label.padEnd(14), '| err:', String(r.err || 'NONE').padEnd(46), '| calls:', r.calls, '| exported:', JSON.stringify(r.exported));
}
