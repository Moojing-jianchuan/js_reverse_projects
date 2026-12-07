// bit_order_search.mjs —— 爆 seg8 的位打包顺序
import { readFileSync } from 'node:fs';

const ALPHABET = 'RQPONMLKJIHGFEDCBA-_9876543210zyxwvutsrqponmlkjihgfedcbaZYXWVUTS';
const MAP = new Map([...ALPHABET].map((c, i) => [c, i]));

const seg8 = readFileSync('captures/browser_linux.txt', 'utf8').trim().split('|')[2].split(';')[7];
const vals = [...seg8].map((c) => MAP.get(c));
if (vals.some((v) => v === undefined)) { console.log('表外字符'); process.exit(1); }

const rev6 = (v) => {
  let r = 0;
  for (let i = 0; i < 6; i++) r |= ((v >> i) & 1) << (5 - i);
  return r;
};
const rev8 = (v) => {
  let r = 0;
  for (let i = 0; i < 8; i++) r |= ((v >> i) & 1) << (7 - i);
  return r;
};

function pack(list, { shiftBits = 0, revSym = false, revByte = false, groupReverse = false }) {
  let v = list.map((x) => (revSym ? rev6(x) : x));
  if (groupReverse) {
    const out = [];
    for (let i = 0; i < v.length; i += 4) out.push(...v.slice(i, i + 4).reverse());
    v = out;
  }
  let bits = '';
  for (const x of v) bits += x.toString(2).padStart(6, '0');
  bits = bits.slice(shiftBits);
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    const b = parseInt(bits.slice(i, i + 8), 2);
    bytes.push(revByte ? rev8(b) : b);
  }
  return Buffer.from(bytes);
}

const score = (buf) => {
  const s = buf.toString('latin1');
  let n = 0;
  for (const c of s) {
    const k = c.charCodeAt(0);
    if ((k >= 32 && k < 127) || k === 9 || k === 10 || k === 13) n++;
  }
  const jsonish = (s.match(/[{}":,]/g) || []).length;
  return { ratio: n / s.length, jsonish, s };
};

const results = [];
for (const revSym of [false, true]) {
  for (const revByte of [false, true]) {
    for (const groupReverse of [false, true]) {
      for (let shiftBits = 0; shiftBits < 6; shiftBits++) {
        const buf = pack(vals, { shiftBits, revSym, revByte, groupReverse });
        const sc = score(buf);
        results.push({ revSym, revByte, groupReverse, shiftBits, ...sc });
      }
    }
  }
}

results.sort((a, b) => b.ratio * 1000 + b.jsonish - (a.ratio * 1000 + a.jsonish));
for (const r of results.slice(0, 6)) {
  console.log(
    `\nrevSym=${r.revSym} revByte=${r.revByte} groupRev=${r.groupReverse} shift=${r.shiftBits} ` +
      `可读率=${(r.ratio * 100).toFixed(1)}% jsonish=${r.jsonish}`,
  );
  console.log('  ' + JSON.stringify(r.s.slice(0, 200)));
}
