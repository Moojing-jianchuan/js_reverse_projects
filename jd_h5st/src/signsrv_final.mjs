// signsrv_final.mjs —— 纯协议链路里的"签名服务"：Python 来取，Node 出 h5st
//   GET /sign?page=N  ->  {"t":…,"body":"…","h5st":"…"}
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();

const signer = createSigner({
  sdk: 'js_security_v3_0.1.4.js',
  ua: creds.ua,                    // 关键：与 seg8 里的 sua 保持一致
  fingerprint: creds.fp,
  token: creds.token,
  appId: 'b5216',
  cookies: cookie,
  profile: { headChild: 32, bodyChild: 22, plugins: 5, hc: 32 },
  racPath: 'artifacts/js-security-v3-rac.js',
});
console.log('[sign] ready', JSON.stringify(signer.info));

http
  .createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname !== '/sign') { res.statusCode = 404; res.end('nf'); return; }
    const page = Number(u.searchParams.get('page') || 1);
    const pagesize = Number(u.searchParams.get('pagesize') || 25);
    const body = JSON.stringify({ page, pagesize, area: '', source: 'pc-home', kuangjia: 1, notJsonp: true });
    const t = Date.now();
    try {
      const sg = signer.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body, t });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ t, body, h5st: sg.h5st }));
    } catch (e) {
      res.statusCode = 500;
      res.end(JSON.stringify({ error: String(e && e.message) }));
    }
  })
  .listen(8903, '127.0.0.1', () => console.log('[sign] listening 8903'));
