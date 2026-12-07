// scan_terms.mjs —— 在 SDK 与解出的字符串表里找关键词
import { readFileSync } from 'node:fs';

const table = JSON.parse(readFileSync('captures/table_1r5gx.json', 'utf8'));
const terms = process.argv.slice(2);
for (const t of terms) {
  const hits = table.map((s, i) => [i, s]).filter(([, s]) => typeof s === 'string' && s.includes(t));
  process.stdout.write(`table[${t}] -> ${JSON.stringify(hits)}\n`);
}

const src = readFileSync('artifacts/v014_inject.js', 'utf8');
for (const t of terms) {
  let n = 0;
  let i = -1;
  const pos = [];
  while ((i = src.indexOf(t, i + 1)) >= 0 && n < 5) { pos.push(i); n++; }
  process.stdout.write(`src["${t}"] 出现 ${n}+ 次，位置 ${pos.join(',')}\n`);
}
