// 一次性诊断：父代理 signer/mns_code.js 在补环境 jsdom 里能否直接出值。
// 只读对方文件，不修改；产物写 harness/out/mns_code_probe.json
import vm from 'node:vm';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEnv } from './env/patch_env.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CAND = path.join(HERE, '..', 'signer', 'mns_code.js');
const FEATURES = ['native', 'navigator', 'geometry', 'document', 'perf', 'apis', 'canvas', 'crypto', 'storage', 'errorStack'];
const SEED = {
  webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}',
  b1b1: '1', b1: '1', p1: '6', dsllt: '1795369732000',
  websectiga: '6169c1e84f393779a5f7de7303038f3b47a78e47be716e7bec57ccce17d45f99',
  sec_poison_id: '<SEC_POISON_ID>',
};

const env = createEnv({ features: FEATURES });
const { win, ctx } = env;
for (const [k, v] of Object.entries(SEED)) { try { win.localStorage.setItem(k, v); } catch {} }
// DOM 宽容 shim：对方代码在 removeChild/appendChild 上被 jsdom 的严格校验打断
const nodeProto = win.Node && win.Node.prototype;
const domCounters = {};
if (nodeProto) {
  for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
    const orig = nodeProto[m];
    if (typeof orig !== 'function') continue;
    nodeProto[m] = function (...args) {
      try { return orig.apply(this, args); } catch (e) {
        domCounters[m] = (domCounters[m] || 0) + 1;
        return args[0] ?? null;
      }
    };
  }
}
const src = readFileSync(CAND, 'utf8');
const out = { file: 'signer/mns_code.js', bytes: Buffer.byteLength(src), steps: [] };
let completion = null, err = null;
try {
  completion = new vm.Script(src, { filename: 'https://as.xiaohongshu.com/mns_code.js' }).runInContext(ctx, { timeout: 30000 });
  out.steps.push({ step: 'run', ok: true, completionType: typeof completion });
} catch (e) {
  err = `${e?.name}: ${String(e?.message || e).slice(0, 200)}`;
  out.steps.push({ step: 'run', ok: false, error: err });
}
out.completionType = typeof completion;
out.domShimHits = domCounters;
const probes = {};
for (const k of ['mnsv2', '_webmsxyw', 'window', 'mns']) {
  try { probes[k] = typeof win[k]; } catch { probes[k] = 'throw'; }
}
out.globals = probes;
if (typeof win.mnsv2 === 'function') {
  const crypto = await import('node:crypto');
  const md5 = (s) => crypto.createHash('md5').update(s, 'utf8').digest('hex');
  let bodyText = '';
  try {
    const sample = JSON.parse(readFileSync(path.join(HERE, '..', 'samples', 'homefeed_request_248.json'), 'utf8'));
    bodyText = sample.body;
  } catch {}
  const realSign = '/api/sns/web/v1/homefeed' + bodyText;
  const tries = [
    ['短样例-1', '/api/sns/web/v1/homefeed{}', 'u1', 'p1'],
    ['短样例-2 同样入参（确定性）', '/api/sns/web/v1/homefeed{}', 'u1', 'p1'],
    ['真实样本 md5', realSign, md5(realSign), md5('/api/sns/web/v1/homefeed')],
    ['时间敏感？换 x5', realSign, md5(realSign), 'p1'],
  ];
  out.mnsv2Calls = [];
  for (const [label, ...args] of tries) {
    try {
      const r = win.mnsv2(...args);
      out.mnsv2Calls.push({ label, args: args.map((a) => String(a).slice(0, 40)), ok: true, value: String(r), len: String(r).length, prefix: String(r).slice(0, 9) });
    } catch (e) {
      out.mnsv2Calls.push({ label, ok: false, error: `${e.name}: ${String(e.message).slice(0, 200)}` });
    }
  }
  out.deterministic = out.mnsv2Calls.length > 1 && out.mnsv2Calls[0].value === out.mnsv2Calls[1].value;
}
writeFileSync(path.join(HERE, 'out', 'mns_code_probe.json'), JSON.stringify(out, null, 2), 'utf8');
console.log(JSON.stringify(out, null, 1));
try { win.close(); } catch {}
process.exit(0);
