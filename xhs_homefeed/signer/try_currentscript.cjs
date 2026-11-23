// Try the mns bundle with a script-element-like currentScript present.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { installEnv } = require('./sdk_env.cjs');

installEnv();
const g = globalThis;
const scriptEl = {
  tagName: 'SCRIPT', src: 'https://fe-static.xhscdn.com/formula-static/xhs-pc-web/public/resource/js/index.31fd0141.js',
  type: 'text/javascript', text: '', getAttribute: () => null, setAttribute() {}, remove() {},
  parentNode: { removeChild() {} },
};
g.document.currentScript = scriptEl;
g.document.scripts = [scriptEl];
g.document.head = { appendChild: (n) => n, removeChild: (n) => n, contains: () => true };
g.document.body = { appendChild: (n) => n, removeChild: (n) => n, contains: () => true };
g.document.documentElement = { appendChild: (n) => n, removeChild: (n) => n, contains: () => true, style: {}, clientWidth: 1920, clientHeight: 1005 };
g.document.createElement = () => scriptEl;
g.document.createElementNS = () => scriptEl;
g.document.getElementsByTagName = () => [scriptEl];

const before = new Set(Object.getOwnPropertyNames(g));
const code = fs.readFileSync(path.join(__dirname, 'mns_code.js'), 'utf8');
try {
  vm.runInThisContext(code, { filename: 'mns_code.js' });
  console.log('eval ok');
} catch (e) {
  console.log('eval ERR', String(e && e.message || e).slice(0, 200));
}
const added = Object.getOwnPropertyNames(g).filter((k) => !before.has(k) && !/^_[0-9a-f]{32}$/.test(k));
console.log('added:', added.map((k) => `${k}:${typeof g[k]}`).join(', '));
console.log('mnsv2:', typeof g.mnsv2, 'mns:', typeof g.mns);
if (typeof g.mnsv2 === 'function') {
  const out = g.mnsv2('/api/sns/web/v1/homefeed{}', 'u1', 'p1');
  console.log('out:', String(out).slice(0, 70), 'len', String(out).length);
}
