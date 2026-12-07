// page_collect.js —— 在浏览器页面主世界执行的采集脚本（R6：页内签名 + 页内请求）
//
// 为什么需要它：离线补环境签名器（src/signer.mjs）能把 h5st 的 10 段全部生成出来，
// seg2/seg3/seg4 与浏览器完全一致，但 seg8（环境载荷）由 jsdom 环境算出，与真实浏览器
// 不同，服务端会拒（403 / 0 字节，即使把该值放回同一浏览器页面里发送也一样 403）。
// 因此取数的最短可靠路径是：让页面自己签名、自己发请求。
//
// 用法（Camoufox MCP）：
//   1) launch_browser -> navigate https://www.jd.com/
//   2) evaluate_js(expression = 本文件内容包成 IIFE, world="main", output_file="data/feed_page.jsonl")
//
// 注意：一次采集结束后页面内不要重复签大量未消费的值，否则会触发
//       cfe.m.jd.com/privatedomain/risk_handler 风控。

(async () => {
  const N = 5;               // 采集页数
  const DELAY = 1200;        // 翻页间隔 ms
  const P = window.PSign;

  const uuid = (document.cookie.match(/__jda=([^;]*)/) || [])[1];
  const eid = (document.cookie.match(/3AB9D23F7A4B3CSS=([^;]*)/) || [])[1];

  const lines = [];
  const stat = [];

  for (let page = 1; page <= N; page++) {
    const body = JSON.stringify({ page, pagesize: 25, area: '', source: 'pc-home', kuangjia: 1, notJsonp: true });
    const t = Date.now();

    let sgn;
    try {
      sgn = P.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body, t });
    } catch {
      stat.push(page + ':SIGN_ERR');
      break;
    }

    const qs = new URLSearchParams({
      appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0',
      t: String(t), uuid, body, functionId: 'pc_home_feed',
      h5st: sgn.h5st, 'x-api-eid-token': eid, loginType: '3',
    });

    let j;
    try {
      const r = await fetch('https://api.m.jd.com/?' + qs.toString(), {
        headers: {
          accept: 'application/json, text/plain, */*',
          'x-referer-page': 'https://www.jd.com/',
          'x-rp-client': 'h5_2.2.0',
        },
        credentials: 'include',
      });
      if (r.status !== 200) { stat.push(page + ':' + r.status); break; }
      j = JSON.parse(await r.text());
    } catch {
      stat.push(page + ':ERR');
      break;
    }

    if (j.code !== 0) { stat.push(page + ':code' + j.code); break; }

    const d = j.data || {};
    const prices = {};
    for (const p of d.priceList || []) prices[p.id] = p;

    let got = 0;
    for (const it of d.feedList || []) {
      const sku = it.sku || (it.target_url || '').match(/(\d+)\.html/)?.[1] || '';
      if (!sku) continue;
      const pr = prices['J_' + sku] || {};
      lines.push(JSON.stringify({
        page,
        sku,
        jdPrice: pr.p || it.jp || '',
        originPrice: pr.op || it.op || '',
        marketPrice: pr.mp || it.mp || '',
        subsidy: pr.subsidyPrice || '',
        img: it.img ? 'https://img14.360buyimg.com/n1/' + it.img : '',
        url: it.target_url || 'https://item.jd.com/' + sku + '.html',
        source: it.source || '',
        posUid: it.pid || '',
      }));
      got++;
    }
    stat.push(page + ':' + got + '/' + (d.feedList || []).length);
    await new Promise((r) => setTimeout(r, DELAY));
  }

  return 'STAT ' + stat.join(' ') + '\n' + lines.join('\n');
})()
