// probe_03_jsdom.cjs — 只读：在 jsdom(真 DOM) 里 eval 安装器，复现「window.mnsv2 是函数」
// jsdom 从既有 harness/node_modules 解析（绝对路径 require，不写入任何被保护目录）
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const JSDOM_CANDIDATES = [
  path.join(ROOT, 'harness', 'node_modules', 'jsdom'),
  path.join(ROOT, 'nodecheck', 'node_modules', 'jsdom'),
];
let JSDOM = null, jsdomPath = null, VirtualConsole = null;
for (const p of JSDOM_CANDIDATES) {
  if (fs.existsSync(p)) { const m = require(p); JSDOM = m.JSDOM; VirtualConsole = m.VirtualConsole; jsdomPath = p; break; }
}
if (!JSDOM) { console.log(JSON.stringify({ ok: false, reason: 'jsdom not found' })); process.exit(1); }

const code = fs.readFileSync(path.join(ROOT, 'signer', 'mns_code.js'), 'utf8');
const SEED_STORE = process.argv.includes('--seed');
const WITH_BC = process.argv.includes('--page-bc');

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3',
  referrer: 'https://www.xiaohongshu.com/',
  pretendToBeVisual: true,
  runScripts: 'dangerously',
  virtualConsole: new VirtualConsole(),
});
const w = dom.window;
if (SEED_STORE) {
  const store = {
    webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}',
    b1b1: '1', b1: '1', p1: '6', dsllt: String(Date.now()),
    websectiga: '6169c1e84f393779a5f7de7303038f3b47a78e47be716e7bec57ccce17d45f99',
    sec_poison_id: '<SEC_POISON_ID>',
  };
  for (const [k, v] of Object.entries(store)) { try { w.localStorage.setItem(k, v); } catch (e) {} }
}
if (WITH_BC) {
  const page = JSON.parse(fs.readFileSync(path.join(ROOT, 'signer', 'page_state.json'), 'utf8'));
  const bc = page && (page.__bc || (page.state && page.state.__bc));
  if (typeof bc === 'string') w.eval(`window.__bc=${JSON.stringify(bc)};`);
}

const before = new Set(Object.getOwnPropertyNames(w));
const t0 = Date.now();
let thrown = null;
try { w.eval(code); } catch (e) { thrown = String(e && e.stack || e).slice(0, 800); }
const ms = Date.now() - t0;

const added = Object.getOwnPropertyNames(w).filter((k) => !before.has(k));
const out = { jsdomPath, seed: SEED_STORE, withBc: WITH_BC, ms, thrown, mnsv2: typeof w.mnsv2, mns: typeof w.mns, addedCount: added.length, added: added.slice(0, 40).map((k) => `${k}:${typeof w[k]}`) };
if (typeof w.mnsv2 === 'function') {
  try {
    const r = w.mnsv2('/api/sns/web/v1/homefeed{}', 'u1', 'p1');
    out.call = { type: typeof r, len: String(r).length, head: String(r).slice(0, 40) };
  } catch (e) { out.call = { error: String(e && e.message || e) }; }
}
console.log(JSON.stringify(out, null, 2));
