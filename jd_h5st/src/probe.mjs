// probe.mjs — 用给定 h5st 从本地 Node 直接请求 pc_home_feed，判定服务端接受度
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0';
const UUID = '76161171.1796397277381734523038.1796397277.1796397277.1796397277.1';

export async function fetchFeed({ body, t, h5st, page }) {
  const qs = new URLSearchParams({
    appid: 'www-jd-com',
    client: 'pc',
    clientVersion: '1.0.0',
    t: String(t),
    uuid: UUID,
    body,
    functionId: 'pc_home_feed',
    h5st,
    'x-api-eid-token': '',
    loginType: '3',
  });
  const url = 'https://api.m.jd.com/?' + qs.toString();
  const r = await fetch(url, {
    headers: {
      'User-Agent': UA,
      accept: 'application/json, text/plain, */*',
      'accept-language': 'zh-CN,zh;q=0.8',
      referer: 'https://www.jd.com/',
      'x-referer-page': 'https://www.jd.com/',
    },
  });
  const txt = await r.text();
  return { http: r.status, bytes: txt.length, body: txt };
}

export function classify({ http, bytes, body }) {
  if (bytes === 0) return 'empty_body';
  if (http >= 400) return 'rejected';
  try {
    const j = JSON.parse(body);
    if (j.code && j.code !== '0' && j.code !== 0) return 'biz_error:' + j.code;
    const list = j.data && (j.data.list || j.data.feed || j.data.data);
    if (Array.isArray(list) && list.length) return 'target_ok:' + list.length;
    return 'accepted_no_list';
  } catch {
    return 'non_json';
  }
}

const isMain = (() => {
  try {
    const { pathToFileURL } = require('node:url');
    return true;
  } catch {
    return process.argv[1] && process.argv[1].endsWith('probe.mjs');
  }
})();

if (process.argv[1] && process.argv[1].endsWith('probe.mjs')) {
  const arg = process.argv[2];
  const s = JSON.parse(await (await import('node:fs/promises')).readFile(arg, 'utf8'));
  const res = await fetchFeed(s);
  console.log('class =', classify(res));
  console.log('http  =', res.http, 'bytes =', res.bytes);
  console.log('head  =', res.body.slice(0, 400));
}
