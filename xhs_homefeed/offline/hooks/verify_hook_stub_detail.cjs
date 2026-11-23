// offline/hooks/verify_hook_stub_detail.cjs — 装 stub 后看 seccallback 实际收到什么
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');
const { JSDOM, VirtualConsole } = require(path.join(ROOT, 'nodecheck', 'node_modules', 'jsdom'));

const stub = fs.readFileSync(path.join(__dirname, 'hook_stub.js'), 'utf8').replace('var DEBUG = false;', 'var DEBUG = true;');

for (const name of ['scripting_mnsv2', 'scripting_sign', 'scripting_mns', 'scripting_sdt', 'scripting_fingerprint']) {
  const src = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'sdk', name + '.json'), 'utf8')).data.data;
  const vc = new VirtualConsole(); vc.on('jsdomError', () => {});
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://www.xiaohongshu.com/explore', pretendToBeVisual: true, runScripts: 'outside-only', virtualConsole: vc,
  });
  const w = dom.window;
  for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
    const o = w.Node.prototype[m];
    w.Node.prototype[m] = function (...a) { try { return o.apply(this, a); } catch (e) { return a[1] || a[0] || null; } };
  }
  // 直接装带自省的 seccallback，单独抓参数
  const captured = [];
  w.eval(stub);
  w.seccallback = function (a, b) {
    captured.push({ argc: arguments.length, a, b, ta: typeof a, tb: typeof b });
    return undefined;
  };
  let err = null;
  try { w.eval(src); } catch (e) { err = String(e && e.message).slice(0, 120); }
  console.log(`\n===== ${name} | thrown: ${err}`);
  for (const c of captured) {
    console.log('   seccallback argc=' + c.argc + '  typeof a=' + c.ta + ' typeof b=' + c.tb);
    console.log('     a =', JSON.stringify(c.a).slice(0, 400));
    console.log('     b =', c.b === undefined ? 'undefined' : JSON.stringify(c.b).slice(0, 600));
  }
  const st = w.__XHS_HOOK_STUB__;
  console.log('   stub installed:', JSON.stringify(st && st.installed));
}
