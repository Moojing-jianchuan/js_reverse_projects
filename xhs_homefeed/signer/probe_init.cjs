// Try to find the init function that installs window.mnsv2 among the SDK's module functions.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { installEnv } = require('./sdk_env.cjs');

installEnv();
const before = new Set(Object.getOwnPropertyNames(globalThis));
vm.runInThisContext(fs.readFileSync(path.join(__dirname, 'mns_code.js'), 'utf8'), { filename: 'mns_code.js' });
const fns = Object.getOwnPropertyNames(globalThis)
  .filter((k) => !before.has(k) && /^_[0-9a-f]{32}$/.test(k) && typeof globalThis[k] === 'function');

const snapshot = () => new Set(Object.getOwnPropertyNames(globalThis));
for (const k of fns) {
  const fn = globalThis[k];
  const s0 = snapshot();
  const calls = [
    ['()', []],
    ['(this)', [globalThis]],
    ['({})', [{}]],
    ['("x","y","z")', ['x', 'y', 'z']],
  ];
  for (const [label, args] of calls) {
    try { fn(...args); } catch (e) { /* ignore */ }
    const s1 = snapshot();
    const fresh = [...s1].filter((x) => !s0.has(x));
    if (fresh.length) console.log(`${k}${label} -> new globals: ${fresh.map((f) => `${f}:${typeof globalThis[f]}`).join(', ')}`);
    if (typeof globalThis.mnsv2 === 'function' || (globalThis.mns && typeof globalThis.mns === 'object')) {
      console.log(`!!! mnsv2/mns installed after ${k}${label}: mnsv2=${typeof globalThis.mnsv2} mns=${typeof globalThis.mns}`);
    }
  }
}
console.log('final mnsv2:', typeof globalThis.mnsv2, 'mns:', typeof globalThis.mns);
console.log('all globals with mns:', Object.getOwnPropertyNames(globalThis).filter((k) => /mns/i.test(k)));
