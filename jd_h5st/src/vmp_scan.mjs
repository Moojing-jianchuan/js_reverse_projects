// vmp_scan.mjs —— 扫 SDK 的 VMP 解释器行，定位关键分派与累积点
import { readFileSync } from 'node:fs';

const file = process.argv[2] || 'artifacts/v014_inject.js';
const lineNo = Number(process.argv[3] || 283);
const l = readFileSync(file, 'utf8').split('\n')[lineNo - 1];

function find(pat, ctx = 90, limit = 8) {
  const re = new RegExp(pat, 'g');
  const out = [];
  let m;
  while ((m = re.exec(l)) && out.length < limit) {
    out.push([m.index, l.slice(Math.max(0, m.index - ctx), m.index + ctx)]);
  }
  process.stdout.write(`\n===== ${pat} (${out.length}) =====\n`);
  for (const [i, s] of out) process.stdout.write(`@${i}: ${s}\n`);
}

find('_\\$fl\\[');
find('\\|=');
find('uACpo');
find('_2okgx\\s*=');
find('_3s2gx\\s*=');
