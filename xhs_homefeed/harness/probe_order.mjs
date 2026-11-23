// 实验：181 payload 是否依赖"前序脚本"定义的随机名全局？
// 依次在同一 realm 里执行候选前序脚本，再跑 181，检查 fbejkbakrbadskfe / mnsv2。
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEnv } from './env/patch_env.mjs';
import { seedStorage, FULL_FEATURES } from './autopatch.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const NAME = 'fbejkbakrbadskfe';

const pre = (process.argv[2] || 'sec_scripting.js').split(',');
const env = createEnv({ features: FULL_FEATURES });
const { win, ctx } = env;
seedStorage(win);

const run = (label, file) => {
  const p = path.isAbsolute(file) ? file : path.join(HERE, '..', 'samples', 'sdk', file);
  let src;
  try { src = readFileSync(p, 'utf8'); } catch (e) { console.log(label, 'read fail', e.message); return; }
  // 有些样本是 JSON 包装的
  if (src.startsWith('{') && src.includes('"data"')) {
    try { src = JSON.parse(src).data.data; } catch {}
  }
  try {
    new vm.Script(src, { filename: `https://as.xiaohongshu.com/${file}` }).runInContext(ctx, { timeout: 20000 });
    console.log(`[${label}] ok`);
  } catch (e) {
    console.log(`[${label}] ERR ${e?.name}: ${String(e?.message).slice(0, 160)}`);
  }
  const fns = Object.getOwnPropertyNames(win).filter((k) => { try { return typeof win[k] === 'function'; } catch { return false; } });
  console.log(`  window fns=${fns.length}`, 'mnsv2=', typeof win.mnsv2, 'name17=', typeof win[NAME]);
  const odd = fns.filter((k) => /^[a-z]{12,}$|^_[A-Za-z]{6,}$/.test(k));
  if (odd.length) console.log('  odd names:', odd.slice(0, 20).join(','));
};

for (const f of pre) if (f) run('pre:' + f, f);
run('payload181', 'sec_scripting_resp_181.js');
console.log('final: mnsv2=', typeof win.mnsv2, '_webmsxyw=', typeof win._webmsxyw, 'canary=', typeof win[NAME]);
try { win.close(); } catch {}
process.exit(0);
