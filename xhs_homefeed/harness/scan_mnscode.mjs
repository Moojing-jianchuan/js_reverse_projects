// 检查父代理 mns_code.js 里的版本字面量与确定性
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const s = readFileSync(path.join(HERE, '..', 'signer', 'mns_code.js'), 'utf8');
for (const n of ['0201', '0301', 'mns02', 'mns03', 'mns0', 'version', 'i8']) {
  let c = 0, i = -1;
  while ((i = s.indexOf(n, i + 1)) !== -1) c++;
  console.log(JSON.stringify(n), c);
}
const i = s.indexOf('mns0');
if (i > 0) console.log('ctx:', JSON.stringify(s.slice(Math.max(0, i - 300), i + 200)));
const j = s.indexOf('0201');
if (j > 0) console.log('0201 ctx:', JSON.stringify(s.slice(Math.max(0, j - 300), j + 200)));
