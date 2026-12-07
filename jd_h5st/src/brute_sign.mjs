// brute_sign.mjs — 用已捕获的 golden 样本反推 h5st 第5段(SHA256 签名)的明文构造
import { createHash, createHmac } from 'node:crypto';

// ---- golden 样本（页面内 PSign.signSync 真实产出）----
const samples = [
  {
    page: 2,
    t: 1796397751404,
    ts7: 1796397751408,
    body: '{"page":2,"pagesize":25,"area":"","source":"pc-home","kuangjia":1,"notJsonp":true}',
    sign: 'ec823bd49974c87d25f829eb4d4e83a6f056cdf0678788990c3a49044c4ddff0',
  },
  {
    page: 5,
    t: 1796397785543,
    ts7: 1796397785552,
    body: '{"page":5,"pagesize":25,"area":"","source":"pc-home","kuangjia":1,"notJsonp":true}',
    sign: 'c5caf8ba70699adfcf60ef1b6a9ba9a434745621fa988ddbdbbdfe1ac538d0d3',
  },
  {
    page: 6,
    t: 1796397891268,
    ts7: 1796397891271,
    body: '{"page":6,"pagesize":25,"area":"","source":"pc-home","kuangjia":1,"notJsonp":true}',
    sign: '84a8a2a008ae52dcfacdfe2141678507aab1343c29621c49dbdf435dfd1bcd1f',
  },
];
const TOKEN = 'tk03<REDACTED_TOKEN>';
const FP = '<REDACTED_FP>';
const APPID = 'www-jd-com';
const AI = 'b5216';
const RD = 'gL0tswbhidW9';
const VER = '5.3';

const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const md5 = (s) => createHash('md5').update(s, 'utf8').digest('hex');

// colorParamSign 拼接（键序来自返回的 _stk: appid,body,client,clientVersion,functionId,t）
function colorParam(s, sep = '&', kv = ':') {
  return [
    ['appid', APPID],
    ['body', s.body],
    ['client', 'pc'],
    ['clientVersion', '1.0.0'],
    ['functionId', 'pc_home_feed'],
    ['t', String(s.t)],
  ].map(([k, v]) => k + kv + v).join(sep);
}

// genKey 候选：__genKey(tk,fp,ts,ai,algo) => SHA256(tk+fp+ts+ai+rd)
function genKeyCands(s) {
  const tsList = { t: String(s.t), ts7: String(s.ts7) };
  const aiList = { AI, APPID, FP };
  const out = {};
  for (const [tsName, ts] of Object.entries(tsList)) {
    for (const [aiName, ai] of Object.entries(aiList)) {
      out[`g_${tsName}_${aiName}`] = sha256(TOKEN + FP + ts + ai + RD);
      out[`g_${tsName}_${aiName}_rev`] = sha256(RD + TOKEN + FP + ts + ai);
    }
  }
  return out;
}

// 尝试把 genKey 结果与 colorParam 组合成最终签名
const results = [];
for (const s of samples) {
  const cp = colorParam(s);
  const gk = genKeyCands(s);
  const cands = { cp };
  for (const [k, v] of Object.entries(gk)) cands[k] = v;
  const trial = {
    // 直接形式
    cp_only: cp,
    // sign = SHA256(g + cp + g)   (4.7 公开结论)
    ...Object.fromEntries(Object.entries(gk).map(([k, v]) => [`${k}+cp+${k}`, v + cp + v])),
    // sign = SHA256(cp + g)
    ...Object.fromEntries(Object.entries(gk).map(([k, v]) => [`cp+${k}`, cp + v])),
    // sign = SHA256(g + cp)
    ...Object.fromEntries(Object.entries(gk).map(([k, v]) => [`${k}+cp`, v + cp])),
    // token+cp
    tok_cp: TOKEN + cp,
    // cp 换分隔符
    cp_csv: colorParam(s, ',', ':'),
    cp_amp_eq: colorParam(s, '&', '='),
  };
  for (const [name, plain] of Object.entries(trial)) {
    const h1 = sha256(plain);
    const h2 = md5(plain);
    if (h1 === s.sign) results.push({ page: s.page, match: 'SHA256', name });
    if (h2 === s.sign) results.push({ page: s.page, match: 'MD5', name });
  }
}

console.log('=== 命中 ===');
console.log(results.length ? results : '（本轮无命中，需要扩展枚举）');

// 输出参考：显示 colorParam 明文，便于目视核对
const s0 = samples[0];
console.log('\n样本1 colorParam 明文:\n' + colorParam(s0));
console.log('\n样本1 genKey 候选:');
for (const [k, v] of Object.entries(genKeyCands(s0))) console.log('  ' + k.padEnd(22), v);
console.log('\n期望 sign:', s0.sign);
