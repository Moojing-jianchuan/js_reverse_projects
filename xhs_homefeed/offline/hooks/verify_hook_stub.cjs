// offline/hooks/verify_hook_stub.cjs — 验证 hook_stub.js 能让 payload 越过第一处 TypeError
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
  w.__XHS_HOOK_LOG = [];
  let errStub = null, errPlain = null;
  try { w.eval(stub); } catch (e) { errStub = String(e && e.message); }

  // 对照组：不装 stub
  const dom2 = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://www.xiaohongshu.com/explore', pretendToBeVisual: true, runScripts: 'outside-only',
    virtualConsole: (() => { const v = new VirtualConsole(); v.on('jsdomError', () => {}); return v; })(),
  });
  try { dom2.window.eval(src); } catch (e) { errPlain = String(e && e.message).slice(0, 60); }

  try { w.eval(src); } catch (e) { errStub = errStub || String(e && e.message).slice(0, 60); }

  const inst = w.__XHS_HOOK_STUB__ || {};
  const calls = (w.__XHS_HOOK_LOG || []).filter(x => x.kind === 'call').map(x => x.name);
  console.log(`\n== ${name}`);
  console.log('   无 stub :', JSON.stringify(errPlain));
  console.log('   有 stub :', JSON.stringify(errStub));
  console.log('   installed:', JSON.stringify(inst.installed), '| hook call 记录:', JSON.stringify(calls));
  console.log('   是否越过第一处错误:', errPlain && errStub && errPlain !== errStub ? 'YES (错误已变化)' : 'NO');
}
