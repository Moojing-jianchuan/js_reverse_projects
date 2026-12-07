// seg8_decode.mjs —— seg8 = 自定义 base64(压缩(JSON)) ？尝试解码并还原明文
import zlib from 'node:zlib';
import { createSigner, feedParams } from './signer.mjs';

const s = createSigner({ verbose: true });
const win = s.win;
const long = [];
const origJoin = win.Array.prototype.join;
win.Array.prototype.join = function (sep) {
  const r = origJoin.apply(this, arguments);
  if (typeof r === 'string' && r.length === 756) long.push(r);
  return r;
};
const seg = String(s.signSync(feedParams(1)).h5st).split(';');
const seg8 = seg[7];
const uniq = [...new Set(long)];
const A = uniq.find((x) => x !== seg8) || null;

const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** 自定义字母表的 base64 解码 */
function decodeWith(alphabet, str) {
  const map = new Map([...alphabet].map((c, i) => [c, i]));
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

/** 4 字符块内反转（对应观察到的组内字节序差异） */
const revBlocks = (str, n = 4) => {
  let out = '';
  for (let i = 0; i < str.length; i += n) out += str.slice(i, i + n).split('').reverse().join('');
  return out;
};

function tryInflate(buf) {
  const attempts = [
    ['inflateSync', () => zlib.inflateSync(buf)],
    ['inflateRawSync', () => zlib.inflateRawSync(buf)],
    ['gunzipSync', () => zlib.gunzipSync(buf)],
  ];
  for (const [name, fn] of attempts) {
    try {
      const r = fn();
      return { name, data: r };
    } catch { /* next */ }
  }
  return null;
}

const candidates = [
  ['seg8 原样', seg8],
  ['seg8 块反转', revBlocks(seg8)],
];
if (A) {
  candidates.push(['另一串原样', A]);
  candidates.push(['另一串块反转', revBlocks(A)]);
}

for (const [name, str] of candidates) {
  const buf = decodeWith(B64URL, str);
  if (!buf) { console.log(`\n[${name}] 含非 base64url 字符，跳过`); continue; }
  console.log(`\n[${name}] 解码 ${buf.length} 字节  head=${buf.subarray(0, 8).toString('hex')}`);
  const inf = tryInflate(buf);
  if (inf) {
    console.log(`  ✅ ${inf.name} 成功，解压后 ${inf.data.length} 字节`);
    console.log('  ' + JSON.stringify(inf.data.toString('utf8').slice(0, 900)));
  } else {
    const txt = buf.toString('utf8');
    const pub = [...txt].filter((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) < 127).length / Math.max(1, txt.length);
    console.log(`  ✗ 解压失败；当文本看可读率=${(pub * 100).toFixed(1)}%  head=${JSON.stringify(txt.slice(0, 120))}`);
  }
}
