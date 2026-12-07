// seg8_brute.mjs —— 系统性爆破 seg8 的编码/加密层
// 目标：得到合法 JSON 或 zlib 流
import zlib from 'node:zlib';
import { readFileSync } from 'node:fs';

const sample = readFileSync('captures/browser_sample.txt', 'utf8').trim();
const seg8 = sample.split('|')[2].split(';')[7];

const LOWER_FIRST = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const UPPER_FIRST = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

const TAILS = ['+/', '-_', '_/', '/-', '-+', '+-', '78', '8-', '-8'];
const alphabets = [];
for (const base of [LOWER_FIRST, UPPER_FIRST]) {
  for (const tail of TAILS) alphabets.push(base + tail);
}
// 反向
for (const base of [LOWER_FIRST, UPPER_FIRST]) {
  for (const tail of ['+/', '-_']) alphabets.push([...base].reverse().join('') + tail);
}

function decode(str, alphabet) {
  const map = new Map();
  [...alphabet].forEach((c, i) => map.set(c, i));
  const bytes = [];
  let buf = 0;
  let bits = 0;
  for (const ch of str) {
    const v = map.get(ch);
    if (v === undefined) return null;
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buf >> bits) & 0xff);
    }
  }
  return Buffer.from(bytes);
}

const rev4 = (s) => {
  let o = '';
  for (let i = 0; i < s.length; i += 4) o += s.slice(i, i + 4).split('').reverse().join('');
  return o;
};

const printableRatio = (buf) => {
  let n = 0;
  for (const b of buf) if (b >= 32 && b < 127) n++;
  return n / Math.max(1, buf.length);
};

function score(buf) {
  // zlib?
  for (const [name, fn] of [['inflate', () => zlib.inflateSync(buf)], ['raw', () => zlib.inflateRawSync(buf)], ['gunzip', () => zlib.gunzipSync(buf)]]) {
    try {
      const r = fn();
      return { kind: 'zlib:' + name, out: r, score: 1 };
    } catch { /* next */ }
  }
  // 单字节密钥：以 '{' 或 '[' 或 'x' (0x78) 开头
  const best = [];
  for (const guess of [0x7b, 0x5b, 0x78, 0x1f, 0x08]) {
    const k = buf[0] ^ guess;
    const x = Buffer.from(buf.map((b) => b ^ k));
    best.push({ k, r: printableRatio(x), buf: x });
  }
  best.sort((a, b) => b.r - a.r);
  const top = best[0];
  return { kind: 'xor_key=0x' + top.k.toString(16), out: top.buf, score: top.r };
}

const seen = new Set();
let hits = 0;
for (const al of alphabets) {
  for (const [order, str] of [['normal', seg8], ['rev4', rev4(seg8)]]) {
    const buf = decode(str, al);
    if (!buf) continue;
    const r = score(buf);
    const key = al + '|' + order + '|' + r.kind;
    if (seen.has(key)) continue;
    seen.add(key);
    if (r.score > 0.95 || r.kind.startsWith('zlib')) {
      hits++;
      console.log(`\n>>> 候选: alphabet="${al}" order=${order} => ${r.kind} score=${r.score.toFixed(3)}`);
      const txt = r.out.toString('utf8');
      console.log('    ' + JSON.stringify(txt.slice(0, 400)));
      if (hits >= 8) { console.log('\n(已得 8 条候选，停止)'); process.exit(0); }
    }
  }
}
if (!hits) {
  console.log('本轮无命中。基线对照：');
  const buf = decode(seg8, UPPER_FIRST + '-_');
  if (buf) console.log('  标准base64url解码 head=', buf.subarray(0, 12).toString('hex'), 'printable=', printableRatio(buf).toFixed(3));
}
