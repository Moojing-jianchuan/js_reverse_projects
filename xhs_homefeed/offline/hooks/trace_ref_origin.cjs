// offline/hooks/trace_ref_origin.cjs
// 追 ref 的创建点：包装 _ace_ec373 + 在 dispatch 循环里记录 __PC/__CODE
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');
const { JSDOM, VirtualConsole } = require(path.join(ROOT, 'nodecheck', 'node_modules', 'jsdom'));

let src = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'sdk', 'scripting_mnsv2.json'), 'utf8')).data.data;

// A) dispatch loop 里记录当前 pc / 当前 code 数组
const LOOP_NEEDLE = 'var _ace_67a5 = _ace_1cb5c[_ace_b0741];';
if (!src.includes(LOOP_NEEDLE)) throw new Error('loop needle');
src = src.replace(
  LOOP_NEEDLE,
  'var _ace_67a5 = _ace_1cb5c[_ace_b0741];try{__PC=_ace_b0741;__CODE=_ace_1cb5c;}catch(e){}'
);

// B) 包装 _ace_ec373，给每个 descriptor 挂创建点
const T_ANCHOR = 'var _ace_2c26d = function';
src = src.replace(
  T_ANCHOR,
  `var __orig373 = _ace_ec373;
   _ace_ec373 = function (a, b, c, d) {
     var o = __orig373(a, b, c, d);
     try { o.__mk = { pc: __PC, isMain: (__CODE === _ace_a0ebc), row: (__CODE && __CODE[__PC] ? __CODE[__PC].slice() : null) }; } catch (e) {}
     return o;
   };
   ` + T_ANCHOR
);

// C) CALL 失败点：打印 ref 及其创建点，且记录全部 CALL 目标名
src = src.replace(
  'var func = _ace_2c26d(ref);_ace_403bb(func.apply(',
  `var func = _ace_2c26d(ref);
   try {
     var __k = (ref && typeof ref._ace_79887 === "number") ? _ace_c4b6.d[ref._ace_79887] : (ref ? ref._ace_79887 : null);
     __ALLCALLS.push({ pc: p4, isMain: (__CODE === _ace_a0ebc), row: (__CODE && __CODE[__PC] ? __CODE[__PC].slice() : null),
        key: (typeof __k === "string" ? __k : String(__k)), ownerWin: ref && (ref._ace_72e9 === _ace_63d00),
        ok: typeof func === "function", argc: argc });
     if (typeof func !== "function") {
       __FAIL.push({ pc: p4, refKey: ref ? ref._ace_79887 : null, refFlag: ref ? ref._ace_0d6ab : null,
          refOwnerIsWin: ref ? (ref._ace_72e9 === _ace_63d00) : null, argc: argc,
          refMk: ref ? ref.__mk : null, stackLen: _ace_51303.length,
          poolOfKey: (ref && typeof ref._ace_79887 === "number") ? _ace_c4b6.d[ref._ace_79887] : null });
     }
   } catch (e) {}
   _ace_403bb(func.apply(`
);

const vc = new VirtualConsole(); vc.on('jsdomError', () => {});
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'https://www.xiaohongshu.com/explore', pretendToBeVisual: true, runScripts: 'outside-only', virtualConsole: vc,
});
const w = dom.window;
for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
  const o = w.Node.prototype[m];
  w.Node.prototype[m] = function (...a) { try { return o.apply(this, a); } catch (e) { return a[1] || a[0] || null; } };
}
w.__FAIL = []; w.__ALLCALLS = []; w.__PC = -1; w.__CODE = null;

let err = null;
try { w.eval(`(function(){ ${src} })();`); } catch (e) { err = String(e && e.message).slice(0, 300); }

const out = { thrown: err, fail: w.__FAIL, calls: w.__ALLCALLS.slice(0, 60), callCount: w.__ALLCALLS.length };
fs.writeFileSync(path.join(__dirname, 'trace_origin.json'), JSON.stringify(out, null, 2), 'utf8');
console.log(JSON.stringify(out, null, 2));
