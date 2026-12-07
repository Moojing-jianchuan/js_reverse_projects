// probe_helper_keys.mjs —— 用 Proxy 记录 SDK 对 __JDWEBSIGNHELPER_$DATA__ 的所有读写键
import { readFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const theirs = JSON.parse(readFileSync('captures/browser_plain.json', 'utf8'));
const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();
const UA = 'Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0';

const s = createSigner({
  sdk: 'v014_inject.js', ua: UA, fingerprint: theirs.fp, token: creds.token,
  appId: creds.appId, cookies: cookie, bundlePath: 'captures/env_bundle.json',
  profile: { headChild: 32, bodyChild: 22 },
});
const win = s.win;
const reads = [];
const writes = [];
const store = Object.create(null);
win.__JDWEBSIGNHELPER_$DATA__ = new Proxy(store, {
  get(t, k) { reads.push(String(k)); return t[k]; },
  set(t, k, v) { writes.push(String(k) + ' = ' + JSON.stringify(v).slice(0, 60)); t[k] = v; return true; },
  has(t, k) { return k in t; },
});

s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: '{"page":1}', t: theirs.t });
const enc = (win.__ENC || []).map(String).filter((x) => x.length > 200).sort((a, b) => b.length - a.length);
const plain = JSON.parse(enc[0]);

process.stdout.write('canvas=' + plain.canvas + ' webglFp=' + JSON.stringify(plain.webglFp) + '\n\n');
process.stdout.write('=== 读过的键（去重）===\n');
for (const k of [...new Set(reads)]) process.stdout.write('  ' + k + '\n');
process.stdout.write('\n=== 写过的键 ===\n');
for (const k of writes) process.stdout.write('  ' + k + '\n');
