// find_map.mjs —— 定位自定义 base64 的字母表（_map1 / _reverseMap）
import { readFileSync } from 'node:fs';

const s = readFileSync('artifacts/live_v3_0.1.4.js', 'utf8');

const around = (idx, before, after, label) => {
  console.log(`--- ${label} @${idx}`);
  console.log(JSON.stringify(s.slice(Math.max(0, idx - before), idx + after)));
  console.log('');
};

// 1) _map1 / _reverseMap 出现的位置
for (const kw of ['_map1', '_reverseMap', '_reverseM']) {
  const g = new RegExp(kw.replace(/[$]/g, '\\$'), 'g');
  let m;
  let n = 0;
  while ((m = g.exec(s)) && n < 4) {
    n += 1;
    around(m.index, 200, 320, kw + ' #' + n);
  }
  if (!n) console.log(`--- ${kw}: 无命中\n`);
}

// 2) 编码器对象的起点：从 164711 往前找形如 xxx={ 的赋值
const start = 164711;
const head = s.slice(Math.max(0, start - 3000), start);
const assign = [];
const re = /([_$A-Za-z0-9]{1,6})\s*=\s*\{/g;
let m;
while ((m = re.exec(head))) assign.push({ name: m[1], idx: start - head.length + m.index });
console.log('--- 编码器前 3000 字符内的对象赋值候选:');
console.log(assign.slice(-8).map((a) => `${a.name}@${a.idx}`).join('  '));
console.log('');
if (assign.length) {
  const last = assign[assign.length - 1];
  around(last.idx, 40, 900, '对象 ' + last.name);
}
