// live_test.mjs —— 用新会话凭据 + 离线签名 发一次 pc_home_feed，判定服务端是否接受
import { readFileSync, writeFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const kv = {};
for (const line of readFileSync('captures/creds_live.txt', 'utf8').split('\n')) {
  const i = line.indexOf('=');
  if (i > 0) kv[line.slice(0, i).trim()] = line.slice(i + 1).trim();
}
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();
const ck = {};
for (const p of cookie.split(';')) {
  const i = p.indexOf('=');
  if (i > 0) ck[p.slice(0, i).trim()] = p.slice(i + 1).trim();
}

// 用新会话的 fp/token 重写缓存
writeFileSync('captures/creds.json', JSON.stringify({ fp: kv.FP, token: kv.TOK, appId: 'b5216', ua: kv.UA }, null, 2) + '\n');
const st = JSON.parse(readFileSync('captures/storage.json', 'utf8'));
st.fp = kv.FP;
st.WQ_dy2_tk_algo = kv.ALGO;
st.WQ_dy2_vk = kv.VK;
st.WQ_gather_cv1 = kv.CV1;
st['3AB9D23F7A4B3CSS'] = kv.EID;
writeFileSync('captures/storage.json', JSON.stringify(st, null, 2) + '\n');

console.log('fp   =', kv.FP);
console.log('ua   =', kv.UA);
console.log('algo =', String(kv.ALGO).length, 'chars  eid =', String(kv.EID).length);

// 关键：不传 env_bundle（那是旧 linux 会话的值），只用 env.mjs + 新会话 UA
const s = createSigner({
  sdk: 'js_security_v3_0.1.4.js',
  ua: kv.UA,
  fingerprint: kv.FP,
  token: kv.TOK,
  appId: 'b5216',
  cookies: cookie,
  profile: { headChild: 32, bodyChild: 22 },
  racPath: 'artifacts/js-security-v3-rac.js',
  verbose: true,
});
console.log('info :=', JSON.stringify(s.info));

// 取 h5st
const body = JSON.stringify({ page: 1, pagesize: 25, area: '', source: 'pc-home', kuangjia: 1, notJsonp: true });
const t = Date.now();
const signed = s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body, t });
const seg = String(signed.h5st).split(';');
console.log('\nseg4 =', seg[3].slice(0, 24), '==', kv.TOK.slice(0, 24), '?', seg[3] === kv.TOK);
console.log('seg8 len =', seg[7].length);

const qs = new URLSearchParams({
  appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0',
  t: String(t), uuid: ck.__jda || '', body, functionId: 'pc_home_feed',
  h5st: signed.h5st, 'x-api-eid-token': ck['3AB9D23F7A4B3CSS'] || '', loginType: '3',
});
const WL = ['__jda', '__jdb', '__jdc', '__jdv', '__jdu', '3AB9D23F7A4B3CSS', '3AB9D23F7A4B3C9B',
  'sdtoken', 'PCSYCityID', 'areaId', 'ipLoc-djd', 'wlfstk_smdl', 'shshshfpa', 'shshshfpx', 'shshshfpb'];
const cookieHeader = WL.filter((k) => ck[k]).map((k) => `${k}=${ck[k]}`).join('; ');

const r = await fetch('https://api.m.jd.com/?' + qs.toString(), {
  headers: {
    'User-Agent': kv.UA,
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
  const j = JSON.parse(txt);
  code = j.code;
  items = ((j.data && (j.data.feedList || j.data.list)) || []).length;
} catch { /* ignore */ }

console.log('\n=== 结果 ===');
console.log('HTTP =', r.status, ' bytes =', txt.length, ' code =', code, ' items =', items);
if (txt.length) console.log('head:', txt.slice(0, 220));

try { s.win.close(); } catch { /* ignore */ }
process.exit(0);
