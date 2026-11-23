// 一条命令复现：node harness\run.mjs
// 流程：抽取 payload → 补环境阶梯 → 执行 → 探针（_webmsxyw/mnsv2/XHR/x-s-common）→ out/run_result.json
import vm from 'node:vm';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractAll, JOBS } from './extract_sdk.mjs';
import { createEnv, FEATURES, FIREFOX_UA } from './env/patch_env.mjs';
import { tryDecodeXYW } from './sandbox.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'out');
mkdirSync(OUT, { recursive: true });
const SAMPLE_REQ = path.join(HERE, '..', 'samples', 'homefeed_request_248.json');
const SDK_FILE = path.join(HERE, 'sdk_runtime.js');
const CANARY = 'fbejkbakrbadskfe';           // 运行期由诊断副本实测得到的缺失全局名（payload 内固定）
const FULL = FEATURES.filter((f) => f !== 'shims');

// 页面侧预置存储（来自真实抓包环境）
const SEED = {
  webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}',
  b1b1: '1', b1: '1', p1: '6',
  dsllt: '1795369732000',
  websectiga: '6169c1e84f393779a5f7de7303038f3b47a78e47be716e7bec57ccce17d45f99',
  sec_poison_id: '<SEC_POISON_ID>',
};

const UNIVERSAL_STUB = `(function(){
  var t = new Function('return undefined;');
  var P = new Proxy(t, {
    get: function (o, k) {
      if (k === 'toString') return function () { return 'function () { [native code] }'; };
      if (k === Symbol.toPrimitive) return function () { return ''; };
      return P;
    },
    apply: function () { return undefined; },
    construct: function () { return {}; }
  });
  return P;
})()`;

const fnSnapshot = (proto) => {
  const out = {};
  if (!proto) return out;
  for (const k of ['open', 'send', 'setRequestHeader', 'abort']) {
    const d = Object.getOwnPropertyDescriptor(proto, k);
    if (d && typeof d.value === 'function') out[k] = d.value;
  }
  return out;
};

function execPayload(source, { features = FULL, stubs = [], filename = 'https://as.xiaohongshu.com/api/sec/v1/scripting', seed = true } = {}) {
  const env = createEnv({ features, ua: FIREFOX_UA });
  const { win, ctx, stats } = env;
  if (seed) { try { for (const [k, v] of Object.entries(SEED)) win.localStorage.setItem(k, v); } catch {} }
  win.console = { log: () => {}, error: () => {}, warn: () => {}, info: () => {}, debug: () => {} };

  if (stubs.length) {
    const U = vm.runInContext(UNIVERSAL_STUB, ctx);
    for (const n of stubs) { try { win[n] = U; } catch {} }
  }

  const before = fnSnapshot(win.XMLHttpRequest?.prototype);
  let error = null, elapsed = 0;
  const t0 = Date.now();
  try {
    new vm.Script(source, { filename }).runInContext(ctx, { timeout: 30000 });
  } catch (e) {
    error = {
      name: e?.name || 'Error',
      message: String(e?.message || e).slice(0, 240),
      stack: String(e?.stack || '').split('\n').slice(0, 6).map((l) => (l.length > 180 ? l.slice(0, 180) + '…' : l)),
    };
  }
  elapsed = Date.now() - t0;
  const after = fnSnapshot(win.XMLHttpRequest?.prototype);
  const xhr = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    xhr[k] = { replaced: !!before[k] && !!after[k] && before[k] !== after[k], added: !before[k] && !!after[k] };
  }

  const keys = Object.getOwnPropertyNames(win);
  const fns = keys.filter((k) => { try { return typeof win[k] === 'function'; } catch { return false; } });
  const objs = keys.filter((k) => { try { const v = win[k]; return v && typeof v === 'object'; } catch { return false; } });

  return { win, ctx, stats, error, elapsed, xhr, keys, fns, objs,
    defined: {
      _webmsxyw: typeof win._webmsxyw,
      mnsv2: typeof win.mnsv2,
      _xsc: typeof win._xsc,
      getXSC: typeof win.getXSC,
      xhsCommon: typeof win.xhsCommon,
      canary: typeof win[CANARY],
    } };
}

// —— 0. 抽取 ——
const manifest = extractAll({ quiet: true });
console.log('[1/7] payload 抽取完成:', Object.keys(manifest).join(', '));

const payload = readFileSync(SDK_FILE, 'utf8');
const sample = JSON.parse(readFileSync(SAMPLE_REQ, 'utf8'));
const uri = sample.uri || '/api/sns/web/v1/homefeed';
let sampleBody = sample.body;
try { sampleBody = JSON.parse(sample.body); } catch {}
const samplePayload = sampleBody;

// —— 1. 补环境阶梯 ——
const ladder = [];
const rungs = [
  ['L0 裸 jsdom（无补丁）', []],
  ['L1 +native 原生性', ['native']],
  ['L2 +navigator', ['native', 'navigator']],
  ['L3 +geometry+document', ['native', 'navigator', 'geometry', 'document']],
  ['L4 +perf+apis', ['native', 'navigator', 'geometry', 'document', 'perf', 'apis']],
  ['L5 +canvas+crypto+storage', ['native', 'navigator', 'geometry', 'document', 'perf', 'apis', 'canvas', 'crypto', 'storage']],
  ['L6 +errorStack（= 全部常规补丁）', FULL],
];
for (const [label, feats] of rungs) {
  const r = execPayload(payload, { features: feats, filename: 'https://as.xiaohongshu.com/api/sec/v1/scripting?platform=pc&build=6.62.0' });
  ladder.push({ label, features: feats, ok: !r.error, error: r.error ? `${r.error.name}: ${r.error.message}` : null, elapsedMs: r.elapsed, defined: r.defined });
  console.log(`[2/7] ${label} → ${r.error ? r.error.name + ': ' + r.error.message : 'ok'} (${r.elapsed}ms)`);
  try { r.win.close(); } catch {}
}

// —— 2. 正式运行（含 shim + 缺失全局万能桩），取所有证据 ——
const main = execPayload(payload, {
  features: [...FULL, 'shims'],
  stubs: [CANARY],
  filename: 'https://as.xiaohongshu.com/api/sec/v1/scripting?platform=pc&build=6.62.0',
});
const win = main.win;
console.log('[3/7] 主运行:', main.error ? main.error.message : 'ok', '| mnsv2=', main.defined.mnsv2, '_webmsxyw=', main.defined._webmsxyw);
console.log('      计数器:', JSON.stringify(main.stats.counters));
console.log('      notes:', JSON.stringify(main.stats.notes).slice(0, 400));

// —— 3. 签名入口探针 ——
const signer = { called: false, ok: false, error: null };
try {
  if (typeof win._webmsxyw === 'function') {
    const r = win._webmsxyw(uri, samplePayload);
    signer.called = true;
    signer.raw = r;
    const xs = r?.['X-s'] ?? r?.['x-s'];
    signer.xsPrefix = typeof xs === 'string' ? xs.slice(0, 4) : null;
    signer.xsLen = typeof xs === 'string' ? xs.length : 0;
    signer.decoded = typeof xs === 'string' ? tryDecodeXYW(xs)?.json ?? null : null;
    signer.ok = typeof xs === 'string' && xs.length > 0;
  } else {
    signer.error = 'window._webmsxyw 未定义（payload 未完成注册）';
  }
} catch (e) { signer.error = String(e?.message || e).slice(0, 200); }

const mnsv2Probe = { type: typeof win.mnsv2, sample: null, error: null };
if (typeof win.mnsv2 === 'function') {
  try {
    const signStr = uri + JSON.stringify(samplePayload);
    const out = win.mnsv2(signStr, 'u1', 'p1');
    mnsv2Probe.sample = { value: String(out).slice(0, 120), len: String(out).length, prefix: String(out).slice(0, 9) };
  } catch (e) { mnsv2Probe.error = String(e?.message || e).slice(0, 200); }
} else {
  mnsv2Probe.error = 'window.mnsv2 未定义';
}

// —— 4. x-s-common 入口枚举 ——
const xscCandidates = ['_xsc', '_xscCommon', 'getXSC', 'getXsc', 'xhsCommon', '_xhsCommon', 'xsc', 'xscSign', 'buildXsc', '_xhsXsc'];
const xscProbe = { candidates: {}, addedFunctions: [], objectsWithSignLike: [] };
for (const c of xscCandidates) {
  try { xscProbe.candidates[c] = typeof win[c]; } catch { xscProbe.candidates[c] = 'throw'; }
}
xscProbe.addedFunctions = main.fns
  .filter((k) => !/^(Object|Function|Array|Number|Boolean|String|Symbol|Date|Promise|RegExp|Error|[A-Z].*Error|Proxy|Reflect|JSON|Math|Intl|BigInt|Map|Set|WeakMap|WeakSet|Iterator|.*ArrayBuffer|.*Array|DataView|.*Error|URL|URLSearchParams|Event|EventTarget|Document|Window|Node|Element|HTMLElement|.*Element|HTML.*|CSS.*|XMLHttpRequest|Storage|Navigator|Screen|Location|History|Console|CustomEvent|MutationObserver|MessageChannel|MessagePort|Blob|File|FormData|Headers|Request|Response|TextEncoder|TextDecoder|AbortController|AbortSignal|Performance|.*Observer)$/.test(k))
  .slice(0, 60);
xscProbe.suspiciousObjects = main.objs.filter((k) => /xsc|common|sign/i.test(k));

// —— 5. 附加路线：页面导出的 mns 实体（signer/mns_code.js）能否直接跑出 mnsv2 ——
// 这条路线与 181 payload 无关，但只要它成立就不必再补 181 的接线。
function probeMnsCode() {
  const cand = path.join(HERE, '..', 'signer', 'mns_code.js');
  const res = { file: 'signer/mns_code.js', exists: false, ok: false, steps: [] };
  if (!existsSync(cand)) { res.steps.push({ step: 'exists', ok: false }); return res; }
  res.exists = true;
  const env = createEnv({ features: FULL, ua: FIREFOX_UA });
  const { win, ctx } = env;
  try { for (const [k, v] of Object.entries(SEED)) win.localStorage.setItem(k, v); } catch {}
  win.console = { log: () => {}, error: () => {}, warn: () => {}, info: () => {}, debug: () => {} };
  // jsdom 比浏览器严格：mns 代码里 removeChild 一处会被打断
  const nodeProto = win.Node && win.Node.prototype;
  const domHits = {};
  if (nodeProto) {
    for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
      const orig = nodeProto[m];
      if (typeof orig !== 'function') continue;
      nodeProto[m] = function (...args) {
        try { return orig.apply(this, args); } catch (e) { domHits[m] = (domHits[m] || 0) + 1; return args[0] ?? null; }
      };
    }
  }
  try {
    new vm.Script(readFileSync(cand, 'utf8'), { filename: 'https://as.xiaohongshu.com/mns_code.js' }).runInContext(ctx, { timeout: 30000 });
    res.steps.push({ step: 'run', ok: true });
  } catch (e) {
    res.steps.push({ step: 'run', ok: false, error: `${e?.name}: ${String(e?.message || e).slice(0, 200)}` });
  }
  res.domShimHits = domHits;
  res.mnsv2 = typeof win.mnsv2;
  if (typeof win.mnsv2 === 'function') {
    try {
      const v = win.mnsv2(uri + JSON.stringify(samplePayload), 'u1', 'p1');
      res.sample = { prefix: String(v).slice(0, 8), len: String(v).length, value: String(v).slice(0, 60) + '…' };
      res.ok = true;
    } catch (e) { res.error = String(e?.message || e).slice(0, 200); }
  } else {
    res.error = 'mnsv2 未注册';
  }
  try { win.close(); } catch {}
  return res;
}
const mnsCode = probeMnsCode();
console.log(`[4/7] mns_code 路线: exists=${mnsCode.exists} mnsv2=${mnsCode.mnsv2 || '-'} ${mnsCode.sample ? `prefix=${mnsCode.sample.prefix} len=${mnsCode.sample.len}` : mnsCode.error || ''}`);

// —— 6. 汇总 ——
const result = {
  generatedAt: new Date().toISOString(),
  node: process.version,
  runtime: { jsdom: 'see package-lock', features: FULL, ua: FIREFOX_UA },
  manifest,
  sample: { uri, capturedAt: sample.captured_at, xS: String(sample.headers['x-s']).slice(0, 12) + '…', xSlen: sample.headers['x-s'].length, xT: sample.headers['x-t'], hasXsc: !!sample.headers['x-s-common'] },
  ladder, main: {
    error: main.error, elapsedMs: main.elapsed, defined: main.defined,
    xhr: main.xhr, counters: main.stats.counters, notes: main.stats.notes,
    windowFunctionCount: main.fns.length, addedFunctionsSample: xscProbe.addedFunctions,
  },
  signer, mnsv2Probe, xscProbe, mnsCodeRoute: mnsCode,
  conclusion: {
    payloadRuns: !main.error,
    definesWebmsxyw: main.defined._webmsxyw === 'function',
    definesMnsv2: main.defined.mnsv2 === 'function',
    hooksXHR: Object.values(main.xhr).some((v) => v.replaced || v.added),
    xsHeader: signer.ok ? 'produced' : 'not-produced',
    xscEntry: 'not-found',
  },
};
writeFileSync(path.join(OUT, 'run_result.json'), JSON.stringify(result, null, 2), 'utf8');
console.log('[5/7] XHR hook:', JSON.stringify(main.xhr));
console.log('[6/7] 签名探针:', signer.ok ? `成功 prefix=${signer.xsPrefix} len=${signer.xsLen}` : '失败: ' + signer.error);
console.log('      mnsv2:', mnsv2Probe.type, mnsv2Probe.sample || mnsv2Probe.error);
console.log('      x-s-common 候选:', JSON.stringify(xscProbe.candidates));
console.log('[7/7] 结果已写入 out/run_result.json');
try { win.close(); } catch {}
process.exit(0);
