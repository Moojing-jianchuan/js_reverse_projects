// signsrv4.mjs —— 只替换单段的隔离实验服
//   POST /capture   body = JSON { t, body, h5st }   （浏览器刚签出的样本）
//   GET  /next?mode=offline : 纯离线值
//   GET  /next?mode=seg5    : 浏览器值，仅把 seg5 换成离线算的签名
//   GET  /next?mode=seg8    : 离线值，seg8/9/10 用浏览器的
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createSigner, feedParams } from './signer.mjs';
import { buildUrl } from './collect.mjs';

const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();

const signer = createSigner({
  fingerprint: creds.fp,
  token: creds.token,
  appId: creds.appId,
  ua: creds.ua,
  verbose: true,
});
console.log('[srv4] signer', JSON.stringify(signer.info));

let cap = null; // { t, body, seg[] }
let counter = 0;

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', 'https://www.jd.com');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Cache-Control', 'no-store');
}

http
  .createServer((req, res) => {
    cors(res);
    const u = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }

    if (req.method === 'POST' && u.pathname === '/capture') {
      let b = '';
      req.on('data', (c) => (b += c));
      req.on('end', () => {
        const j = JSON.parse(b);
        cap = { t: Number(j.t), body: j.body, seg: String(j.h5st).split(';') };
        console.log(`[srv4] capture t=${cap.t} seg5=${cap.seg[4].slice(0, 16)} seg8len=${cap.seg[7].length}`);
        res.setHeader('Content-Type', 'text/plain');
        res.end('ok');
      });
      return;
    }

    if (u.pathname === '/next') {
      const mode = u.searchParams.get('mode') || 'offline';
      counter += 1;

      if (mode === 'seg5') {
        if (!cap) { res.statusCode = 409; res.end('no capture'); return; }
        // 用浏览器的 t/body 让离线签名器算出 seg5
        const p = {
          appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0',
          functionId: 'pc_home_feed', body: cap.body, t: cap.t,
        };
        const ours = String(signer.signSync(p).h5st).split(';');
        const seg = cap.seg.slice();
        seg[4] = ours[4];
        const url = buildUrl({ body: cap.body, t: cap.t, h5st: seg.join(';') }, cookie);
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('seg5|' + url);
        console.log(`[srv4] seg5 mode: browser=${cap.seg[4].slice(0, 12)} ours=${ours[4].slice(0, 12)}`);
        return;
      }

      if (mode === 'seg8') {
        if (!cap) { res.statusCode = 409; res.end('no capture'); return; }
        // 口径：seg1..seg7、seg10 全用浏览器的，只把 seg8 换成离线算出的环境段
        const p = { appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: cap.body, t: cap.t };
        const ours = String(signer.signSync(p).h5st).split(';');
        const seg = cap.seg.slice();
        seg[7] = ours[7];
        const url = buildUrl({ body: cap.body, t: cap.t, h5st: seg.join(';') }, cookie);
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('seg8only|' + url);
        console.log(`[srv4] seg8 mode: browser seg8=${cap.seg[7].slice(0, 18)} ours=${ours[7].slice(0, 18)}`);
        return;
      }

      // offline
      const page = 40 + (counter % 50);
      const p = feedParams(page);
      const url = buildUrl({ body: p.body, t: p.t, h5st: String(signer.signSync(p).h5st) }, cookie);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('offline|' + url);
      return;
    }

    res.statusCode = 404;
    res.end('nf');
  })
  .listen(8899, '127.0.0.1', () => console.log('[srv4] listening 127.0.0.1:8899'));
