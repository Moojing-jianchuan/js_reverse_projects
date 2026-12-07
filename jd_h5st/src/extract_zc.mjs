// extract_zc.mjs —— 从 SDK 源码里切出 zc(=a015263O) 解码器及其字符串表，本地还原字母表
import { readFileSync } from 'node:fs';

const src = readFileSync('artifacts/live_v3_0.1.4.js', 'utf8');

/** 从 startIdx（指向 "function" 的 f）开始，按花括号配对切出函数体 */
function sliceFunction(text, name) {
  const key = 'function ' + name + '(';
  const i = text.indexOf(key);
  if (i < 0) return null;
  let j = text.indexOf('{', i);
  if (j < 0) return null;
  let depth = 0;
  for (let k = j; k < text.length; k++) {
    const c = text[k];
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return text.slice(i, k + 1);
    }
  }
  return null;
}

const f1 = sliceFunction(src, 'a015263O');
const f2 = sliceFunction(src, 'a015263v');
console.log('a015263O 长度:', f1 ? f1.length : '未找到');
console.log('a015263v 长度:', f2 ? f2.length : '未找到');
if (!f1 || !f2) process.exit(1);

console.log('\na015263O 前 200:', JSON.stringify(f1.slice(0, 200)));
console.log('\na015263v 前 300:', JSON.stringify(f2.slice(0, 300)));

// 组装并求值
const code = f2 + '\n' + f1 + '\nreturn a015263O;';
let dec;
try {
  // eslint-disable-next-line no-new-func
  dec = new Function(code)();
  console.log('\n解码器构造成功:', typeof dec);
} catch (e) {
  console.log('构造失败:', e.message);
  process.exit(1);
}

for (const idx of [0x184, 0x183, 0x185, 0x186]) {
  try {
    const v = dec(idx);
    console.log(`dec(${idx}) len=${String(v).length} = ${JSON.stringify(String(v))}`);
  } catch (e) {
    console.log(`dec(${idx}) ERR ${e.message}`);
  }
}
