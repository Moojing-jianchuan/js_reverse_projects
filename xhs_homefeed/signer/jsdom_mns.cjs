// Run the extracted mns bundle inside a real jsdom Window and look for window.mnsv2.
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const file = process.argv[2] || path.join(__dirname, 'mns_code.js');
const code = fs.readFileSync(file, 'utf8');
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => console.log('[jsdomError]', String(e.message || e).slice(0, 150)));

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'https://www.xiaohongshu.com/explore?channel_id=homefeed.fashion_v3',
  referrer: 'https://www.xiaohongshu.com/',
  pretendToBeVisual: true,
  runScripts: 'outside-only',
  virtualConsole: vc,
});
const w = dom.window;
w.eval(`Object.defineProperty(navigator,'userAgent',{get:()=>'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0',configurable:true});`);
const store = { webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}', b1b1: '1', b1: '1', p1: '6', dsllt: String(Date.now()), websectiga: '6169c1e84f393779a5f7de7303038f3b47a78e47be716e7bec57ccce17d45f99', sec_poison_id: '<SEC_POISON_ID>' };
for (const [k, v] of Object.entries(store)) { try { w.localStorage.setItem(k, v); } catch (e) {} }
w.document.cookie = 'a1=<A1>; webId=<HEX32>';

const before = new Set(Object.getOwnPropertyNames(w));
try {
  w.eval(code);
  console.log('eval ok');
} catch (e) {
  console.log('eval ERR', String(e && e.message || e).slice(0, 200));
}
const added = Object.getOwnPropertyNames(w).filter((k) => !before.has(k));
console.log('added window props:', added.filter((k) => !/^_[0-9a-f]{32}$/.test(k)).map((k) => `${k}:${typeof w[k]}`).join(', '));
console.log('mnsv2:', typeof w.mnsv2, '| mns:', typeof w.mns);
if (typeof w.mnsv2 === 'function') {
  const out = w.mnsv2('/api/sns/web/v1/homefeed{}', 'u1', 'p1');
  console.log('mnsv2 out:', String(out).slice(0, 60), 'len', String(out).length);
}
