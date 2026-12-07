// dec_tbl4.mjs —— 手工解析 _1r5gx 数组字面量（不 eval），XOR 13 解码
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync('artifacts/js_security_v3_0.1.4.js', 'utf8');
const dec = (s) => {
  let o = '';
  let i = 0;
  while (i < s.length) {
    const c = s.charCodeAt(i++);
    if (c > 63) o += String.fromCharCode(c ^ 13);
    else if (c === 35) o += s.charAt(i++);
    else o += String.fromCharCode(c);
  }
  return o;
};

const arrStart = src.indexOf('_1r5gx=[');
let i = src.indexOf('[', arrStart);
let depth = 0;
let end = -1;
for (let k = i; k < src.length; k++) {
  if (src[k] === '[') depth++;
  else if (src[k] === ']') { depth--; if (depth === 0) { end = k + 1; break; } }
}
const lit = src.slice(i + 1, end - 1);

const items = [];
let p = 0;
const n = lit.length;
while (p < n) {
  while (p < n && /[\s,]/.test(lit[p])) p++;
  if (p >= n) break;
  if (lit.startsWith('_4ekgx(', p)) {
    p += '_4ekgx('.length;
    while (p < n && /\s/.test(lit[p])) p++;
    const q = lit[p];
    if (q === '"' || q === "'") {
      p++;
      let s = '';
      while (p < n && lit[p] !== q) {
        if (lit[p] === '\\') { s += lit[p + 1]; p += 2; } else { s += lit[p++]; }
      }
      p++; // closing quote
      while (p < n && lit[p] !== ')') p++;
      p++; // ')'
      items.push(dec(s));
    } else {
      // 非字符串参数，跳过
      while (p < n && lit[p] !== ')') p++;
      p++;
      items.push(null);
    }
  } else if (lit[p] === '"' || lit[p] === "'") {
    const q = lit[p++];
    let s = '';
    while (p < n && lit[p] !== q) {
      if (lit[p] === '\\') { s += lit[p + 1]; p += 2; } else { s += lit[p++]; }
    }
    p++;
    items.push(s);
  } else {
    // 数字或标识符
    let tok = '';
    while (p < n && !/[,]/.test(lit[p])) tok += lit[p++];
    tok = tok.trim();
    const num = tok.startsWith('0x') ? parseInt(tok, 16) : Number(tok);
    items.push(Number.isNaN(num) ? tok : num);
  }
}

console.log('解析出条目数 =', items.length);
console.log('\n索引 155..220（in 检查用的属性名区）:');
for (let k = 155; k < Math.min(221, items.length); k++) {
  console.log(`  [${k}] ${JSON.stringify(items[k])}`);
}
writeFileSync('captures/table_1r5gx.json', JSON.stringify(items));
console.log('\n已保存 captures/table_1r5gx.json');
