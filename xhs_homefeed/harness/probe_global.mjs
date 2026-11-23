// 实验：`self.fbejkbakrbadskfe` 到底是不是外部依赖？
// ① 用访问器探针记录 SDK 是否自己写入这个全局；② 给桩函数看执行能推进到哪。
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEnv } from './env/patch_env.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const NAME = process.argv[2] || 'fbejkbakrbadskfe';
const mode = process.argv[3] || 'accessor'; // accessor | stub-fn | stub-obj

const env = createEnv({ features: ['native', 'navigator', 'geometry', 'document', 'perf', 'apis', 'canvas', 'crypto', 'storage', 'errorStack'] });
const { win, ctx } = env;
const log = [];
let store;

if (mode === 'accessor' || mode === 'stub-fn') {
  Object.defineProperty(win, NAME, {
    configurable: true,
    get() { log.push(['get', typeof store]); return store; },
    set(v) { log.push(['set', typeof v, String(v).slice(0, 80)]); store = v; },
  });
}
if (mode === 'stub-fn') {
  store = function (...args) {
    log.push(['call-stub', JSON.stringify(args.map(String)).slice(0, 120), this === win ? 'this=window' : 'this=other']);
    return undefined;
  };
}
if (mode === 'stub-obj') {
  win[NAME] = {};
}

const src = readFileSync(path.join(HERE, 'sdk_runtime.js'), 'utf8');
let err = null;
try {
  new vm.Script(src, { filename: 'https://as.xiaohongshu.com/api/sec/v1/scripting?stub=1' }).runInContext(ctx, { timeout: 30000 });
} catch (e) { err = { name: e?.name, message: String(e?.message || e).slice(0, 300) }; }

console.log('mode=', mode, 'name=', NAME);
console.log('accessor events:', JSON.stringify(log.slice(0, 20), null, 0));
console.log('error:', err ? `${err.name}: ${err.message}` : 'none');
console.log('_webmsxyw:', typeof win._webmsxyw);
console.log('counters:', JSON.stringify(env.stats.counters));
