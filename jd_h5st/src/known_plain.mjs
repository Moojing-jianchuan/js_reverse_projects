// known_plain.mjs —— 用已知明文反解 seg8 的位打包变换
// 思路：把每个环境字段设成唯一标记串 → 签名 → 用还原的字母表解码 → 在字节流里找标记
import { readFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const ALPHABET = 'RQPONMLKJIHGFEDCBA-_9876543210zyxwvutsrqponmlkjihgfedcbaZYXWVUTS';
const MAP = new Map([...ALPHABET].map((c, i) => [c, i]));

function decodeBytes(str) {
  const out = [];
  let buf = 0;
  let bits = 0;
  for (const ch of str) {
    const v = MAP.get(ch);
    if (v === undefined) return null;
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >> bits) & 0xff);
    }
  }
  return Buffer.from(out);
}

const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();

// 每个字段用唯一、可辨识的标记
const UA = 'ZZUAzz1111111111111111111111111111111111';
const s = createSigner({
  ua: UA,
  fingerprint: creds.fp,
  token: creds.token,
  appId: creds.appId,
  cookies: cookie,
  profile: { scrollMaxX: 0, scrollMaxY: 1234567, screenX: 0, screenY: 0 },
  bundlePath: null,
});
const win = s.win;
const M = (obj, k, v) => { try { Object.defineProperty(obj, k, { get: () => v, configurable: true }); } catch {} };
M(win.navigator, 'platform', 'ZZPLATFORMzz');
M(win.navigator, 'oscpu', 'ZZOSCPUzz');
M(win.navigator, 'hardwareConcurrency', 37);
M(win.navigator, 'deviceMemory', 41);
M(win.navigator, 'language', 'ZZLANGzz');
M(win.navigator, 'languages', ['ZZLANGzz']);
M(win.screen, 'width', 31111);
M(win.screen, 'height', 32222);
M(win, 'innerWidth', 33333);
M(win, 'innerHeight', 34444);

const seg = String(s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: '{"page":1}', t: Date.now() }).h5st).split(';');
const seg8 = seg[7];
const buf = decodeBytes(seg8);
console.log('seg8 len =', seg8.length, ' 解码字节数 =', buf ? buf.length : -1);
if (!buf) process.exit(1);

console.log('hex head =', buf.subarray(0, 40).toString('hex'));
console.log('latin1  =', JSON.stringify(buf.toString('latin1').slice(0, 120)));

// 在字节流里找标记
const marks = ['ZZUAzz', 'ZZPLATFORMzz', 'ZZOSCPUzz', 'ZZLANGzz'];
for (const m of marks) {
  const idx = buf.indexOf(Buffer.from(m, 'latin1'));
  console.log(`标记 ${m.padEnd(14)} 原样出现位置 = ${idx}`);
}
// 数值标记（小端/大端 4 字节）
for (const n of [31111, 32222, 33333, 34444, 37, 41, 1234567]) {
  const be = Buffer.alloc(4); be.writeUInt32BE(n);
  const le = Buffer.alloc(4); le.writeUInt32LE(n);
  const b2 = Buffer.from([(n >> 8) & 0xff, n & 0xff]);
  console.log(`数值 ${String(n).padEnd(8)} BE@${buf.indexOf(be)} LE@${buf.indexOf(le)} 2B@${buf.indexOf(b2)}`);
}
