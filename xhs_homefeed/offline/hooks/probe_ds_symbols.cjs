// offline/hooks/probe_ds_symbols.cjs — type=ds payload 给 window 装了什么
const fs = require('node:fs');
const path = require('node:path');
const path_ = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');

const payloads = {
  'sec_scripting_live(type=ds)': path.join(ROOT, 'samples', 'sdk', 'scripting_ds.json'),
};
const liveJson = path.join(ROOT, 'samples', 'sdk', 'sec_scripting_live.json');

function loadAny(p) {
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  return j?.data?.data || '';
}

const texts = {};
texts['sec_scripting_live'] = loadAny(liveJson);
texts['sec_ds.js'] = fs.readFileSync(path.join(ROOT, 'samples', 'sdk', 'sec_ds.js'), 'utf8');
texts['vendor-dynamic.js'] = fs.readFileSync(path.join(ROOT, 'samples', 'sdk', 'vendor-dynamic.js'), 'utf8');

const symbols = ['__$c', '__bc', '_dsf', '_dsn', '_dsl', '_BHjFmfUMEtxhI', 'getdss'];
for (const [name, txt] of Object.entries(texts)) {
  console.log('\n#####', name, 'len', txt.length);
  for (const s of symbols) {
    const idxs = [];
    let i = -1;
    while ((i = txt.indexOf(s, i + 1)) >= 0) { idxs.push(i); if (idxs.length > 6) break; }
    if (!idxs.length) { console.log(`  ${s.padEnd(18)} -`); continue; }
    console.log(`  ${s.padEnd(18)} x${idxs.length} @ ${idxs.slice(0, 6).join(',')}`);
    if (name === 'sec_scripting_live' || name === 'vendor-dynamic.js') {
      const show = idxs.slice(0, 2);
      for (const at of show) {
        console.log('      ...' + txt.slice(Math.max(0, at - 150), at + 200).replace(/\n/g, ' ') + '...');
      }
    }
  }
}
