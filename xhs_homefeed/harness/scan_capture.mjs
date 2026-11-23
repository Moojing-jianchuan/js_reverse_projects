// 从 capture_sensitive.json 里挑出与运行环境有关的证据（UA、平台、请求头）。
import { readFileSync } from 'node:fs';
import path from 'node:path';
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const p = path.resolve(HERE, '..', 'samples', 'capture_sensitive.json');
const s = readFileSync(p, 'utf8');
console.log('capture len', s.length);
for (const key of ['user-agent', 'User-Agent', 'sec-ch-ua', 'platform', 'webBuild', 'xsecappid', 'sec_poison_id', 'websectiga', 'a1=']) {
  const i = s.indexOf(key);
  console.log(key, '->', i);
}
const ua = s.match(/Mozilla\/5\.0 [^"\\]{5,220}/g);
console.log('UA candidates:', ua ? [...new Set(ua)].slice(0, 5) : null);
const head = s.slice(0, 1200);
console.log('head:', head);
