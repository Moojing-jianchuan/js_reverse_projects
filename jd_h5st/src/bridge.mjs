// bridge.mjs —— 决定性实验：页面签名 → 本地服务立刻用 Node 发出
//   POST /sign  body = JSON { t, body, h5st, uuid, eid }
//   立即用 Node 的 fetch 发 api.m.jd.com，把结果回给页面
// 目的：0 延迟 + 浏览器真实 h5st + Node 传输
//   200 → 传输没问题，问题在内容（我们的 seg8）
//   403 → 传输（TLS/HTTP2 指纹）才是墙
import http from 'node:http';
import { readFileSync } from 'node:fs';

const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();
const ck = {};
for (const p of cookie.split(';')) {
  const i = p.indexOf('=');
  if (i > 0) ck[p.slice(0, i).trim()] = p.slice(i + 1).trim();
}
const WL = ['__jda', '__jdb', '__jdc', '__jdv', '__jdu', '3AB9D23F7A4B3CSS', '3AB9D23F7A4B3C9B',
  'sdtoken', 'PCSYCityID', 'areaId', 'ipLoc-djd', 'wlfstk_smdl', 'shshshfpa', 'shshshfpx', 'shshshfpb'];
const cookieHeader = WL.filter((k) => ck[k]).map((k) => `${k}=${ck[k]}`).join('; ');
const ua = JSON.parse(readFileSync('captures/creds.json', 'utf8')).ua;

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', 'https://www.jd.com');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }

  if (req.method === 'POST' && req.url.startsWith('/sign')) {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      const t0 = Date.now();
      try {
        const j = JSON.parse(raw);
        const qs = new URLSearchParams({
          appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0',
          t: String(j.t), uuid: j.uuid || ck.__jda, body: j.body,
          functionId: 'pc_home_feed', h5st: j.h5st,
          'x-api-eid-token': j.eid || ck['3AB9D23F7A4B3CSS'], loginType: '3',
        });
        const r = await fetch('https://api.m.jd.com/?' + qs.toString(), {
          headers: {
            'User-Agent': ua,
            accept: 'application/json, text/plain, */*',
            'accept-language': 'zh-CN,zh;q=0.9',
            'accept-encoding': 'gzip, deflate, br, zstd',
            'x-referer-page': 'https://www.jd.com/',
            'x-rp-client': 'h5_2.2.0',
            origin: 'https://www.jd.com',
            connection: 'keep-alive',
            referer: 'https://www.jd.com/',
            cookie: cookieHeader,
            'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors', 'sec-fetch-site': 'same-site',
          },
        });
        const txt = await r.text();
        let code = null;
        let items = -1;
        try {
          const p = JSON.parse(txt);
          code = p.code;
          items = ((p.data && (p.data.feedList || p.data.list)) || []).length;
        } catch { /* ignore */ }
        const out = { http: r.status, bytes: txt.length, code, items, ageMs: Date.now() - Number(j.t), wallMs: Date.now() - t0 };
        console.log('[bridge]', JSON.stringify(out));
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(out));
      } catch (e) {
        console.log('[bridge] ERR', e.message);
        res.statusCode = 500;
        res.end(JSON.stringify({ error: String(e.message) }));
      }
    });
    return;
  }
  res.statusCode = 404;
  res.end('nf');
});

server.listen(8901, '127.0.0.1', () => console.log('[bridge] listening 127.0.0.1:8901  ua=' + ua.slice(0, 50)));

