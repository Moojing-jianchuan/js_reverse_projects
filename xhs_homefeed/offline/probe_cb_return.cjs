// What does the payload do with seccallback's RETURN value? Try returning various things.
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const SDK = path.join(ROOT, 'samples', 'sdk');
const st = JSON.parse(fs.readFileSync(path.join(ROOT, 'signer', 'page_state.json'), 'utf8'));
const HOOK = 'fbejkbakrbadskfe';

function run(file, retFactory, label) {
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
  for (const [k, v] of Object.entries({ webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}', b1b1: '1', b1: st.b1, p1: '6' })) {
    w.localStorage.setItem(k, v);
  }
  w[HOOK] = function () { return undefined; };
  let callRet = null;
  w.seccallback = function (...args) { callRet = retFactory ? retFactory() : undefined; return callRet; };

  const before = new Set(Object.keys(w));
  const code = JSON.parse(fs.readFileSync(path.join(SDK, file), 'utf8')).data.data;
  let err = null;
  let iifeRet;
  try { iifeRet = w.eval(code); } catch (e) { err = String(e.message).slice(0, 80); }
  const added = Object.keys(w).filter((k) => !before.has(k));
  console.log(label.padEnd(26), '| thrown=' + (err || 'null'),
    '| iifeRet=' + typeof iifeRet,
    '| mnsv2=' + w.eval('typeof mnsv2'),
    '| newGlobals=' + JSON.stringify(added.slice(0, 6)),
    '| cbRet=' + (typeof callRet));
}

run('scripting_mnsv2.json', null, 'cb->undefined');
run('scripting_mnsv2.json', () => function () {}, 'cb->function');
run('scripting_mnsv2.json', () => ({}), 'cb->object');
run('scripting_mnsv2.json', () => 'x', 'cb->string');
run('scripting_mnsv2.json', () => 1, 'cb->number');
run('scripting_mnsv2.json', () => globalThis, 'cb->globalThis?');
