// Probe the guid-named globals installed by the mns SDK: is one of them mnsv2?
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { installEnv } = require('./sdk_env.cjs');

installEnv();
const before = new Set(Object.getOwnPropertyNames(globalThis));
vm.runInThisContext(fs.readFileSync(path.join(__dirname, 'mns_code.js'), 'utf8'), { filename: 'mns_code.js' });
const added = Object.getOwnPropertyNames(globalThis).filter((k) => !before.has(k));

const sign = '/api/sns/web/v1/homefeed{}';
const x5 = 'b59db743d13851dd0ee28e72cc8c936f';
const p = '6cb167ba87e1a756420d916fc234803c';

for (const k of added) {
  const v = globalThis[k];
  if (typeof v !== 'function') {
    console.log(`${k} :: ${typeof v} = ${String(v).slice(0, 30)}`);
    continue;
  }
  const src = Function.prototype.toString.call(v).replace(/\s+/g, ' ');
  console.log(`${k} :: fn len=${v.length} src=${src.slice(0, 90)}`);
  for (const args of [[sign, x5, p], [sign], [sign, x5, p, {}], []]) {
    try {
      const out = v(...args);
      const s = typeof out === 'string' ? out : JSON.stringify(out);
      if (s && /mns0301_/.test(String(s))) console.log(`   >>> HIT with ${args.length} args: ${String(s).slice(0, 60)} len=${String(s).length}`);
      else if (args.length === 3) console.log(`   args3 -> ${String(s).slice(0, 70)}`);
    } catch (e) {
      if (args.length === 3) console.log('   args3 ERR', String(e).slice(0, 80));
    }
  }
}
