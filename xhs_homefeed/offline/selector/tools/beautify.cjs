// tools/beautify.cjs — 分析辅助：把单行混淆源码粗略换行缩进（不改一个语义字符，仅插入空白）
// 输出：offline/selector/out/mns_code.beauty.js + .map.json（行号 → 原偏移）
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..', '..');
const SRC = path.join(ROOT, 'signer', 'mns_code.js');
const OUTDIR = path.join(__dirname, '..', 'out');
fs.mkdirSync(OUTDIR, { recursive: true });

const FROM = Number(process.argv[2] ?? 0);
const TO = Number(process.argv[3] ?? Number.MAX_SAFE_INTEGER);
const OUTNAME = process.argv[4] ?? 'mns_code.beauty.js';

const src = fs.readFileSync(SRC, 'utf8').slice(FROM, TO);

let out = '';
let line = 1, col = 0, indent = 0;
const map = []; // {line, offset}
const push = (ch) => { out += ch; if (ch === '\n') { line++; col = 0; map.push({ line, offset: FROM + out.length }); } else col++; };
const newline = () => { out += '\n'; line++; col = 0; map.push({ line, offset: FROM + out.length }); out += ' '.repeat(indent * 2); col = indent * 2; };

let i = 0, inS = null, esc = false;
while (i < src.length) {
  const c = src[i];
  if (inS) {
    push(c);
    if (esc) esc = false;
    else if (c === '\\') esc = true;
    else if (c === inS) inS = null;
    i++; continue;
  }
  if (c === '"' || c === "'" || c === '`') { inS = c; push(c); i++; continue; }
  if (c === '{') { push(c); indent++; newline(); i++; while (src[i] === ' ') i++; continue; }
  if (c === '}') { indent = Math.max(0, indent - 1); if (col > indent * 2) newline(); push(c); newline(); i++; while (src[i] === ' ') i++; continue; }
  if (c === ';') { push(c); newline(); i++; while (src[i] === ' ') i++; continue; }
  push(c); i++;
}

fs.writeFileSync(path.join(OUTDIR, OUTNAME), out);
fs.writeFileSync(path.join(OUTDIR, OUTNAME.replace(/\.[^.]*$/, '') + '.map.json'), JSON.stringify({ from: FROM, to: TO, file: OUTNAME, lines: line, map: map.slice(0, 5000) }, null, 0));
console.log(JSON.stringify({ wrote: path.join(OUTDIR, OUTNAME), bytes: Buffer.byteLength(out), lines: line, from: FROM, to: TO }));
