// diff_plain.mjs —— 离线 seg8 明文 vs 浏览器 seg8 明文，逐字段 diff
import { readFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();

const s = createSigner({
  sdk: 'v014_inject.js',
  fingerprint: creds.fp,
  token: creds.token,
  appId: creds.appId,
  ua: creds.ua,
  cookies: cookie,
  bundlePath: 'captures/env_bundle.json',
  verbose: true,
});

const win = s.win;
const out = s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: '{"page":1}', t: Date.now() });
const seg8 = String(out.h5st).split(';')[7];
console.log('离线 seg8 len =', seg8.length);

const enc = win.__ENC || [];
const big = enc.map(String).filter((x) => x.length > 200).sort((a, b) => b.length - a.length);
console.log('捕获到的大明文条数 =', big.length, ' 最长 =', big[0] ? big[0].length : 0);
if (!big.length) process.exit(1);

// 浏览器侧明文（上一轮由 MCP 注入探针抓到，写入文件）
let browserPlain = '';
try {
  browserPlain = readFileSync('captures/browser_plain.json', 'utf8').trim();
} catch { /* ignore */ }

const ours = JSON.parse(big[0]);
console.log('\n=== 离线明文 ===');
console.log(JSON.stringify(ours, null, 1));

if (browserPlain) {
  const theirs = JSON.parse(browserPlain);
  const keys = new Set([...Object.keys(ours), ...Object.keys(theirs)]);
  console.log('\n字段     浏览器                    离线                      一致');
  console.log('-'.repeat(88));
  for (const k of keys) {
    const a = JSON.stringify(theirs[k]);
    const b = JSON.stringify(ours[k]);
    const same = a === b;
    if (!same || k === 'extend') console.log(`${k.padEnd(9)} ${String(a).slice(0, 25).padEnd(26)} ${String(b).slice(0, 25).padEnd(26)} ${same ? '✓' : '✗'}`);
  }
}
