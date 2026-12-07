// scan_zc.mjs —— 扫字符串表，找 64 字符的自定义字母表
import { readFileSync } from 'node:fs';

const src = readFileSync('artifacts/live_v3_0.1.4.js', 'utf8');
const sliceFunction = (text, name) => {
  const key = 'function ' + name + '(';
  const i = text.indexOf(key);
  if (i < 0) return null;
  let j = text.indexOf('{', i);
  let depth = 0;
  for (let k = j; k < text.length; k++) {
    if (text[k] === '{') depth++;
    else if (text[k] === '}') {
      depth--;
      if (depth === 0) return text.slice(i, k + 1);
    }
  }
  return null;
};
const dec = new Function(
  sliceFunction(src, 'a015263v') + '\n' + sliceFunction(src, 'a015263O') + '\nreturn a015263O;',
)();

const hits = [];
const all = [];
for (let i = 300; i <= 600; i++) {
  let v;
  try { v = String(dec(i)); } catch { continue; }
  all.push([i, v.length]);
  if (v.length >= 60 && v.length <= 68) {
    const uniq = new Set(v).size;
    hits.push({ i, v, uniq });
  }
}
console.log('长度 60-68 的候选:');
for (const h of hits) console.log(`  idx=${h.i} len=${h.v.length} uniq=${h.uniq} ${JSON.stringify(h.v)}`);
if (!hits.length) {
  console.log('  无');
  console.log('\n长度分布 top:');
  all.sort((a, b) => b[1] - a[1]);
  console.log(all.slice(0, 15).map(([i, l]) => `${i}:${l}`).join('  '));
}
