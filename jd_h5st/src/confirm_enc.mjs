// confirm_enc.mjs —— 确认 seg8 的自定义编码算法
// 拿 SDK 同一次调用产出的 (明文, seg8) 成对样本，用文章给出的算法重算，逐字节比对
import { readFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const CHARSET_527 = 'hgfedcbaZYXWVUTSRQPONMLKJIHGFEDCBA-_9876543210zyxwvutsrqponmlkji';
const CHARSET_53 = 'RQPONMLKJIHGFEDCBA-_9876543210zyxwvutsrqponmlkjihgfedcbaZYXWVUTS';

/** 文章《京东h5st纯算分析》给出的编码实现 */
function encodeByArticle(str, chars) {
  const bytes = new Uint8Array(str.length + ((3 - (str.length % 3)) % 3));
  for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i) & 0xff;
  const fillCount = bytes.length - str.length || 3;
  bytes.fill(fillCount, str.length);

  const reordered = [];
  for (let i = bytes.length - 1; i >= 0; i -= 3) reordered.push(bytes[i - 2], bytes[i - 1], bytes[i]);

  let result = '';
  for (let i = 0; i < reordered.length; i += 3) {
    const triple = (reordered[i] << 16) | ((reordered[i + 1] || 0) << 8) | (reordered[i + 2] || 0);
    result +=
      chars[(triple >> 18) & 0x3f] +
      chars[(triple >> 12) & 0x3f] +
      (i + 1 < reordered.length ? chars[(triple >> 6) & 0x3f] : '=') +
      (i + 2 < reordered.length ? chars[triple & 0x3f] : '=');
  }
  return Array.from({ length: Math.ceil(result.length / 4) }, (_, i) =>
    result.slice(Math.max(0, result.length - (i + 1) * 4), result.length - i * 4).split('').reverse().join(''),
  ).reverse().join('');
}

const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();

const s = createSigner({
  sdk: 'v014_inject.js',
  ua: creds.ua,
  fingerprint: creds.fp,
  token: creds.token,
  appId: 'b5216',
  cookies: cookie,
  profile: { headChild: 32, bodyChild: 22, plugins: 5, hc: 32 },
  racPath: 'artifacts/js-security-v3-rac.js',
});

const out = s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: '{"page":1}', t: Date.now() });
const seg8 = String(out.h5st).split(';')[7];
const enc = (s.win.__ENC || []).map(String).filter((x) => x.length > 200).sort((a, b) => b.length - a.length);
const plain = enc[0];

console.log('明文 len =', plain.length, ' seg8 len =', seg8.length);

for (const [name, cs] of [['5.2.7 表(文章)', CHARSET_527], ['5.3 表(我从SDK解出)', CHARSET_53]]) {
  const mine = encodeByArticle(plain, cs);
  const same = mine === seg8;
  console.log(`\n[${name}] 重算 len=${mine.length}  与 SDK 一致: ${same ? '✅ 是' : '❌ 否'}`);
  if (!same) {
    let k = 0;
    while (k < Math.min(mine.length, seg8.length) && mine[k] === seg8[k]) k++;
    console.log('  共同前缀 =', k);
    console.log('  SDK :', seg8.slice(Math.max(0, k - 10), k + 26));
    console.log('  重算:', mine.slice(Math.max(0, k - 10), k + 26));
  }
}
try { s.win.close(); } catch { /* ignore */ }
process.exit(0);
