// gen_offline.mjs —— 用离线签名器生成一份请求参数，写入 captures/req.json
import { readFileSync, writeFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();
const ck = {};
for (const p of cookie.split(';')) {
  const i = p.indexOf('=');
  if (i > 0) ck[p.slice(0, i).trim()] = p.slice(i + 1).trim();
}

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

const body = JSON.stringify({ page: Number(process.argv[2] || 1), pagesize: 25, area: '', source: 'pc-home', kuangjia: 1, notJsonp: true });
const t = Date.now();
const sg = s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body, t });

writeFileSync('captures/req.json', JSON.stringify({
  t, body, h5st: sg.h5st,
  uuid: ck.__jda || '', eid: ck['3AB9D23F7A4B3CSS'] || '',
  ua: creds.ua, cookie,
}, null, 0));

console.log('signed t =', t, ' seg4 ok =', String(sg.h5st).split(';')[3] === creds.token);
try { s.win.close(); } catch { /* ignore */ }
process.exit(0);
