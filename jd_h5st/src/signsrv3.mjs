// signsrv3.mjs —— 0 延迟分段替换实验服
//   GET  /next?mode=offline : 纯离线签名（对照）
//   GET  /next?mode=seg8    : 离线签名 + 浏览器回传的 seg8
//   POST /capture (text/plain body = 浏览器 signSync 产出的完整 h5st)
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
console.log('[srv3] signer', JSON.stringify(signer.info));

let browserSeg = null; // 浏览器侧的 10 段
let counter = 0;

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', 'https://www.jd.com');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Cache-Control', 'no-store');
}

const server = http.createServer((req, res) => {
  cors(res);
  const u = new URL(req.url, 'http://127.0.0.1');

  if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }

  if (req.method === 'POST' && u.pathname === '/capture') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const h5st = body.trim();
      browserSeg = h5st.split(';');
      console.log(`[srv3] 收到浏览器 h5st: 段数=${browserSeg.length} seg8len=${browserSeg[7]?.length}`);
      res.setHeader('Content-Type', 'text/plain');
      res.end('ok');
    });
    return;
  }

  if (u.pathname === '/next') {
    const mode = u.searchParams.get('mode') || 'offline';
    counter += 1;
    const page = 30 + (counter % 50);
    const p = feedParams(page);
    const h5st = String(signer.signSync(p).h5st);
    const seg = h5st.split(';');
    const segOut = seg.slice();

    if (mode === 'seg8') {
      if (!browserSeg) { res.statusCode = 409; res.end('no browser sample yet'); return; }
      segOut[7] = browserSeg[7];
      segOut[8] = browserSeg[8];
      segOut[9] = browserSeg[9];
    }

    const url = buildUrl({ body: p.body, t: p.t, h5st: segOut.join(';') }, cookie);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(mode + '|' + url);
    console.log(`[srv3] /next mode=${mode} page=${page} tokened=${seg[3].slice(0, 20)} seg8len=${segOut[7].length}`);
    return;
  }

  res.statusCode = 404;
  res.end('nf');
});

server.listen(8899, '127.0.0.1', () => console.log('[srv3] listening 127.0.0.1:8899'));
