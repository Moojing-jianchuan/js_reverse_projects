// x3 签名服务（父代理 Python 侧调用）
// 用法：node signer/server.mjs
//   启动输出一行：{"ready":true,"mnsv2":true,"source":"mns_code.js","sample":{"prefix":"mns0201_","len":128}}
//   之后 stdin 每行：{"sign":"...","x5":"...","path":"..."}
//   stdout 每行：    {"x3":"mns0201_...","x5":"..."} 或 {"x3":null,"error":"<原因>"}
//
// x3 = window.mnsv2(sign, x5, md5hex(path))：
//   sign 由父代理拼好（path + body 文本）；缺 x5 时本进程用 md5(sign) 兜底
//   启动时按顺序尝试两个来源：
//     ① signer/mns_code.js  —— 从页面导出的 mns 实体（jsdom + DOM 宽容 shim 即可跑通）
//     ② harness/sdk_runtime.js —— sec_scripting_resp_181 的 JSVMP payload（当前需要页面接线，通常注册不出 mnsv2）
//   两者都拿不到 mnsv2 时明确返回 mnsv2_unavailable，绝不返回伪造值。
import vm from 'node:vm';
import readline from 'node:readline';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEnv, FIREFOX_UA } from '../harness/env/patch_env.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FEATURES = ['native', 'navigator', 'geometry', 'document', 'perf', 'apis', 'canvas', 'crypto', 'storage', 'errorStack'];
const CANARY = 'fbejkbakrbadskfe'; // 181 payload 里烘死的缺失全局名
const SEED = {
  webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}',
  b1b1: '1', b1: '1', p1: '6', dsllt: '1795369732000',
  websectiga: '6169c1e84f393779a5f7de7303038f3b47a78e47be716e7bec57ccce17d45f99',
  sec_poison_id: '<SEC_POISON_ID>',
};
const UNIVERSAL_STUB = `(function(){var t=new Function('return undefined;');var P=new Proxy(t,{get:function(o,k){if(k==='toString')return function(){return 'function () { [native code] }'};if(k===Symbol.toPrimitive)return function(){return ''};return P},apply:function(){return undefined},construct:function(){return {}}});return P})()`;
const md5hex = (s) => createHash('md5').update(String(s), 'utf8').digest('hex');

function makeRealm() {
  const env = createEnv({ features: FEATURES, ua: FIREFOX_UA });
  const { win, ctx } = env;
  for (const [k, v] of Object.entries(SEED)) { try { win.localStorage.setItem(k, v); } catch {} }
  win.console = { log: () => {}, error: () => {}, warn: () => {}, info: () => {}, debug: () => {} };
  // jsdom 对 DOM 层级比浏览器严格；页面导出的 mns 代码会因此中断，这里做宽容处理
  const nodeProto = win.Node && win.Node.prototype;
  if (nodeProto) {
    for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
      const orig = nodeProto[m];
      if (typeof orig !== 'function') continue;
      nodeProto[m] = function (...args) {
        try { return orig.apply(this, args); } catch (e) { return args[0] ?? null; }
      };
    }
  }
  return { win, ctx };
}

function bootFrom(file, { canary = false } = {}) {
  const p = path.resolve(file);
  if (!existsSync(p)) return { ok: false, reason: 'missing: ' + p };
  const { win, ctx } = makeRealm();
  if (canary) { try { win[CANARY] = vm.runInContext(UNIVERSAL_STUB, ctx); } catch {} }
  try {
    new vm.Script(readFileSync(p, 'utf8'), { filename: 'https://as.xiaohongshu.com/' + path.basename(p) }).runInContext(ctx, { timeout: 30000 });
  } catch (e) {
    if (typeof win.mnsv2 !== 'function') return { ok: false, reason: `boot-error: ${String(e?.message || e).slice(0, 160)}` };
  }
  if (typeof win.mnsv2 === 'function') return { ok: true, win, file: p };
  return { ok: false, reason: 'mnsv2-not-registered' };
}

let sandbox = null;
const bootLog = [];

for (const [label, attempt] of [
  ['signer/mns_code.js', () => bootFrom(path.join(HERE, 'mns_code.js'))],
  ['harness/sdk_runtime.js', () => bootFrom(path.join(HERE, '..', 'harness', 'sdk_runtime.js'), { canary: true })],
]) {
  const r = attempt();
  if (r.ok) { sandbox = r.win; bootLog.push(label + ':ok'); break; }
  bootLog.push(label + ':' + (r.reason || 'unknown'));
}

let readyInfo;
if (sandbox) {
  let sample = null;
  try {
    const v = sandbox.mnsv2('/api/sns/web/v1/homefeed{}', 'u1', 'p1');
    sample = { prefix: String(v).slice(0, 8), len: String(v).length };
  } catch (e) { sample = { error: String(e?.message || e).slice(0, 120) }; }
  readyInfo = { ready: true, mnsv2: true, source: bootLog[bootLog.length - 1], sample };
} else {
  readyInfo = { ready: true, mnsv2: false, reason: bootLog.join(' | ') };
}
process.stdout.write(JSON.stringify(readyInfo) + '\n');

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const t = line.trim();
  if (!t) return;
  let req;
  try { req = JSON.parse(t); } catch { process.stdout.write(JSON.stringify({ x3: null, error: 'bad-json' }) + '\n'); return; }
  try {
    if (req.op === 'selftest') {
      if (!sandbox) { process.stdout.write(JSON.stringify({ ok: false, error: 'mnsv2_unavailable' }) + '\n'); return; }
      const v = sandbox.mnsv2('/api/sns/web/v1/homefeed{}', 'u1', 'p1');
      process.stdout.write(JSON.stringify({ ok: true, x3: String(v), len: String(v).length }) + '\n');
      return;
    }
    const sign = String(req.sign ?? '');
    const p = String(req.path ?? '');
    const x5 = req.x5 ? String(req.x5) : md5hex(sign);
    if (!sandbox) {
      process.stdout.write(JSON.stringify({ x3: null, error: 'mnsv2_unavailable', reason: readyInfo.reason, x5 }) + '\n');
      return;
    }
    const x3 = sandbox.mnsv2(sign, x5, md5hex(p));
    process.stdout.write(JSON.stringify({ x3: String(x3), x5 }) + '\n');
  } catch (e) {
    process.stdout.write(JSON.stringify({ x3: null, error: String(e?.message || e).slice(0, 200) }) + '\n');
  }
});
rl.on('close', () => process.exit(0));
