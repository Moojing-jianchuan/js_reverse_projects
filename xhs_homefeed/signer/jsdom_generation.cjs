// Does the mns generation come from __$c / __bc captured from the live page?
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const state = JSON.parse(fs.readFileSync(path.join(__dirname, 'page_state.json'), 'utf8'));
const PAGE_BC = state.bc;
const PAGE_C = process.argv[2] || '';
const B1 = state.b1;
const SIGN = '/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';

function mk() {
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
    webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}',
    b1b1: '1', b1: B1, p1: '6',
  })) w.localStorage.setItem(k, v);
  return w;
}

const mns = fs.readFileSync(path.join(__dirname, 'mns_code.js'), 'utf8');
const call = (w) => {
  if (w.eval('typeof mnsv2') !== 'function') return 'no-mnsv2';
  try { return String(w.eval(`mnsv2(${JSON.stringify(SIGN)},"b59db743d13851dd0ee28e72cc8c936f","6cb167ba87e1a756420d916fc234803c")`)); }
  catch (e) { return 'ERR ' + String(e.message).slice(0, 60); }
};

function variant(label, mutate) {
  const w = mk();
  try { w.eval(mns); } catch (e) { console.log(label, 'module ERR', String(e.message).slice(0, 60)); return; }
  const localC = w.eval("typeof __$c==='undefined'?'':String(__$c)");
  const localBcLen = w.eval("typeof __bc==='undefined'?0:String(__bc).length");
  try { mutate(w); } catch (e) {}
  const out = call(w);
  console.log(label, '| localC=' + localC.slice(0, 40), 'localBc=' + localBcLen, '=>', out.slice(0, 12), 'len', out.length);
}

variant('A ctrl            ', () => {});
variant('B page __$c       ', (w) => { if (PAGE_C) w.eval('window.__$c=' + JSON.stringify(PAGE_C)); });
variant('C page __bc+__$c  ', (w) => { w.eval('window.__bc=' + JSON.stringify(PAGE_BC)); if (PAGE_C) w.eval('window.__$c=' + JSON.stringify(PAGE_C)); });
variant('D page __bc only  ', (w) => { w.eval('window.__bc=' + JSON.stringify(PAGE_BC)); });
