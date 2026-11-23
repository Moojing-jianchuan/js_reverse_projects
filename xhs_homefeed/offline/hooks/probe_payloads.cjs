// offline/hooks/probe_payloads.cjs
// 通用（前缀/字段名随机化适配）：对每个 JSVMP payload 记录
//   - CALL 目标名（owner === window 的那个 string 字段）
//   - 取不到函数的目标（真正的宿主钩子缺口）
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');
const { JSDOM, VirtualConsole } = require(path.join(ROOT, 'nodecheck', 'node_modules', 'jsdom'));

const files = process.argv.slice(2);
const TARGETS = files.length ? files
  : ['scripting_mnsv2', 'scripting_sign', 'scripting_mns', 'scripting_sdt', 'scripting_fingerprint'];

function prep(src) {
  const re = /var func = (\w+)\(ref\);/g;
  if (!re.test(src)) return src;
  return src.replace(re, (m, f) => m + `
   try { var __row = (p6 && p6[p4]) ? p6[p4] : null; var __op = __row ? __row[0] : -1;
     var __vals = {}; for (var __q in ref) __vals[__q] = ref[__q];
     var __ownerK = null, __keyV = null, __flagK = null;
     for (var __q in __vals) { if (__vals[__q] === __G) __ownerK = __q; }
     for (var __q in __vals) { if (__q === __ownerK) continue; if (typeof __vals[__q] === "string") __keyV = __vals[__q]; }
     for (var __q in __vals) { if (__q !== __ownerK && (__vals[__q] === true || __vals[__q] === false || __vals[__q] === 1 || __vals[__q] === 0)) __flagK = __q + "=" + __vals[__q]; }
     var __ok = (typeof func === "function");
     __ALLCALLS.push({ op: __op, row: __row, key: (__keyV === null ? "<nonstring>" : __keyV), ownerWin: !!__ownerK, ok: __ok, argc: argc });
     if (!__ok) __FAIL.push({ op: __op, row: __row, key: __keyV, ownerWin: !!__ownerK, flag: __flagK, argc: argc,
        fields: Object.keys(__vals).map(function (q) { return q + ":" + (typeof __vals[q]); }).join(",") });
   } catch (e) { __ALLCALLS.push({ op: -1, key: "<logerr:" + String(e).slice(0, 60) + ">", ownerWin: false, ok: false, argc: -1 }); }`);
}

const results = [];
for (const name of TARGETS) {
  const p = path.join(ROOT, 'samples', 'sdk', name + '.json');
  const src = JSON.parse(fs.readFileSync(p, 'utf8')).data.data;
  const vc = new VirtualConsole(); vc.on('jsdomError', () => {});
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://www.xiaohongshu.com/explore', pretendToBeVisual: true, runScripts: 'outside-only', virtualConsole: vc,
  });
  const w = dom.window;
  for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
    const o = w.Node.prototype[m];
    w.Node.prototype[m] = function (...a) { try { return o.apply(this, a); } catch (e) { return a[1] || a[0] || null; } };
  }
  w.__ALLCALLS = []; w.__FAIL = []; w.__G = undefined;
  let err = null;
  try {
    const patched = prep(src).replace(/(\w+)\(\)\(window,/, '$1()(__G = window,');
    w.eval(patched);
  } catch (e) { err = String(e && e.message).slice(0, 160); }
  results.push({
    name, thrown: err,
    fail: w.__FAIL.slice(0, 3),
    callCount: w.__ALLCALLS.length,
    okCount: w.__ALLCALLS.filter(c => c.ok).length,
    keys: [...new Set(w.__ALLCALLS.map(c => c.key))].slice(0, 40),
  });
}
fs.writeFileSync(path.join(__dirname, 'payload_probe.json'), JSON.stringify(results, null, 2), 'utf8');
for (const r of results) {
  console.log('====', r.name, '| thrown:', r.thrown, '| calls:', r.callCount, '| ok:', r.okCount);
  console.log('   fail:', JSON.stringify(r.fail));
  console.log('   keys:', JSON.stringify(r.keys));
}
