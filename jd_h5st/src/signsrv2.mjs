// signsrv2.mjs —— 分段替换实验：定位 h5st 里究竟是哪一段导致被拒
// v0: 纯离线值（对照，预期 403）
// v1: 离线值 + 浏览器 seg8
// v2: 离线值 + 浏览器 seg8 + seg9 + seg10
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';
import { buildUrl } from './collect.mjs';

const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();
const sample = readFileSync('captures/browser_sample.txt', 'utf8').trim();
const i1 = sample.indexOf('|');
const i2 = sample.indexOf('|', i1 + 1);
const bT = Number(sample.slice(0, i1));
const bBody = sample.slice(i1 + 1, i2);
const bSeg = sample.slice(i2 + 1).split(';');

const signer = createSigner({ fingerprint: creds.fp, token: creds.token, appId: creds.appId, ua: creds.ua, verbose: true });
console.log('[srv2] signer', JSON.stringify(signer.info));
console.log('[srv2] browser seg8 len =', bSeg[7].length, ' seg9 =', bSeg[8].slice(0, 16));
console.log('[srv2] browser seg1 =', bSeg[0], ' seg7 =', bSeg[6]);

function variants(page) {
  const t = Date.now();
  const p = {
    appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0',
    functionId: 'pc_home_feed',
    body: JSON.stringify({ page, pagesize: 25, area: '', source: 'pc-home', kuangjia: 1, notJsonp: true }),
    t,
  };
  const o = String(signer.signSync(p).h5st).split(';');

  const mk = (name, seg) => ({
    name,
    url: buildUrl({ body: p.body, t, h5st: seg.join(';') }, cookie),
    seg,
  });

  const v0 = o.slice();
  const v1 = o.slice(); v1[7] = bSeg[7];
  const v2 = o.slice(); v2[7] = bSeg[7]; v2[8] = bSeg[8]; v2[9] = bSeg[9];
  const v3 = o.slice(); v3[3] = bSeg[3]; v3[7] = bSeg[7]; v3[8] = bSeg[8]; v3[9] = bSeg[9];

  return [mk('v0_offline', v0), mk('v1_seg8', v1), mk('v2_seg8_9_10', v2), mk('v3_tok_seg8_9_10', v3)];
}

let n = 0;
http
  .createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', 'https://www.jd.com');
    res.setHeader('Cache-Control', 'no-store');
    const page = 21 + (n % 30);
    const vs = variants(page);
    const v = vs[n % vs.length];
    n += 1;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(v.name + '|' + v.url);
    console.log(`[srv2] #${n} page=${page} variant=${v.name} seg8len=${v.seg[7].length}`);
  })
  .listen(8899, '127.0.0.1', () => console.log('[srv2] listening http://127.0.0.1:8899'));
