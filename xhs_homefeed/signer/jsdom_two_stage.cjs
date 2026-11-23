// Two-stage local runtime: run the live ds payload (sets __bc/_dsf), then the mns module,
// and check which generation mnsv2 returns (mns0201_ vs mns0301_).
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => console.log('[jsdomError]', String(e.message || e).slice(0, 120)));

const dom = new JSDOM('<!doctype html><html><head></head><body><div id="app"></div></body></html>', {
  url: 'https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3',
  referrer: 'https://www.xiaohongshu.com/',
  pretendToBeVisual: true,
  runScripts: 'outside-only',
  virtualConsole: vc,
});
const w = dom.window;

// --- tolerant DOM ops (the module removes a node it created through a wrapper) ---
for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
  const orig = w.Node.prototype[m];
  w.Node.prototype[m] = function (...args) {
    try { return orig.apply(this, args); } catch (e) { return args[1] || args[0] || null; }
  };
}
Object.defineProperty(w.navigator, 'userAgent', {
  get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0',
  configurable: true,
});
Object.defineProperty(w.navigator, 'platform', { get: () => 'Win32', configurable: true });
Object.defineProperty(w.navigator, 'webdriver', { get: () => false, configurable: true });

const store = {
  webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}',
  b1b1: '1', b1: '1', p1: '6', dsllt: String(Date.now()),
  websectiga: '6169c1e84f393779a5f7de7303038f3b47a78e47be716e7bec57ccce17d45f99',
  sec_poison_id: '<SEC_POISON_ID>',
};
for (const [k, v] of Object.entries(store)) { try { w.localStorage.setItem(k, v); } catch (e) {} }
w.document.cookie = 'a1=<A1>; webId=<HEX32>';

const run = (code, label) => {
  try { w.eval(code); console.log(`${label}: ok`); }
  catch (e) { console.log(`${label}: ERR ${String(e && e.message || e).slice(0, 140)}`); }
};

// stage 1: the payload the live page executes right now
const ds = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'sdk', 'sec_scripting_resp_103.js'), 'utf8')).data.data;
run(ds, 'stage1 ds payload');
const st1 = w.eval('({dsf: typeof _dsf, bc: typeof __bc, bcLen: String(__bc||"").length, c: String(__$c||"").slice(0,12)})');
console.log('  state:', JSON.stringify(st1));

// stage 2: the mns module
run(fs.readFileSync(path.join(__dirname, 'mns_code.js'), 'utf8'), 'stage2 mns module');
console.log('  mnsv2:', w.eval('typeof mnsv2'));

if (w.eval('typeof mnsv2') === 'function') {
  const sign = '/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';
  const out = w.eval(`mnsv2(${JSON.stringify(sign)}, "<HEX32>", "<HEX32>")`);
  console.log('  x3:', String(out).slice(0, 44), 'len', String(out).length);
}
