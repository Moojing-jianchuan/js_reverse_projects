// Split a webpack chunk bundle into module factories and locate the mnsv2 module.
const fs = require('node:fs');
const path = require('node:path');

const file = process.argv[2] || path.resolve(__dirname, '..', 'samples', 'sdk', 'vendor-dynamic.js');
const src = fs.readFileSync(file, 'utf8');

// chunk body: self.webpackChunkxhs_pc_web.push([["9035"],{ <modules> }]);
const start = src.indexOf('{', src.indexOf('push([['));
if (start < 0) throw new Error('chunk start not found');

const modules = new Map();
let i = start + 1;
const re = /(\d{1,6}):function\(/g;
re.lastIndex = start;
let m;
const marks = [];
while ((m = re.exec(src))) marks.push({ id: m[1], at: m.index });
console.log('module marks', marks.length);

for (let k = 0; k < marks.length; k++) {
  const begin = marks[k].at;
  const end = k + 1 < marks.length ? marks[k + 1].at : src.indexOf('}]);', begin) > 0 ? src.indexOf('}]);', begin) : src.length;
  modules.set(marks[k].id, src.slice(begin, end));
}

for (const [id, text] of modules) {
  if (text.includes('_0x5edc27') && text.includes('mnsv2') === false) {
    // the mns module: it contains the dispatcher; report dependencies
    const deps = [...text.matchAll(/\br\((\d{1,6})\)/g)].map((x) => x[1]);
    console.log('candidate module', id, 'len', text.length, 'deps', [...new Set(deps)].slice(0, 20).join(','));
  }
}
const hit = [...modules.entries()].find(([, t]) => t.includes('_0x5edc27'));
if (!hit) { console.log('no module with _0x5edc27'); process.exit(1); }
const [id, text] = hit;
console.log('chosen module', id, 'len', text.length);
fs.writeFileSync(path.join(path.dirname(file), `module_${id}.js`), text, 'utf8');
const deps = [...new Set([...text.matchAll(/\br\((\d{1,6})\)/g)].map((x) => x[1]))];
console.log('deps', deps.join(','));
console.log('head:', text.slice(0, 300));
console.log('tail:', text.slice(-400));
