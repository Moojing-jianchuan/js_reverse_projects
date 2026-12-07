// find_alphabet.mjs —— 在 SDK 里找编码字母表（可能是 _4uhwe 解码后的字面量）
import { readFileSync } from 'node:fs';

const files = ['artifacts/js_security_v3_main_0.1.8.js', 'artifacts/js_security_v3_0.1.4.js'];
const dec = (s) => {
  let o = '';
  let i = 0;
  while (i < s.length) {
    const c = s.charCodeAt(i++);
    if (c > 63) o += String.fromCharCode(c ^ 2);
    else if (c === 35) o += s.charAt(i++);
    else o += String.fromCharCode(c);
  }
  return o;
};

for (const f of files) {
  const src = readFileSync(f, 'utf8');
  console.log('='.repeat(70));
  console.log(f);

  const cands = new Map();
  const consider = (str, from) => {
    if (typeof str !== 'string') return;
    if (str.length < 60 || str.length > 70) return;
    const uniq = new Set(str).size;
    if (uniq >= 58) cands.set(str, { from, uniq });
  };

  // 1) 原始字符串字面量
  for (const m of src.matchAll(/'([^'\\]{60,70})'|"([^"\\]{60,70})"/g)) consider(m[1] || m[2], 'raw');
  // 2) _4uhwe("...") 解码后
  for (const m of src.matchAll(/_4uhwe\("([^"]*)"\)/g)) consider(dec(m[1]), '_4uhwe');

  if (!cands.size) { console.log('  未找到 60-70 长度、字符多样性>=58 的字面量'); continue; }
  for (const [s, info] of cands) {
    console.log(`  [${info.from}] uniq=${info.uniq} len=${s.length}`);
    console.log(`     ${JSON.stringify(s)}`);
  }
}

// 3) 也扫一下 seg8 里出现的高频 4 字符块，看看有没有能反推字母表顺序的线索
const s = readFileSync('captures/browser_sample.txt', 'utf8');
console.log('\n' + '='.repeat(70));
console.log('browser_sample.txt 中 seg8 的字符直方图（前 15）:');
const seg8 = s.trim().split('|')[2].split(';')[7];
const hist = {};
for (const c of seg8) hist[c] = (hist[c] || 0) + 1;
Object.entries(hist).sort((a, b) => b[1] - a[1]).slice(0, 15).forEach(([c, n]) => console.log(`   ${JSON.stringify(c)} x${n}`));
