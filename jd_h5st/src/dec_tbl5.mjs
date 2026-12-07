// dec_tbl5.mjs —— 字符串感知的括号匹配，正确提取 _4ekgx 与 _1r5gx 数组并解码
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync('artifacts/js_security_v3_0.1.4.js', 'utf8');

/** 从 openIdx 处（指向 '[' 或 '{'）开始，跳过字符串/注释做配对，返回闭合后一位 */
function matchBracket(text, openIdx) {
  const open = text[openIdx];
  const close = open === '[' ? ']' : '}';
  let depth = 0;
  for (let i = openIdx; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'" || c === '`') {
      const q = c;
      i++;
      while (i < text.length) {
        if (text[i] === '\\') { i += 2; continue; }
        if (text[i] === q) break;
        i++;
      }
      continue;
    }
    if (c === open) depth++;
    else if (c === close) {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

// 1) 提取 _4ekgx 函数体
const fnStart = src.indexOf('function _4ekgx(');
const fnBodyOpen = src.indexOf('{', fnStart);
const fnEnd = matchBracket(src, fnBodyOpen);
const fnSrc = src.slice(fnStart, fnEnd);

// 2) 提取 _1r5gx 数组字面量
const arrAssign = src.indexOf('_1r5gx=', fnStart);
const arrOpen = src.indexOf('[', arrAssign);
const arrEnd = matchBracket(src, arrOpen);
const arrLit = src.slice(arrOpen, arrEnd);

console.log('_4ekgx 长度 =', fnSrc.length, ' _1r5gx 字面量长度 =', arrLit.length);

let arr;
try {
  // eslint-disable-next-line no-new-func
  arr = new Function(fnSrc + '\nreturn ' + arrLit + ';')();
} catch (e) {
  console.log('求值失败:', e.message);
  process.exit(1);
}

console.log('数组条目数 =', arr.length);
writeFileSync('captures/table_1r5gx.json', JSON.stringify(arr));

// 3) 打印 155..260（in-check 属性名区）
console.log('\n--- 索引 155..260 ---');
for (let k = 155; k < Math.min(261, arr.length); k++) {
  const v = arr[k];
  if (typeof v === 'string' && v.length) console.log(`  [${k}] ${JSON.stringify(v)}`);
}

// 4) 全表里像「属性名」的短标识符
const sus = [];
for (let k = 0; k < arr.length; k++) {
  const v = arr[k];
  if (typeof v !== 'string') continue;
  if (/^(process|require|global|module|exports|Buffer|Deno|Bun|phantom|_phantom|callPhantom|webdriver|__playwright__binding__|Cypress|__Cypress__|HTMLAllCollection|Window|chrome|spawn|emit)$/.test(v)) sus.push(k + ':' + v);
}
console.log('\n--- 敏感标识符索引 ---');
console.log(sus.join('  ') || '(无)');
