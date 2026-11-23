// probe_02_run.cjs — 只读：在 vm 里跑 mns_code.js，看它到底装了什么
// 目的：确认「同一份安装器在本机 vm 环境里是否能生成 mnsv2」，以及写出的 __$c/__bc
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const { installEnv } = require(path.join(ROOT, 'signer', 'sdk_env.cjs'));

installEnv();
const code = fs.readFileSync(path.join(ROOT, 'signer', 'mns_code.js'), 'utf8');

const before = new Set(Object.getOwnPropertyNames(globalThis));
const t0 = Date.now();
let thrown = null;
try {
  vm.runInThisContext(code, { filename: 'mns_code.js' });
} catch (e) {
  thrown = String(e && e.stack || e).slice(0, 1200);
}
const ms = Date.now() - t0;

const added = Object.getOwnPropertyNames(globalThis).filter((k) => !before.has(k));
const pick = (k) => {
  const v = globalThis[k];
  if (typeof v === 'string') return `string(${v.length})`;
  if (typeof v === 'function') return 'function';
  return typeof v;
};
const report = {
  ms,
  thrown,
  added: added.map((k) => `${k}:${pick(k)}`),
  mnsv2: typeof globalThis.mnsv2,
  dollarC: pick('__$c'),
  bc: pick('__bc'),
  loader: typeof globalThis._AUuXfEG27Xa3x,
  samples: {
    'globalThis.__$c (前 40)': typeof globalThis.__$c === 'string' ? globalThis.__$c.slice(0, 40) : null,
    'globalThis.__bc (前 40)': typeof globalThis.__bc === 'string' ? globalThis.__bc.slice(0, 40) : null,
  },
};
if (typeof globalThis.mnsv2 === 'function') {
  try {
    const out = globalThis.mnsv2('/api/sns/web/v1/homefeed{}', 'u1', 'p1');
    report.mnsv2Call = { type: typeof out, len: String(out).length, head: String(out).slice(0, 40) };
  } catch (e) {
    report.mnsv2Call = { error: String(e && e.message || e) };
  }
}
console.log(JSON.stringify(report, null, 2));
