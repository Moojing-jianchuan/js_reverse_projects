// signsrv.mjs —— 本地签名服务：页面从这里拿到"刚签好"的 URL，实现 0 延迟发送
// 目的：分离两个候选根因
//   A) seg8 环境载荷内容不对     B) Node 的 TLS/HTTP2 指纹不被 h5st 网关接受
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
console.log('[signsrv] signer', JSON.stringify(signer.info));

let counter = 0;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  res.setHeader('Access-Control-Allow-Origin', 'https://www.jd.com');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Cache-Control', 'no-store');

  if (u.pathname === '/next') {
    // 每次给一个不同 page，避免重复值
    counter += 1;
    const page = 10 + (counter % 40);
    const p = feedParams(page);
    const signed = signer.signSync(p);
    const url = buildUrl({ body: p.body, t: p.t, h5st: signed.h5st }, cookie);
    const seg = String(signed.h5st).split(';');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(url);
    console.log(`[signsrv] /next page=${page} t=${p.t} seg4=${seg[3].slice(0, 22)} seg8len=${seg[7].length}`);
    return;
  }
  res.statusCode = 404;
  res.end('not found');
});

server.listen(8899, '127.0.0.1', () => console.log('[signsrv] listening http://127.0.0.1:8899'));
