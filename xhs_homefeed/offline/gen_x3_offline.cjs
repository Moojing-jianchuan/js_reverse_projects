// Fully offline x3 signer (no browser): jsdom + the site's mns entity + page b1 state.
//   server mode:  node offline/gen_x3_offline.cjs
//                 stdin  {"sign":"...","x5":"...","path":"..."}  ->  stdout {"x3":"..."}
//   one-shot:     node offline/gen_x3_offline.cjs "<sign>" [x5] [pathMd5]
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');

const ROOT = path.resolve(__dirname, '..');
function requireJsdom() {
  const candidates = [
    path.join(ROOT, 'harness', 'node_modules', 'jsdom'),
    path.join(ROOT, 'nodecheck', 'node_modules', 'jsdom'),
    'jsdom',
  ];
  for (const c of candidates) {
    try { return require(c); } catch (e) { /* try next */ }
  }
  throw new Error('jsdom not found (looked in harness/node_modules, nodecheck/node_modules, node_modules)');
}
const { JSDOM, VirtualConsole } = requireJsdom();

const statePath = path.join(ROOT, 'signer', 'page_state.json');
const st = JSON.parse(fs.readFileSync(statePath, 'utf8'));
const MODULE = fs.readFileSync(path.join(ROOT, 'signer', 'mns_code.js'), 'utf8');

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
Object.defineProperty(w.navigator, 'platform', { get: () => 'Win32', configurable: true });
for (const [k, v] of Object.entries({
  webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}',
  b1b1: '1', b1: st.b1, p1: '6',
  websectiga: '984412fef754c018e472127b8effd174be8a5d51061c991aadd200c69a2801d6',
})) w.localStorage.setItem(k, v);
try { w.eval(MODULE); } catch (e) { process.stderr.write('module eval failed: ' + e.message + '\n'); process.exit(1); }
if (w.eval('typeof mnsv2') !== 'function') { process.stderr.write('mnsv2 not registered\n'); process.exit(1); }

function sign(signStr, x5, pm) {
  return String(w.eval(`mnsv2(${JSON.stringify(signStr)},${JSON.stringify(x5)},${JSON.stringify(pm)})`));
}

if (process.argv[2]) {
  process.stdout.write(JSON.stringify({ x3: sign(process.argv[2], process.argv[3] || '', process.argv[4] || '') }));
} else {
  process.stdout.write(JSON.stringify({ ready: true }) + '\n');
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    const t = line.trim();
    if (!t) return;
    try {
      const req = JSON.parse(t);
      const x3 = sign(String(req.sign || ''), String(req.x5 || ''), String(req.path || ''));
      process.stdout.write(JSON.stringify({ x3, prefix: x3.slice(0, 8), len: x3.length }) + '\n');
    } catch (e) {
      process.stdout.write(JSON.stringify({ error: String(e.message || e).slice(0, 200) }) + '\n');
    }
  });
}
