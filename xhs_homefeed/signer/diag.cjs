// Diagnose why window.mnsv2 is not installed after evaluating mns_code.js
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { installEnv } = require('./sdk_env.cjs');

installEnv();
const before = new Set(Object.getOwnPropertyNames(globalThis));
const code = fs.readFileSync(path.join(__dirname, 'mns_code.js'), 'utf8');
try {
  vm.runInThisContext(code, { filename: 'mns_code.js' });
  console.log('eval ok');
} catch (e) {
  console.log('eval ERR', String(e && e.stack || e).split('\n').slice(0, 5).join(' | '));
}
const after = Object.getOwnPropertyNames(globalThis).filter((k) => !before.has(k));
console.log('added globals:', after.map((k) => `${k}:${typeof globalThis[k]}`).join(', '));
console.log('mnsv2:', typeof globalThis.mnsv2, '| mns:', typeof globalThis.mns);
const interp = globalThis._AUuXfEG27Xa3x;
console.log('interpreter:', typeof interp, interp ? Function.prototype.toString.call(interp).slice(0, 120) : '');
// what does the entry call return?
try {
  const bi = code.lastIndexOf('glb[');
  console.log('entry tail:', code.slice(bi, bi + 120).replace(/\s+/g, ' '));
} catch (e) { console.log(String(e)); }
