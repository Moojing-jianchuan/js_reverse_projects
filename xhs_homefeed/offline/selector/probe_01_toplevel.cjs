// probe_01_toplevel.cjs — 只读：把 mns_code.js 的顶层语句切开，打印骨架
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '..', '..', 'signer', 'mns_code.js');
const s = fs.readFileSync(SRC, 'utf8');

// 极简扫描器：跳过字符串 / 注释 / 正则（本文件正则极少，粗判即可），在 depth=0 处按 ';' 切分
function topLevelStatements(src) {
  const stmts = [];
  let i = 0, start = 0, depth = 0;
  let inS = null, esc = false, inLine = false, inBlock = false;
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (inLine) { if (c === '\n') inLine = false; i++; continue; }
    if (inBlock) { if (c === '*' && n === '/') { inBlock = false; i += 2; } else i++; continue; }
    if (inS) {
      if (esc) { esc = false; i++; continue; }
      if (c === '\\') { esc = true; i++; continue; }
      if (c === inS) inS = null;
      i++; continue;
    }
    if (c === '/' && n === '/') { inLine = true; i += 2; continue; }
    if (c === '/' && n === '*') { inBlock = true; i += 2; continue; }
    if (c === '"' || c === "'" || c === '`') { inS = c; i++; continue; }
    if (c === '{' || c === '(' || c === '[') depth++;
    else if (c === '}' || c === ')' || c === ']') depth--;
    else if (c === ';' && depth === 0) { stmts.push({ from: start, to: i + 1 }); start = i + 1; }
    i++;
  }
  if (start < src.length) stmts.push({ from: start, to: src.length });
  return stmts;
}

const stmts = topLevelStatements(s);
const rows = stmts.map((st, k) => {
  const text = s.slice(st.from, st.to);
  return {
    n: k,
    from: st.from,
    len: text.length,
    head: text.slice(0, 110).replace(/\n/g, '\\n'),
    tail: text.length > 200 ? '…' + text.slice(-90).replace(/\n/g, '\\n') : '',
  };
});
console.log(JSON.stringify({ count: rows.length, rows }, null, 2));
