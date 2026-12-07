// final_pack.mjs —— 爆 LSB-first / MSB-first 打包 × 单字节变换
import { readFileSync } from 'node:fs';

const ALPHABET = 'RQPONMLKJIHGFEDCBA-_9876543210zyxwvutsrqponmlkjihgfedcbaZYXWVUTS';
const MAP = new Map([...ALPHABET].map((c, i) => [c, i]));

const seg8 = readFileSync('captures/browser_linux.txt', 'utf8').trim().split('|')[2].split(';')[7];
const vals = [...seg8].map((c) => MAP.get(c));
if (vals.some((v) => v === undefined)) { console.log('表外字符'); process.exit(1); }

/** MSB-first: 6 位顺序拼到大端 */
function packMSB(list) {
  const out = [];
  let buf = 0;
  let bits = 0;
  for (const v of list) {
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >> bits) & 0xff);
    }
  }
  return Buffer.from(out);
}

/** LSB-first: 每 6 位值按低位在前拼，字节也低位在前 */
function packLSB(list) {
  const out = [];
  let buf = 0;
  let bits = 0;
  for (const v of list) {
    buf |= v << bits;
    bits += 6;
    while (bits >= 8) {
      out.push(buf & 0xff);
      buf >>= 8;
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

const json = '{}":,.0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_/ ';
function score(buf) {
  const s = buf.toString('latin1');
  let hits = 0;
  for (const c of s) if (json.includes(c)) hits++;
  return { ratio: hits / s.length, s };
}

const results = [];
for (const [pname, pack] of [['MSB', packMSB], ['LSB', packLSB]]) {
  const base = pack(vals);
  // 原样
  results.push({ pname, tf: 'raw', ...score(base) });
  // 单字节 XOR / 加法
  for (let k = 0; k < 256; k++) {
    const x = Buffer.from(base.map((b) => b ^ k));
    results.push({ pname, tf: 'xor' + k, ...score(x) });
    const a = Buffer.from(base.map((b) => (b + k) & 0xff));
    results.push({ pname, tf: 'add' + k, ...score(a) });
  }
  // 位置 XOR
  for (let k = 0; k < 256; k += 1) {
    if (k % 37) continue;
    const x = Buffer.from(base.map((b, i) => b ^ ((k + i) & 0xff)));
    results.push({ pname, tf: 'xoridx' + k, ...score(x) });
  }
}

results.sort((a, b) => b.ratio - a.ratio);
for (const r of results.slice(0, 8)) {
  console.log(`${r.pname} ${String(r.tf).padEnd(10)} 命中率=${(r.ratio * 100).toFixed(1)}%`);
  console.log('   ' + JSON.stringify(r.s.slice(0, 150)));
}
