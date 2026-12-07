// collect.mjs — 京东首页商品数据采集（离线补环境签名 + 直接 HTTP）
// 用法： node src/collect.mjs --pages 1-5 --out data/feed.jsonl
import { readFileSync, mkdirSync, appendFileSync, existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSigner, feedParams, UA } from './signer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

export const UUID_FALLBACK = '76161171.1796397277381734523038.1796397277.1796397277.1796397277.1';

function parseArgs(argv) {
  const a = {
    pages: '1-1',
    out: 'data/feed.jsonl',
    cookie: 'captures/cookie_jd.txt',
    creds: 'captures/creds.json',
    delay: 1200,
    pagesize: 25,
  };
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i].replace(/^--/, '');
    if (k in a) a[k] = argv[i + 1];
  }
  a.pagesize = Number(a.pagesize);
  a.delay = Number(a.delay);
  return a;
}

function range(spec) {
  const out = [];
  for (const part of String(spec).split(',')) {
    const m = part.match(/^(\d+)-(\d+)$/);
    if (m) { for (let i = +m[1]; i <= +m[2]; i++) out.push(i); }
    else if (/^\d+$/.test(part)) out.push(+part);
  }
  return [...new Set(out)].sort((x, y) => x - y);
}

/** 解析 Cookie 头 -> 键值表 */
export function parseCookies(header = '') {
  const m = {};
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i > 0) m[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return m;
}

/**
 * 从 Cookie 推导请求必需的两项（由浏览器成功请求与本地请求的对照实验得出）：
 *   uuid            = __jda 的值
 *   x-api-eid-token = 3AB9D23F7A4B3CSS 的值
 */
export function sessionIdentity(cookieHeader) {
  const c = parseCookies(cookieHeader);
  return {
    uuid: c.__jda || UUID_FALLBACK,
    eid: c['3AB9D23F7A4B3CSS'] || '',
  };
}

/**
 * 浏览器向 api.m.jd.com 只发送这 14 个 Cookie。
 * 若把 passport.jd.com 域下的 JSESSIONID / guid / qr_p / _t 也发过去，
 * 与真实浏览器行为不符，会被判为脚本重放（实测 403）。
 */
export const API_COOKIE_WHITELIST = [
  '__jda', '__jdb', '__jdc', '__jdv', '__jdu',
  '3AB9D23F7A4B3CSS', '3AB9D23F7A4B3C9B', 'sdtoken',
  'PCSYCityID', 'areaId', 'ipLoc-djd', 'wlfstk_smdl',
  'shshshfpa', 'shshshfpx', 'shshshfpb',
];

export function apiCookieHeader(cookieHeader) {
  const c = parseCookies(cookieHeader);
  return API_COOKIE_WHITELIST.filter((k) => c[k]).map((k) => `${k}=${c[k]}`).join('; ');
}

export function buildUrl({ body, t, h5st }, cookieHeader = '') {
  const { uuid, eid } = sessionIdentity(cookieHeader);
  const qs = new URLSearchParams({
    appid: 'www-jd-com',
    client: 'pc',
    clientVersion: '1.0.0',
    t: String(t),
    uuid,
    body,
    functionId: 'pc_home_feed',
    h5st,
    'x-api-eid-token': eid,
    loginType: '3',
  });
  return 'https://api.m.jd.com/?' + qs.toString();
}

export async function fetchPage(signer, page, { pagesize, cookie, ua = UA }) {
  const p = feedParams(page, { pagesize });
  const signed = signer.signSync(p);
  const url = buildUrl({ body: p.body, t: p.t, h5st: signed.h5st }, cookie);
  const headers = {
    'User-Agent': ua,
    accept: 'application/json, text/plain, */*',
    'accept-language': 'zh-CN,zh;q=0.9',
    'accept-encoding': 'gzip, deflate, br, zstd',
    'x-referer-page': 'https://www.jd.com/',
    'x-rp-client': 'h5_2.2.0',
    origin: 'https://www.jd.com',
    connection: 'keep-alive',
    referer: 'https://www.jd.com/',
    cookie: apiCookieHeader(cookie),
    'sec-fetch-dest': 'empty',
    'sec-fetch-mode': 'cors',
    'sec-fetch-site': 'same-site',
  };
  if (cookie) headers.cookie = apiCookieHeader(cookie);
  const r = await fetch(url, { headers });
  const txt = await r.text();
  let parsed = null;
  try { parsed = JSON.parse(txt); } catch { /* ignore */ }
  return {
    page,
    http: r.status,
    bytes: txt.length,
    h5st: signed.h5st,
    t: p.t,
    body: p.body,
    json: parsed,
    raw: txt,
  };
}

if (process.argv[1] && process.argv[1].endsWith('collect.mjs')) {
  const args = parseArgs(process.argv.slice(2));

  const cookiePath = path.resolve(ROOT, args.cookie);
  const cookie = existsSync(cookiePath) ? readFileSync(cookiePath, 'utf8').trim() : '';

  const outPath = path.resolve(ROOT, args.out);
  mkdirSync(path.dirname(outPath), { recursive: true });

  // 凭据（fp / token / ua）优先取页面桥接导出的 creds.json，缺失则回退内置默认
  let creds = null;
  const credsPath = path.resolve(ROOT, args.creds);
  if (existsSync(credsPath)) {
    try { creds = JSON.parse(readFileSync(credsPath, 'utf8')); } catch { /* ignore */ }
  }

  const signer = createSigner({
    verbose: true,
    fingerprint: creds?.fp || undefined,
    token: creds?.token || undefined,
    appId: creds?.appId || undefined,
    ua: creds?.ua || undefined,
  });
  const ua = creds?.ua || UA;
  const ident = sessionIdentity(cookie);

  console.log('[signer]', JSON.stringify(signer.info));
  console.log('[creds ]', creds ? `fp=${creds.fp} token=${String(creds.token).slice(0, 20)}...` : '(未提供，使用内置默认)');
  console.log('[ident ]', `uuid=${ident.uuid} eid=${ident.eid ? ident.eid.slice(0, 18) + '...' : '(空)'}`);
  console.log('[cookie]', cookie ? cookie.length + ' chars' : '(none)');

  const pages = range(args.pages);
  let ok = 0;
  let fail = 0;

  for (const [i, page] of pages.entries()) {
    const res = await fetchPage(signer, page, { pagesize: args.pagesize, cookie, ua });
    const list = res.json && res.json.data && (res.json.data.list || res.json.data.feed);
    const n = Array.isArray(list) ? list.length : 0;
    const code = res.json ? res.json.code : 'n/a';
    console.log(`page=${page}\tHTTP=${res.http}\tcode=${code}\titems=${n}\tbytes=${res.bytes}`);

    if (res.http === 200 && n > 0) {
      ok++;
      appendFileSync(outPath, JSON.stringify({ page, t: res.t, body: res.body, h5st: res.h5st, code, items: n, list }) + '\n');
    } else {
      fail++;
      writeFileSync(outPath.replace(/\.jsonl$/, '') + `_fail_p${page}.txt`, res.raw.slice(0, 4000));
    }

    if (i < pages.length - 1 && args.delay) await new Promise((r) => setTimeout(r, args.delay));
    if (fail >= 3 && ok === 0) { console.log('[abort] 连续失败，停止批次'); break; }
  }

  console.log(`\n完成: ok=${ok} fail=${fail} -> ${outPath}`);
}
