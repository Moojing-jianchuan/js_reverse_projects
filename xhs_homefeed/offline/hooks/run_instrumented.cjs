// offline/hooks/run_instrumented.cjs
// 目的：把 mnsv2 JSVMP 的 CALL 指令(sp=24) 失败点钉死到 "指令序号 + ref 来源(kind,idx) + 常量池字面量"
// 只在本机跑，不联网、不开浏览器。
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const ROOT = path.resolve(__dirname, '..', '..');
const JSDOM_PATH = path.join(ROOT, 'nodecheck', 'node_modules', 'jsdom');
const { JSDOM, VirtualConsole } = require(JSDOM_PATH);

const srcRaw = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'sdk', 'scripting_mnsv2.json'), 'utf8')).data.data;

// --- 1) 给操作数种类表 _ace_30a6 的每个构造器打标，使 descriptor 自带 (kind, idx)
const A6 = 'var _ace_30a6 = [';
const pos = srcRaw.indexOf(A6);
if (pos < 0) throw new Error('kind table not found');
const e98 = srcRaw.indexOf('var _ace_e9844 =');
const tagger = `
for (var __kk = 0; __kk < _ace_30a6.length; __kk++) {
  (function (kk, fn) {
    if (typeof fn !== 'function') return;
    _ace_30a6[kk] = function (v) {
      var r = fn(v);
      try { r.__kind = kk; r.__idx = v; } catch (e) {}
      return r;
    };
  })(__kk, _ace_30a6[__kk]);
}
`;
let src = srcRaw.slice(0, e98) + tagger + srcRaw.slice(e98);

// --- 2) 把 CALL(sp=24) 与 NEW(sp=0) 的 throw 变成带完整证据的日志
const CALL_NEEDLE = 'var func = _ace_2c26d(ref);_ace_403bb(func.apply(';
const NEW_NEEDLE = 'args.unshift(null);_ace_403bb(new(Function.prototype.bind.apply(func, args))';
const D = '__D__'; // placeholder, patched below to real d

if (!src.includes(CALL_NEEDLE)) throw new Error('call needle missing');

src = src.replace(
  CALL_NEEDLE,
  `var func = _ace_2c26d(ref);
   if (typeof func !== "function") {
     try {
       var __row = _ace_a0ebc[p4] || [];
       __REC.push({
         site: "CALL(sp=24)",
         pc: p4,
         row: __row.slice(),
         argc: argc,
         refKind: ref && ref.__kind,
         refIdx: ref && ref.__idx,
         refOwnerIsWin: ref ? (ref._ace_72e9 === _ace_63d00) : null,
         refKey: ref ? ref._ace_79887 : null,
         refFlag: ref ? ref._ace_0d6ab : null,
         refBase: ref ? String(ref._ace_45681).slice(0, 60) : null,
         poolEntry: (ref && typeof ref._ace_79887 === "number") ? _ace_c4b6.d[ref._ace_79887] : null,
         poolType: (ref && typeof ref._ace_79887 === "number") ? typeof _ace_c4b6.d[ref._ace_79887] : null,
         stackLen: _ace_51303.length
       });
     } catch (e) { __REC.push({ site: "CALL(sp=24)", logErr: String(e) }); }
   }
   _ace_403bb(func.apply(`
);

src = src.replace(
  NEW_NEEDLE,
  `args.unshift(null);
   if (typeof func !== "function") {
     try { __REC.push({ site: "NEW(sp=0)", pc: p4, refKind: ref && ref.__kind, refIdx: ref && ref.__idx,
        poolEntry: (ref && typeof ref._ace_79887 === "number") ? _ace_c4b6.d[ref._ace_79887] : null }); } catch (e) {}
   }
   _ace_403bb(new(Function.prototype.bind.apply(func, args))`
);

// --- 3) 运行时
const vc = new VirtualConsole();
vc.on('jsdomError', () => {});
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'https://www.xiaohongshu.com/explore',
  pretendToBeVisual: true,
  runScripts: 'outside-only',
  virtualConsole: vc,
});
const w = dom.window;

// jsdom 里 Node.prototype 的几个方法在无真实布局时会抛，父代理已确认需软化
for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
  const o = w.Node.prototype[m];
  w.Node.prototype[m] = function (...a) {
    try { return o.apply(this, a); } catch (e) { return a[1] || a[0] || null; }
  };
}

const __REC = [];
w.__REC = __REC;

let err = null;
const wrapped = `(function(){ var __REC = window.__REC; ${src} })();`;
try {
  w.eval(wrapped);
} catch (e) {
  err = String(e && e.message).slice(0, 300);
}

const out = { thrown: err, records: __REC.slice(0, 20), recordCount: __REC.length };
fs.writeFileSync(path.join(__dirname, 'call_records.json'), JSON.stringify(out, null, 2), 'utf8');
console.log(JSON.stringify(out, null, 2));
