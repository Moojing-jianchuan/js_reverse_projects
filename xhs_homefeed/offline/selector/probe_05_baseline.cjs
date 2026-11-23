// probe_05_baseline.cjs — 只读：用 harness/node_modules 的 jsdom + 宽容 Node 兜底，跑通内嵌程序基线
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const J = [path.join(ROOT, 'harness', 'node_modules', 'jsdom'), path.join(ROOT, 'nodecheck', 'node_modules', 'jsdom')].find((p) => fs.existsSync(p));
const { JSDOM, VirtualConsole } = require(J);

const SIGN = '/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';
const st = JSON.parse(fs.readFileSync(path.join(ROOT, 'signer', 'page_state.json'), 'utf8'));

function makeWindow() {
  const vc = new VirtualConsole();
  vc.on('jsdomError', () => {});
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://www.xiaohongshu.com/explore', pretendToBeVisual: true, runScripts: 'outside-only', virtualConsole: vc,
  });
  const w = dom.window;
  for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
    const o = w.Node.prototype[m];
    w.Node.prototype[m] = function (...a) { try { return o.apply(this, a); } catch (e) { return a[1] || a[0] || null; } };
  }
  Object.defineProperty(w.navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0', configurable: true });
  for (const [k, v] of Object.entries({ webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}', b1b1: '1', b1: st.b1, p1: '6' })) w.localStorage.setItem(k, v);
  return w;
}

const code = fs.readFileSync(path.join(ROOT, 'signer', 'mns_code.js'), 'utf8');
const w = makeWindow();
let thrown = null;
const t0 = Date.now();
try { w.eval(code); } catch (e) { thrown = String(e && e.message || e).slice(0, 200); }
const ms = Date.now() - t0;
const t = w.eval("typeof mnsv2");
let out = null;
if (t === 'function') {
  try { out = String(w.mnsv2(SIGN, 'b59db743d13851dd0ee28e72cc8c936f', '6cb167ba87e1a756420d916fc234803c')); }
  catch (e) { out = 'ERR ' + e.message; }
}
console.log(JSON.stringify({
  ms, thrown, typeofMnsv2: t,
  outLen: out ? out.length : null, outHead: out ? out.slice(0, 30) : null, out,
  bcLen: w.eval("typeof __bc==='undefined'?'-':String(__bc).length"),
  cLen: w.eval("typeof __$c==='undefined'?'-':String(__$c).length"),
}, null, 2));
