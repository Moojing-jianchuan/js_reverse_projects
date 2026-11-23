// 自动补缺口 v2：用"万能桩"（Proxy 函数）+ catch 诊断包，逐轮把缺失的全局补上。
// 记录每轮缺口与报错，最后用 **原始 payload** 复验 window.mnsv2。
import vm from 'node:vm';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEnv } from './env/patch_env.mjs';
import { buildDebug } from './debug_probe.mjs';
import { seedStorage, FULL_FEATURES } from './autopatch.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'out');
mkdirSync(OUT, { recursive: true });

// 在 realm 内构造"万能桩"：可调用、任意属性返回自身、toString 伪装原生
const UNIVERSAL = `(function(){
  var t = new Function('return undefined;');
  var P = new Proxy(t, {
    get: function (o, k) {
      if (k === 'toString') return function () { return 'function () { [native code] }'; };
      if (k === Symbol.toPrimitive) return function () { return ''; };
      if (k === 'length') return 0;
      if (k === 'name') return '';
      return P;
    },
    apply: function () { return undefined; },
    construct: function () { return {}; }
  });
  return P;
})()`;

function installUniversal(win, names) {
  for (const n of names) {
    try { win[n] = vm.runInContext(UNIVERSAL, win.__ctx || win); } catch (e) {
      try { Object.defineProperty(win, n, { value: vm.runInContext(UNIVERSAL, win.__ctx), configurable: true, writable: true }); } catch {}
    }
  }
}

export function runWithStubs(source, stubNames, { features = FULL_FEATURES, filename }) {
  const env = createEnv({ features });
  const { win, ctx } = env;
  seedStorage(win);
  win.__ctx = ctx;
  const U = vm.runInContext(UNIVERSAL, ctx);
  for (const n of stubNames) {
    try { win[n] = U; } catch (e) {
      try { Object.defineProperty(win, n, { value: U, configurable: true, writable: true }); } catch {}
    }
  }
  let error = null;
  try {
    new vm.Script(source, { filename }).runInContext(ctx, { timeout: 30000 });
  } catch (e) {
    error = { name: e?.name, message: String(e?.message || e).slice(0, 300) };
  }
  let errs = [];
  try { errs = vm.runInContext('globalThis.__errs || []', ctx) || []; } catch {}
  return { win, ctx, error, errs, env };
}

export function ladder2({ maxRounds = 25, verbose = true } = {}) {
  const debugSrc = readFileSync(buildDebug({ mode: 'catch' }), 'utf8');
  const stubs = new Set();
  const history = [];
  for (let round = 1; round <= maxRounds; round++) {
    const r = runWithStubs(debugSrc, [...stubs], { filename: 'https://as.xiaohongshu.com/api/sec/v1/scripting?l2=1' });
    const newKeys = [];
    for (const e of r.errs) {
      const k = String(e.key || '');
      if (!k || k === 'undefined' || /^(call|apply|bind|push|join|split|slice|concat|charCodeAt|fromCharCode|keys|hasOwnProperty|toString)$/.test(k)) continue;
      if (!stubs.has(k)) newKeys.push(k);
    }
    history.push({ round, stubs: stubs.size, error: r.error?.message || null, errs: r.errs.length, newKeys, detail: r.errs.slice(0, 4) });
    if (verbose) console.log(`[r${round}] stubs=${stubs.size} errs=${r.errs.length} new=${JSON.stringify(newKeys)} err=${(r.error?.message || 'none').slice(0, 110)}`);
    if (!r.error) { history[history.length - 1].ok = true; break; }
    if (!newKeys.length) break;
    for (const k of newKeys) stubs.add(k);
  }

  // 原始 payload 复验
  const pristine = readFileSync(path.join(HERE, 'sdk_runtime.js'), 'utf8');
  const fin = runWithStubs(pristine, [...stubs], { filename: 'https://as.xiaohongshu.com/api/sec/v1/scripting?platform=pc&build=6.62.0' });
  const win = fin.win;
  const result = {
    stubs: [...stubs],
    history,
    finalError: fin.error,
    mnsv2: typeof win.mnsv2,
    webmsxyw: typeof win._webmsxyw,
    canaryNames: Object.getOwnPropertyNames(win).filter((k) => /^[a-z]{12,}$/.test(k)),
  };
  writeFileSync(path.join(OUT, 'ladder2.json'), JSON.stringify(result, null, 2), 'utf8');
  return { ...result, win, ctx: fin.ctx, env: fin.env };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = ladder2();
  console.log('\n=== 复验 ===');
  console.log('mnsv2:', r.mnsv2, ' _webmsxyw:', r.webmsxyw);
  console.log('stubs:', JSON.stringify(r.stubs));
  console.log('final error:', r.finalError ? `${r.finalError.name}: ${r.finalError.message}` : 'none');
  if (typeof r.win.mnsv2 === 'function') {
    try {
      const o = r.win.mnsv2('/api/sns/web/v1/homefeed{}', 'u1', 'p1');
      console.log('mnsv2 sample:', String(o).slice(0, 100), 'len=', String(o).length);
    } catch (e) { console.log('mnsv2 call err', e.message); }
  }
  try { r.win.close(); } catch {}
  process.exit(0);
}
