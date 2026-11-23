// Does mnsv2 pick the program generation from extra arguments? Try arg shapes offline.
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const st = JSON.parse(fs.readFileSync(path.join(ROOT, 'signer', 'page_state.json'), 'utf8'));
const MODULE = fs.readFileSync(path.join(ROOT, 'signer', 'mns_code.js'), 'utf8');
const SIGN = '/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';
const X5 = 'b59db743d13851dd0ee28e72cc8c936f';
const PM = '6cb167ba87e1a756420d916fc234803c';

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
try { w.eval(MODULE); } catch (e) { console.log('module ERR', String(e.message).slice(0, 60)); }
console.log('mnsv2 arity:', w.eval('mnsv2.length'), '| typeof:', w.eval('typeof mnsv2'));

const shapes = [
  ['3 args', `mnsv2(S,X,P)`],
  ['4th = 3', `mnsv2(S,X,P,3)`],
  ['4th = "3"', `mnsv2(S,X,P,"3")`],
  ['4th = true', `mnsv2(S,X,P,true)`],
  ['4th = {signType:"x3"}', `mnsv2(S,X,P,{signType:"x3"})`],
  ['4th = {v:3}', `mnsv2(S,X,P,{v:3})`],
  ['4th = 1', `mnsv2(S,X,P,1)`],
  ['5th = 3', `mnsv2(S,X,P,3,3)`],
  ['args obj only', `mnsv2({a:S,x5:X,pm:P})`],
  ['2 args', `mnsv2(S,X)`],
  ['4 args obj', `mnsv2(S,X,P,{})`],
];
for (const [label, expr] of shapes) {
  let out;
  try {
    out = String(w.eval(`(function(){var S=${JSON.stringify(SIGN)},X=${JSON.stringify(X5)},P=${JSON.stringify(PM)};return ${expr};})()`));
  } catch (e) { out = 'ERR ' + String(e.message).slice(0, 60); }
  console.log(label.padEnd(24), '=>', out.slice(0, 16), 'len', out.length);
}
