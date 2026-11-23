// Run the mnsv2 payload as a real <script> inside jsdom (dangerously) instead of eval.
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const SDK = path.join(ROOT, 'samples', 'sdk');
const mnsv2 = JSON.parse(fs.readFileSync(path.join(SDK, 'scripting_mnsv2.json'), 'utf8')).data.data;
const ds = JSON.parse(fs.readFileSync(path.join(SDK, 'sec_scripting_live.json'), 'utf8')).data.data;
const B1 = JSON.parse(fs.readFileSync(path.join(__dirname, 'page_state.json'), 'utf8')).b1;
const SIGN = '/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';

const vc = new VirtualConsole();
const errs = [];
vc.on('jsdomError', (e) => errs.push(String(e.message || e).slice(0, 100)));

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'https://www.xiaohongshu.com/explore', referrer: 'https://www.xiaohongshu.com/',
  pretendToBeVisual: true, runScripts: 'dangerously', virtualConsole: vc,
});
const w = dom.window;
Object.defineProperty(w.navigator, 'userAgent', {
  get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0', configurable: true,
});
for (const [k, v] of Object.entries({
  webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}',
  b1b1: '1', b1: B1, p1: '6',
})) w.localStorage.setItem(k, v);

function asScript(code, label) {
  const s = w.document.createElement('script');
  s.textContent = code;
  w.document.head.appendChild(s);
  console.log(label, 'injected | mnsv2 =', typeof w.mnsv2);
}

asScript(ds, 'ds');
asScript(mnsv2, 'mnsv2');
if (typeof w.mnsv2 === 'function') {
  const out = String(w.mnsv2(SIGN, 'b59db743d13851dd0ee28e72cc8c936f', '6cb167ba87e1a756420d916fc234803c'));
  console.log('x3:', out.slice(0, 14), 'len', out.length);
}
console.log('errors:', errs.slice(0, 3));
