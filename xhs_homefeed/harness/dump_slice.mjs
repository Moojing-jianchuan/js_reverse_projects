// 打印源码分片，便于人工阅读外层骨架
import { readFileSync } from 'node:fs';
import path from 'node:path';
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const file = process.argv[2] || 'sdk_runtime.js';
const src = readFileSync(path.join(HERE, file), 'utf8');
const ranges = (process.argv[3] || '0:2000').split(',').map((r) => r.split(':').map(Number));
for (const [a, b] of ranges) {
  console.log(`\n===== [${a}:${b}] =====`);
  console.log(src.slice(a, b));
}
