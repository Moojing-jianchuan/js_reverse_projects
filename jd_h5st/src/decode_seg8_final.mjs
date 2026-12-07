// decode_seg8_final.mjs —— 用还原出的字母表解 seg8
import zlib from 'node:zlib';
import { readFileSync } from 'node:fs';

const ALPHABET = 'RQPONMLKJIHGFEDCBA-_9876543210zyxwvutsrqponmlkjihgfedcbaZYXWVUTS';
const MAP = new Map([...ALPHABET].map((c, i) => [c, i]));

function decode(str) {
  const bytes = [];
  let buf = 0;
  let bits = 0;
  for (const ch of str) {
    const v = MAP.get(ch);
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

// 样本：浏览器真实 seg8
const samples = [];
const braw = readFileSync('captures/browser_linux.txt', 'utf8').trim().split('|');
samples.push(['browser_linux', braw[2].split(';')[7]]);
try {
  const s2 = readFileSync('captures/browser_sample.txt', 'utf8').trim().split('|');
  samples.push(['browser_prev', s2[2].split(';')[7]]);
} catch { /* ignore */ }
try {
  const s3 = readFileSync('captures/live.txt', 'utf8').trim().split('|');
  samples.push(['live', s3[2].split(';')[7]]);
} catch { /* ignore */ }

for (const [name, seg8] of samples) {
  for (const [label, str] of [['原样', seg8], ['4字符块反转', rev4(seg8)]]) {
    const buf = decode(str);
    if (!buf) { console.log(`[${name}/${label}] 含表外字符`); continue; }
    let out = null;
    for (const [n, fn] of [
      ['inflate', () => zlib.inflateSync(buf)],
      ['raw', () => zlib.inflateRawSync(buf)],
      ['gunzip', () => zlib.gunzipSync(buf)],
    ]) {
      try { out = { how: n, data: fn() }; break; } catch { /* next */ }
    }
    if (out) {
      console.log(`\n[${name}/${label}] ✅ ${out.how} 成功 ${out.data.length} 字节`);
      console.log(out.data.toString('utf8').slice(0, 1200));
    } else {
      const txt = buf.toString('utf8');
      const pr = [...txt].filter((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) < 127).length / Math.max(1, txt.length);
      console.log(`\n[${name}/${label}] ✗ 未解压  hex=${buf.subarray(0, 12).toString('hex')} 可读率=${(pr * 100).toFixed(0)}%`);
      console.log('   ' + JSON.stringify(txt.slice(0, 160)));
    }
  }
}
