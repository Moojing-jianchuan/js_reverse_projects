// Does injecting the page's __$c (program) + __bc make the installer emit mns0301?
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const st = JSON.parse(fs.readFileSync(path.join(ROOT, 'signer', 'page_state.json'), 'utf8'));
const PAGE_C = st.c || '';
const PAGE_BC = st.bc || '';
const B1 = st.b1 || '';
const MODULE = fs.readFileSync(path.join(ROOT, 'signer', 'mns_code.js'), 'utf8');
const SIGN = '/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';

function w0() {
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
  for (const [k, v] of Object.entries({
    webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}', b1b1: '1', b1: B1, p1: '6',
  })) w.localStorage.setItem(k, v);
  return w;
}

function trial(label, pre) {
  const w = w0();
  if (pre) { try { pre(w); } catch (e) { console.log(label, 'pre ERR', String(e.message).slice(0, 50)); return; } }
  try { w.eval(MODULE); } catch (e) { console.log(label, 'module ERR', String(e.message).slice(0, 60)); return; }
  const t = w.eval('typeof mnsv2');
  if (t !== 'function') { console.log(label, '| mnsv2=undefined'); return; }
  const out = String(w.eval(`mnsv2(${JSON.stringify(SIGN)},"b59db743d13851dd0ee28e72cc8c936f","6cb167ba87e1a756420d916fc234803c")`));
  console.log(label.padEnd(24), '| __$c=' + w.eval("typeof __$c==='undefined'?0:String(__$c).length"),
    '__bc=' + w.eval("typeof __bc==='undefined'?0:String(__bc).length"),
    '=>', out.slice(0, 12), 'len', out.length);
}

console.log('page state: c=%d bc=%d b1=%d', PAGE_C.length, PAGE_BC.length, B1.length);
trial('ctrl', null);
trial('pre __$c', (w) => w.eval('window.__$c=' + JSON.stringify(PAGE_C)));
trial('pre __bc', (w) => w.eval('window.__bc=' + JSON.stringify(PAGE_BC)));
trial('pre both', (w) => { w.eval('window.__$c=' + JSON.stringify(PAGE_C)); w.eval('window.__bc=' + JSON.stringify(PAGE_BC)); });
