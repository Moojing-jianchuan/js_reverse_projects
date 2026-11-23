// 实验：payload 是否用 Object.defineProperty 注册 window.*（mnsv2 等）？
// 若注册被静默吞掉，这里能看到目标名与失败原因。
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEnv } from './env/patch_env.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FEATURES = ['native', 'navigator', 'geometry', 'document', 'perf', 'apis', 'canvas', 'crypto', 'storage', 'errorStack', 'shims'];
const SEED = {
  webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}',
  b1b1: '1', b1: '1', p1: '6', dsllt: '1795369732000',
  websectiga: '6169c1e84f393779a5f7de7303038f3b47a78e47be716e7bec57ccce17d45f99',
  sec_poison_id: '<SEC_POISON_ID>',
};

const env = createEnv({ features: FEATURES });
const { win, ctx } = env;
for (const [k, v] of Object.entries(SEED)) { try { win.localStorage.setItem(k, v); } catch {} }
win.console = { log: () => {}, error: () => {}, warn: () => {}, info: () => {}, debug: () => {} };

// 记录 defineProperty / defineProperties / 赋值
const logs = [];
const origDP = win.Object.defineProperty;
win.Object.defineProperty = function defineProperty(target, prop, desc) {
  try {
    const isWin = target === win;
    const before = isWin ? Object.prototype.hasOwnProperty.call(win, prop) : null;
    const r = origDP.call(win.Object, target, prop, desc);
    if (isWin) logs.push({ kind: 'define', prop: String(prop), descKeys: desc ? Object.keys(desc).join('/') : null, valueType: typeof desc?.value, had: before, ok: true });
    return r;
  } catch (e) {
    if (target === win) logs.push({ kind: 'define', prop: String(prop), descKeys: desc ? Object.keys(desc).join('/') : null, ok: false, err: String(e.message).slice(0, 120) });
    throw e;
  }
};
const origDPS = win.Object.defineProperties;
win.Object.defineProperties = function defineProperties(target, props) {
  if (target === win && props) logs.push({ kind: 'defines', props: Object.keys(props).join(',') });
  return origDPS.call(win.Object, target, props);
};

const src = readFileSync(path.join(HERE, 'sdk_runtime.js'), 'utf8');
let err = null;
try { new vm.Script(src, { filename: 'https://as.xiaohongshu.com/api/sec/v1/scripting?dp=1' }).runInContext(ctx, { timeout: 30000 }); }
catch (e) { err = `${e.name}: ${String(e.message).slice(0, 160)}`; }

console.log('err:', err || 'none', '| mnsv2=', typeof win.mnsv2, '_webmsxyw=', typeof win._webmsxyw);
console.log('defineProperty/Properties 记录:', logs.length);
for (const l of logs.slice(0, 30)) console.log('  ', JSON.stringify(l));
try { win.close(); } catch {}
process.exit(0);
