// find_zc.mjs —— 定位 zc(0x184) 的字符串表解码器，离线还原自定义 base64 字母表
import { readFileSync } from 'node:fs';

const s = readFileSync('artifacts/live_v3_0.1.4.js', 'utf8');

// 1) zc 的定义
const defs = [];
const reDef = /function\s+zc\s*\(/g;
let m;
while ((m = reDef.exec(s))) defs.push(m.index);
console.log('function zc 定义位置:', defs.join(', ') || '无');
for (const i of defs) {
  console.log('\n=== zc 定义 @' + i + ' ===');
  console.log(JSON.stringify(s.slice(i, i + 700)));
}

// 2) 是否存在 zc = ... 赋值形式
const reAssign = /[,;\s]zc\s*=/g;
const as = [];
while ((m = reAssign.exec(s))) as.push(m.index);
console.log('\nzc 赋值形式位置:', as.join(', ') || '无');
for (const i of as.slice(0, 3)) {
  console.log('\n=== zc= @' + i + ' ===');
  console.log(JSON.stringify(s.slice(Math.max(0, i - 120), i + 500)));
}
