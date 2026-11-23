// 组合实验：宽容 bind shim + 万能桩 覆盖缺失全局，跑原始 payload，看 mnsv2 是否出现。
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEnv } from './env/patch_env.mjs';
import { seedStorage } from './autopatch.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FEATURES = ['native', 'navigator', 'geometry', 'document', 'perf', 'apis', 'canvas', 'crypto', 'storage', 'errorStack', 'shims'];

const NAME = 'fbejkbakrbadskfe';
const env = createEnv({ features: FEATURES });
const { win, ctx } = env;
seedStorage(win);

// 万能桩（可调用、任意属性返回自身）
const U = vm.runInContext(`(function(){var t=new Function('return undefined;');var P=new Proxy(t,{get:function(o,k){if(k==='toString')return function(){return 'function () { [native code] }'};if(k===Symbol.toPrimitive)return function(){return ''};return P},apply:function(){return undefined},construct:function(){return {}}});return P})()`, ctx);
win[NAME] = U;

const src = readFileSync(path.join(HERE, 'sdk_runtime.js'), 'utf8');
let err = null;
try { new vm.Script(src, { filename: 'https://as.xiaohongshu.com/api/sec/v1/scripting?shim=1' }).runInContext(ctx, { timeout: 30000 }); }
catch (e) { err = `${e.name}: ${String(e.message).slice(0, 200)}`; }

console.log('err:', err || 'none');
console.log('counters:', JSON.stringify(env.stats.counters));
console.log('notes:', JSON.stringify(env.stats.notes).slice(0, 500));
const names = Object.getOwnPropertyNames(win).filter((k) => { try { return typeof win[k] === 'function'; } catch { return false; } });
console.log('mnsv2:', typeof win.mnsv2, '_webmsxyw:', typeof win._webmsxyw, 'fnCount:', names.length);
const interesting = names.filter((k) => /^_|^[a-z]{10,}$/.test(k) && !/^(_|get|set|on|handle|create|init|remove|add|dispatch|request|queue|post|structured|webkit)/.test(k) === false);
console.log('candidates:', names.filter((k) => /^[A-Za-z_$][\w$]{3,}$/.test(k)).slice(0, 30).join(','));
if (typeof win.mnsv2 === 'function') {
  try { const o = win.mnsv2('/api/sns/web/v1/homefeed{}', 'u1', 'p1'); console.log('mnsv2 out:', String(o).slice(0, 120), 'len', String(o).length); }
  catch (e) { console.log('mnsv2 call err:', e.message); }
}
try { win.close(); } catch {}
process.exit(0);
