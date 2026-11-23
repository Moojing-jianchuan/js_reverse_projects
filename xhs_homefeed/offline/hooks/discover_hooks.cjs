// offline/hooks/discover_hooks.cjs
// 迭代发现：JSVMP 需要哪些宿主全局函数。
// 每轮跑一次 payload；一旦 CALL 的目标不是函数，就记录 (名字, argc, owner)，
// 装上 permissive stub 后重跑，直到不再出现“全局缺失”。
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');
const { JSDOM, VirtualConsole } = require(path.join(ROOT, 'nodecheck', 'node_modules', 'jsdom'));

const PAYLOADS = process.argv.slice(2);
const TARGETS = PAYLOADS.length ? PAYLOADS : ['scripting_mnsv2', 'scripting_sign', 'scripting_mns', 'scripting_sdt', 'scripting_fingerprint'];

function makePermissive(label, log) {
  const handler = {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => '';
      if (k === 'then') return undefined;
      if (k === 'toString') return () => '[' + label + ']';
      if (k === 'length') return 0;
      return makePermissive(label + '.' + String(k), log);
    },
    apply(t, thisArg, args) {
      log.push({ kind: 'apply', path: label, argc: args.length, argTypes: args.map(a => typeof a) });
      return makePermissive(label + '()', log);
    },
    construct(t, args) { return makePermissive(label + '#new', log); },
  };
  return new Proxy(function () {}, handler);
}

function runOnce(payloadName, stubs, callLog) {
  const src = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'sdk', payloadName + '.json'), 'utf8')).data.data;
  const vc = new VirtualConsole(); vc.on('jsdomError', () => {});
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://www.xiaohongshu.com/explore', pretendToBeVisual: true, runScripts: 'outside-only', virtualConsole: vc,
  });
  const w = dom.window;
  for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
    const o = w.Node.prototype[m];
    w.Node.prototype[m] = function (...a) { try { return o.apply(this, a); } catch (e) { return a[1] || a[0] || null; } };
  }
  for (const [name] of stubs) {
    w[name] = function (...args) {
      callLog.push({ hook: name, argc: args.length, argTypes: args.map(a => typeof a) });
      return makePermissive(name, callLog);
    };
  }

  // 注入失败记录
  const re = /var func = (\w+)\(ref\);/g;
  let t = src;
  if (re.test(t)) {
    t = t.replace(re, (m, f) => m + `
   try { var __vals = {}; for (var __q in ref) __vals[__q] = ref[__q];
     var __ownerWin = false, __keyV = null, __flag = null;
     for (var __q in __vals) { if (__vals[__q] === __G) __ownerWin = true; }
     for (var __q in __vals) { if (typeof __vals[__q] === "string") __keyV = __vals[__q]; }
     for (var __q in __vals) { if (__vals[__q] === 1 || __vals[__q] === 0) __flag = __vals[__q]; }
     if (typeof func !== "function") window.__MISS.push({ key: __keyV, ownerWin: __ownerWin, argc: argc, flag: __flag,
        row: (p6 && p6[p4]) ? p6[p4].slice() : null });
   } catch (e) {}`);
  }
  t = t.replace(/(\w+)\(\)\(window,/, '$1()(__G = window,');
  w.__MISS = [];
  let err = null;
  try { w.eval(t); } catch (e) { err = String(e && e.message).slice(0, 140); }
  return { err, miss: w.__MISS.slice(0, 4), globals: Object.keys(w).filter(k => /^[a-z]{10,20}$/.test(k)) };
}

const report = [];
const callLog = [];
for (const p of TARGETS) {
  const stubs = [];
  const seen = new Set();
  let last = null;
  for (let round = 0; round < 16; round++) {
    const r = runOnce(p, stubs, callLog);
    last = r;
    const id = m => (m.key ? 'k:' + m.key : 'x:' + JSON.stringify(m.row) + ':' + m.argc);
    const nx = r.miss.find(m => !seen.has(id(m)));
    if (!nx) break;
    seen.add(id(nx));
    if (!nx.key) { report.push({ payload: p, round, discovered: nx, note: 'no string key (non-global target)' }); break; }
    stubs.push([nx.key, { ownerWin: nx.ownerWin, argc: nx.argc, row: nx.row, round }]);
    report.push({ payload: p, round, discovered: nx });
  }
  report.push({ payload: p, final: { err: last && last.err, missingLeft: last && last.miss.length, stubs: stubs.map(s => s[0]), globals: last && last.globals } });
}

fs.writeFileSync(path.join(__dirname, 'discovered_hooks.json'), JSON.stringify({ report, callLog }, null, 2), 'utf8');
for (const r of report) {
  if (r.discovered) console.log(`[${r.payload}] round ${r.round}: MISSING global "${r.discovered.key}" argc=${r.discovered.argc} ownerWin=${r.discovered.ownerWin} row=${JSON.stringify(r.discovered.row)}`);
  else console.log(`[${r.payload}] FINAL err=${JSON.stringify(r.final && r.final.err)} stubs=${JSON.stringify(r.final && r.final.stubs)} missingLeft=${r.final && r.final.missingLeft}`);
}
