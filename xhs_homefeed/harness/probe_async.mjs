// 关键实验：mnsv2 是否在异步阶段（timer / 回调）注册？
// 同步执行后泵事件循环，再检查 window.mnsv2。
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEnv } from './env/patch_env.mjs';
import { seedStorage, FULL_FEATURES } from './autopatch.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const env = createEnv({ features: FULL_FEATURES });
const { win, ctx } = env;
seedStorage(win);
const logs = [];
win.console = { log: (...a) => logs.push(a.map(String).join(' ')), error: (...a) => logs.push('E:' + a.map(String).join(' ')), warn: (...a) => logs.push('W:' + a.map(String).join(' ')), info: (...a) => logs.push(a.map(String).join(' ')) };

const src = readFileSync(path.join(HERE, 'sdk_runtime.js'), 'utf8');
let err = null;
try { new vm.Script(src, { filename: 'https://as.xiaohongshu.com/api/sec/v1/scripting?async=1' }).runInContext(ctx, { timeout: 30000 }); }
catch (e) { err = `${e.name}: ${String(e.message).slice(0, 200)}`; }
console.log('sync done, err=', err || 'none', 'mnsv2=', typeof win.mnsv2);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const timers = vm.runInContext('({t: (globalThis.__t||0)})', ctx);

for (let i = 0; i < 12; i++) {
  await sleep(120);
  if (typeof win.mnsv2 === 'function') { console.log('mnsv2 appeared after', (i + 1) * 120, 'ms'); break; }
}
console.log('after pump: mnsv2=', typeof win.mnsv2, '_webmsxyw=', typeof win._webmsxyw);
const fns = Object.getOwnPropertyNames(win).filter((k) => { try { return typeof win[k] === 'function'; } catch { return false; } });
console.log('fnCount', fns.length);
console.log('logs:', logs.slice(0, 10));
try { win.close(); } catch {}
process.exit(0);
