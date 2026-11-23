// Extract the mns/window.mnsv2 source that vendor-dynamic module 4455 evals at runtime.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const modPath = path.join(ROOT, 'samples', 'sdk', 'module_4455.js');
let text = fs.readFileSync(modPath, 'utf8');
// module text starts with "4455:function(...){...}" -> take the function expression body
text = text.slice(text.indexOf('function'));

let captured = null;
const sandbox = {
  console,
  Object, String, Number, Boolean, Array, JSON, Math, Date, Error, TypeError, RegExp, Symbol, Map, Set,
  parseInt, parseFloat, encodeURIComponent, decodeURIComponent, unescape, Uint8Array, Promise,
  setTimeout, clearTimeout,
  eval: (code) => { captured = code; return undefined; },
  __webpack_exports__: {},
  __unused_webpack_module: {},
  __webpack_require__: Object.assign(
    (id) => ({ default: {}, a: undefined, n: (m) => m }),
    { d: (exp, def) => { for (const k of Object.keys(def)) Object.defineProperty(exp, k, { get: def[k], enumerable: true }); }, n: (m) => () => m, r: () => {}, o: () => true }
  ),
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
const ctx = vm.createContext(sandbox);

const factory = vm.runInContext('(' + text.replace(/[,\s]+$/, '') + ')', ctx, { filename: 'module_4455.js' });
console.log('factory type', typeof factory);
const mod = { exports: {} };
const exportsObj = {};
const req = sandbox.__webpack_require__;
factory(mod, exportsObj, req);
console.log('exports keys', Object.keys(exportsObj), 'mod.exports', Object.keys(mod.exports || {}));
const initFn = exportsObj.a || exportsObj.signV2Init || (mod.exports && mod.exports.a);
console.log('initFn type', typeof initFn);
try {
  initFn && initFn();
} catch (e) {
  console.log('init threw (expected, capture may already have happened):', String(e.message || e).slice(0, 200));
}
if (!captured) {
  console.log('NO CODE CAPTURED');
  process.exit(1);
}
const outDir = path.join(ROOT, 'signer');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'mns_code.js');
fs.writeFileSync(outFile, captured, 'utf8');
console.log('captured code length', captured.length, '->', outFile);
console.log('head:', captured.slice(0, 200));
const glbCall = captured.lastIndexOf("glb[");
console.log('tail:', captured.slice(glbCall, glbCall + 300));
