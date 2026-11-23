// Try to run the page's compact program (__bc, 7558B) through the installer's own interpreter.
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const st = JSON.parse(fs.readFileSync(path.join(ROOT, 'signer', 'page_state.json'), 'utf8'));
const MODULE = fs.readFileSync(path.join(ROOT, 'signer', 'mns_code.js'), 'utf8');

// the interpreter call at the tail: glb['NAME'](__$c,[ ... ])
const tailIdx = MODULE.lastIndexOf('glb[');
const tail = MODULE.slice(tailIdx, tailIdx + 4000);
const m = tail.match(/glb\['([^']+)'\]\(__\$c,(\[[\s\S]*?\])\)/);
console.log('tail match:', !!m, m && m[1], 'envlen', m ? m[2].length : 0);

const vc = new VirtualConsole();
vc.on('jsdomError', () => {});
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'https://www.xiaohongshu.com/explore', pretendToBeVisual: true,
  runScripts: 'outside-only', virtualConsole: vc,
});
const w = dom.window;
for (const k of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
  const o = w.Node.prototype[k];
  w.Node.prototype[k] = function (...a) { try { return o.apply(this, a); } catch (e) { return a[1] || a[0] || null; } };
}
Object.defineProperty(w.navigator, 'userAgent', {
  get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0', configurable: true,
});
for (const [k, v] of Object.entries({ webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}', b1b1: '1', b1: st.b1, p1: '6' })) {
  w.localStorage.setItem(k, v);
}

try { w.eval(MODULE); } catch (e) { console.log('module ERR', String(e.message).slice(0, 80)); }
console.log('after module: interpreter=%s mnsv2=%s', w.eval('typeof ' + (m ? m[1] : '_AUuXfEG27Xa3x')), w.eval('typeof mnsv2'));

if (m) {
  const name = m[1];
  let env;
  try { env = w.eval('(' + m[2] + ')'); } catch (e) { console.log('env eval ERR', String(e.message).slice(0, 60)); }
  if (env) {
    console.log('env slots:', env.length, 'types:', env.map((x) => typeof x).join(','));
    try {
      const ret = w.eval(`${name}.call(window, ${JSON.stringify(st.bc)}, ${'(' + m[2] + ')'})`);
      console.log('call with page __bc ->', typeof ret, String(ret).slice(0, 60));
    } catch (e) { console.log('call ERR', String(e.message).slice(0, 90)); }
    console.log('mnsv2 now:', w.eval('typeof mnsv2'));
    if (w.eval('typeof mnsv2') === 'function') {
      const SIGN = '/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';
      const out = String(w.eval(`mnsv2(${JSON.stringify(SIGN)},"b59db743d13851dd0ee28e72cc8c936f","6cb167ba87e1a756420d916fc234803c")`));
      console.log('x3:', out.slice(0, 14), 'len', out.length);
    }
  }
}
