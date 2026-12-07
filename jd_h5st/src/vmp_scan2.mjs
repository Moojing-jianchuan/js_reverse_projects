// vmp_scan2.mjs —— 全文件搜索符号定义位置
import { readFileSync } from 'node:fs';

const file = process.argv[2] || 'artifacts/v014_inject.js';
const pats = process.argv.slice(3);
const src = readFileSync(file, 'utf8');
const lines = src.split('\n');

for (const pat of pats) {
  const re = new RegExp(pat, 'g');
  let m;
  let n = 0;
  process.stdout.write(`\n===== ${pat} =====\n`);
  while ((m = re.exec(src)) && n < 6) {
    // 计算行列
    let ln = 0;
    let last = 0;
    for (let i = 0; i < m.index; i++) if (src.charCodeAt(i) === 10) { ln++; last = i + 1; }
    const col = m.index - last;
    const lineText = lines[ln];
    const start = Math.max(0, col - 80);
    process.stdout.write(`line ${ln + 1} col ${col}: ${lineText.slice(start, col + 120)}\n`);
    n++;
  }
  if (!n) process.stdout.write('(none)\n');
}
