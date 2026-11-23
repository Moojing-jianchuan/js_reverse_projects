// Dump the VM call-site descriptor values and pull the payload's constant pool for lookup.
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'sdk', 'scripting_mnsv2.json'), 'utf8')).data.data;

const NEEDLE = 'var func = _ace_2c26d(ref);_ace_403bb(func.apply(';
const LOG = 'if(typeof func!=="function"){try{console.log("DESC "+JSON.stringify({'
  + 'a:(function(){try{return typeof ref._ace_45681+":"+String(ref._ace_45681).slice(0,40)}catch(e){return "?"}})(),'
  + 'b:(function(){try{return typeof ref._ace_72e9+":"+String(ref._ace_72e9).slice(0,40)}catch(e){return "?"}})(),'
  + 'c:(function(){try{return typeof ref._ace_79887+":"+String(ref._ace_79887).slice(0,40)}catch(e){return "?"}})(),'
  + 'd:(function(){try{return typeof ref._ace_0d6ab+":"+String(ref._ace_0d6ab).slice(0,40)}catch(e){return "?"}})()'
  + '})+" argTypes="+args.map(function(x){return typeof x}).join(","));}catch(e){}}';
const patched = raw.replace(NEEDLE, 'var func = _ace_2c26d(ref);' + LOG + '_ace_403bb(func.apply(');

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
const logs = [];
w.console.log = (...a) => { const s = a.map(String).join(' '); if (s.startsWith('DESC')) logs.push(s); };
try { w.eval(patched); } catch (e) { console.log('ERR', String(e.message).slice(0, 100)); }
console.log(logs.slice(0, 3).join('\n') || '(no DESC log)');

// static: pull the constant pool arrays from the tail
const tailIdx = raw.lastIndexOf('{"p":');
if (tailIdx > 0) {
  const tail = raw.slice(tailIdx, raw.lastIndexOf('})();') + 1);
  try {
    const obj = JSON.parse(tail);
    fs.writeFileSync(path.join(__dirname, 'consts_mnsv2.json'), JSON.stringify(obj, null, 1), 'utf8');
    console.log('consts: p=%d q=%d d=%d  -> consts_mnsv2.json', (obj.p || []).length, (obj.q || []).length, (obj.d || []).length);
    console.log('sample d[0..20]:', (obj.d || []).slice(0, 20).join(','));
  } catch (e) {
    console.log('tail parse ERR', String(e.message).slice(0, 80));
  }
} else {
  console.log('no constant pool found at tail');
}
