// Fully offline attempt: fetch-shaped payloads (ds + mnsv2) evaluated in jsdom, no browser.
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const SDK = path.join(ROOT, 'samples', 'sdk');
const readData = (f) => JSON.parse(fs.readFileSync(path.join(SDK, f), 'utf8')).data.data;

const st = JSON.parse(fs.readFileSync(path.join(__dirname, 'page_state.json'), 'utf8'));
const B1 = st.b1;
const SIGN = '/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';
const X5 = '<HEX32>';
const PM = '<HEX32>';

function makeWindow() {
  const vc = new VirtualConsole();
  const errs = [];
  vc.on('jsdomError', (e) => errs.push(String(e.message || e).slice(0, 80)));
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
  Object.defineProperty(w.navigator, 'webdriver', { get: () => false, configurable: true });
  for (const [k, v] of Object.entries({
    webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}',
    b1b1: '1', b1: B1, p1: '6',
    websectiga: '984412fef754c018e472127b8effd174be8a5d51061c991aadd200c69a2801d6',
  })) w.localStorage.setItem(k, v);
  w.document.cookie = 'a1=<A1>';
  return { w, errs };
}

function trial(label, files) {
  const { w, errs } = makeWindow();
  const log = [];
  for (const f of files) {
    try { w.eval(readData(f)); log.push(f + ':ok'); }
    catch (e) { log.push(f + ':ERR(' + String(e.message).slice(0, 50) + ')'); }
  }
  const t = w.eval('typeof mnsv2');
  let out = '';
  if (t === 'function') {
    try { out = String(w.eval(`mnsv2(${JSON.stringify(SIGN)},${JSON.stringify(X5)},${JSON.stringify(PM)})`)); }
    catch (e) { out = 'ERR ' + String(e.message).slice(0, 50); }
  }
  console.log(label, '|', log.join(' '), '| __$c=' + w.eval("typeof __$c==='undefined'?0:String(__$c).length"),
    '| __bc=' + w.eval("typeof __bc==='undefined'?0:String(__bc).length"),
    '| mnsv2=' + t, out ? '| ' + out.slice(0, 12) + ' len' + out.length : '', errs.length ? '| jsdomErr:' + errs[0] : '');
}

trial('ds->mnsv2      ', ['sec_scripting_live.json', 'scripting_mnsv2.json']);
trial('mnsv2 only     ', ['scripting_mnsv2.json']);
trial('ds->mns->mnsv2 ', ['sec_scripting_live.json', 'scripting_mns.json', 'scripting_mnsv2.json']);
trial('ds->sign       ', ['sec_scripting_live.json', 'scripting_sign.json']);
trial('ds->sdt        ', ['sec_scripting_live.json', 'scripting_sdt.json']);
trial('ds->4455 module', ['sec_scripting_live.json', 'module_4455.js']);
