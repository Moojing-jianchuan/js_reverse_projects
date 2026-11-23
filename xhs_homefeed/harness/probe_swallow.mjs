// 容错 VM 试验：把 apply/construct 目标异常吞掉（只在本地诊断副本上），看能否推进到 mnsv2。
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEnv } from './env/patch_env.mjs';
import { buildDebug } from './debug_probe.mjs';
import { seedStorage, FULL_FEATURES } from './autopatch.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const mode = process.argv[2] || 'swallow';
const p = buildDebug({ mode });
const src = readFileSync(p, 'utf8');
const env = createEnv({ features: FULL_FEATURES });
const { win, ctx } = env;
seedStorage(win);
const logs = [];
win.console = { log: (...a) => logs.push(a.map(String).join(' ')), error: (...a) => logs.push(a.map(String).join(' ')), warn: (...a) => logs.push(a.map(String).join(' ')), info: (...a) => logs.push(a.map(String).join(' ')), debug: (...a) => logs.push(a.map(String).join(' ')) };
// 追踪 bind：谁把 Function.prototype.call 绑定成了 "bound call"
const origBind = win.Function.prototype.bind;
win.Function.prototype.bind = function bind(thisArg, ...rest) {
  try {
    if (typeof this === 'function' && this.name === 'call' && typeof thisArg !== 'function') {
      const st = String(new Error().stack || '').split('\n').slice(1, 5).join(' | ');
      console.log('[bind-call-NONFN] thisArgType=' + typeof thisArg
        + ' ctor=' + (thisArg && thisArg.constructor && thisArg.constructor.name)
        + ' proto=' + (function () { try { const p = Object.getPrototypeOf(thisArg); return p === Function.prototype ? 'Function.prototype' : (p && p.constructor && p.constructor.name) || String(p); } catch (e) { return 'x'; } })()
        + ' keys=' + (function () { try { return Object.getOwnPropertyNames(thisArg).slice(0, 10).join('/'); } catch (e) { return 'x'; } })()
        + ' src=' + String(thisArg).slice(0, 100)
        + ' stack=' + st.slice(0, 300));
    }
  } catch {}
  return origBind.call(this, thisArg, ...rest);
};
let err = null;
try {
  new vm.Script(src, { filename: 'https://as.xiaohongshu.com/api/sec/v1/scripting?swallow=1' }).runInContext(ctx, { timeout: 30000 });
} catch (e) { err = { name: e?.name, message: String(e?.message || e).slice(0, 300) }; }
let errs = [], binds = [];
try { errs = vm.runInContext('globalThis.__errs || []', ctx) || []; } catch {}
try { binds = vm.runInContext('globalThis.__binds || []', ctx) || []; } catch {}
console.log('mode', mode, 'error:', err ? `${err.name}: ${err.message}` : 'none', 'errs:', errs.length);
for (const e of errs.slice(0, 12)) console.log('  ERR', JSON.stringify(e));
console.log('BINDS:', binds.length);
for (const b of binds.slice(-14)) console.log('  bind', JSON.stringify(b));
try {
  const gets = vm.runInContext('globalThis.__get || []', ctx) || [];
  const undef = [...new Set(gets.filter((g) => String(g).endsWith('|undefined')))];
  const all = [...new Set(gets)];
  console.log('WINDOW GETS total=', all.length, 'undefined=', undef.length);
  console.log('  undefined reads:', undef.join(', '));
  console.log('  all reads:', all.slice(0, 60).join(', '));
} catch (e) { console.log('get dump fail', e.message); }
const fns = Object.getOwnPropertyNames(win).filter((k) => { try { return typeof win[k] === 'function'; } catch { return false; } });
console.log('mnsv2:', typeof win.mnsv2, '_webmsxyw:', typeof win._webmsxyw, 'fnCount:', fns.length);
const interesting = fns.filter((k) => /^[a-z]{8,}$|^_[A-Za-z0-9]{6,}$|^[A-Za-z]{6,}$/.test(k) && !['addEventListener','removeEventListener','dispatchEvent','getComputedStyle','requestAnimationFrame','postMessage','structuredClone','queueMicrotask'].includes(k));
console.log('interesting fns:', interesting.slice(0, 40).join(','));
if (typeof win.mnsv2 === 'function') {
  try {
    const out = win.mnsv2('/api/sns/web/v1/homefeed{}', 'u1', 'p1');
    console.log('mnsv2 out:', String(out).slice(0, 120), 'len=', String(out).length);
  } catch (e) { console.log('mnsv2 call err', e.message); }
}
try { win.close(); } catch {}
process.exit(0);
