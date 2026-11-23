// 链路 F：自动逐级补齐缺口。
// 反复执行（带诊断的 sdk_debug_throw.js），每次抓到"缺失的全局函数名"，加一条桩，重跑，
// 直到 payload 跑完或无法再推进。最后用 **原始 sdk_runtime.js + 相同桩集** 复验。
import vm from 'node:vm';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEnv } from './env/patch_env.mjs';
import { buildDebug } from './debug_probe.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'out');
mkdirSync(OUT, { recursive: true });

export const FULL_FEATURES = ['native', 'navigator', 'geometry', 'document', 'perf', 'apis', 'canvas', 'crypto', 'storage', 'errorStack'];

// 页面侧预置的存储/环境（来自真实抓包环境说明）
export const SEED = {
  localStorage: {
    webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}',
    b1b1: '1',
    b1: '1',
    p1: '6',
    dsllt: '1795369732000',
    websectiga: '6169c1e84f393779a5f7de7303038f3b47a78e47be716e7bec57ccce17d45f99',
    sec_poison_id: '<SEC_POISON_ID>',
  },
};

export function seedStorage(win) {
  try {
    for (const [k, v] of Object.entries(SEED.localStorage)) win.localStorage.setItem(k, v);
  } catch {}
}

export function installStubs(win, stubs) {
  const missing = [];
  for (const [name, body] of Object.entries(stubs)) {
    if (name in win && typeof win[name] === 'function') continue;
    try {
      win[name] = new win.Function(body);
    } catch (e) { missing.push(name + ':' + e.message); }
  }
  return missing;
}

const DEFAULT_STUB = 'return undefined;';

export function runOnce({ source, stubs = {}, features = FULL_FEATURES, filename = 'https://as.xiaohongshu.com/api/sec/v1/scripting?auto=1' }) {
  const env = createEnv({ features });
  seedStorage(env.win);
  const missing = installStubs(env.win, stubs);
  let error = null;
  try {
    new vm.Script(source, { filename }).runInContext(env.ctx, { timeout: 30000 });
  } catch (e) {
    error = { name: e?.name, message: String(e?.message || e).slice(0, 400), stack: String(e?.stack || '').split('\n').slice(0, 10).map((l) => (l.length > 200 ? l.slice(0, 200) + '…' : l)).join('\n') };
  }
  return { env, win: env.win, error, missing, addedGlobals: Object.getOwnPropertyNames(env.win), stats: env.stats };
}

export function ladder({ maxRounds = 40, verbose = true } = {}) {
  const debugPath = buildDebug({ mode: 'throw' });
  const debugSrc = readFileSync(debugPath, 'utf8');
  const stubs = {};
  const history = [];
  let lastErr = null;

  for (let round = 1; round <= maxRounds; round++) {
    const r = runOnce({ source: debugSrc, stubs, filename: 'https://as.xiaohongshu.com/api/sec/v1/scripting?auto=1' });
    const msg = r.error?.message || null;
    const m = msg && msg.match(/APPLY_FAIL[^|]*key=([^\s|]+)/);
    const key = m ? m[1] : null;
    history.push({ round, key, error: msg, stubCount: Object.keys(stubs).length });
    if (verbose) console.log(`[round ${round}] stubs=${Object.keys(stubs).length} key=${key || '-'} err=${(msg || 'none').slice(0, 140)}`);
    if (!msg) { lastErr = null; break; }
    lastErr = msg;
    if (!key || key in stubs) break;
    stubs[key] = DEFAULT_STUB;
  }

  // 用原始 payload + 桩集复验
  const pristine = readFileSync(path.join(HERE, 'sdk_runtime.js'), 'utf8');
  const finalRun = runOnce({ source: pristine, stubs, filename: 'https://as.xiaohongshu.com/api/sec/v1/scripting?platform=pc&build=6.62.0' });
  const win = finalRun.win;
  const probe = {
    mnsv2: typeof win.mnsv2,
    _webmsxyw: typeof win._webmsxyw,
    stubs,
    history,
    finalError: finalRun.error,
    addedFn: Object.getOwnPropertyNames(win)
      .filter((k) => { try { return typeof win[k] === 'function' && !/^(setTimeout|clearTimeout|setInterval|clearInterval|fetch|getComputedStyle)$/.test(k); } catch { return false; } }),
  };

  writeFileSync(path.join(OUT, 'ladder.json'), JSON.stringify({ probe, history }, null, 2), 'utf8');
  return { ...probe, win, env: finalRun.env };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = ladder();
  console.log('\n=== 复验（原始 payload）===');
  console.log('typeof window.mnsv2:', r.mnsv2);
  console.log('typeof window._webmsxyw:', r._webmsxyw);
  console.log('stubs:', JSON.stringify(r.stubs));
  if (r.finalError) { console.log('final error:', r.finalError.name, r.finalError.message); console.log(r.finalError.stack); }
  try {
    if (typeof r.win.mnsv2 === 'function') {
      const out = r.win.mnsv2('/api/sns/web/v1/homefeed{}', 'u1', 'p1');
      console.log('mnsv2 样本输出:', String(out).slice(0, 120), 'len=', String(out).length);
    }
  } catch (e) {
    console.log('mnsv2 调用失败:', e.name, String(e.message).slice(0, 200));
  }
}
