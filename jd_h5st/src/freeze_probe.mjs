// freeze_probe.mjs — 冻结时间 -> 完全可复现输出 -> 反推 seg5 明文构造
import { createSigner } from './signer.mjs';
import { createHash } from 'node:crypto';

const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const md5 = (s) => createHash('md5').update(s, 'utf8').digest('hex');

const FIXED = 1796397751404;
const s = createSigner({ verbose: true });

// 冻结时间
s.win.Date.now = () => FIXED;
const RealDate = s.win.Date;
class FixedDate extends RealDate {
  constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); }
  static now() { return FIXED; }
}
s.win.Date = FixedDate;

const body = '{"page":2,"pagesize":25,"area":"","source":"pc-home","kuangjia":1,"notJsonp":true}';
const out = s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body, t: FIXED });
const seg = String(out.h5st).split(';');

console.log('FIXED =', FIXED);
seg.forEach((v, i) => console.log(`  seg${i + 1} = ${v.slice(0, 150)}${v.length > 150 ? '…(' + v.length + ')' : ''}`));

const TOKEN = seg[3], TS = seg[6], SIGN = seg[4], FP = seg[1], AI = seg[2], VER = seg[5];
const RD = 'gL0tswbhidW9';
const APPID = 'www-jd-com';

// 两次同一冻结时间签名，检查是否完全一致（可复现性）
const out2 = s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body, t: FIXED });
console.log('\n冻结时间两次签名完全一致 =', String(out.h5st) === String(out2.h5st));

const cp = ['appid:' + APPID, 'body:' + body, 'client:pc', 'clientVersion:1.0.0', 'functionId:pc_home_feed', 't:' + FIXED].join('&');

// genKey 候选
const gk = {};
for (const [tsName, ts] of Object.entries({ ts7: TS, t: String(FIXED) })) {
  for (const [aiName, ai] of Object.entries({ AI, APPID, FP })) {
    gk[`g_${tsName}_${aiName}`] = sha256(TOKEN + FP + ts + ai + RD);
    gk[`g_${tsName}_${aiName}_rdFirst`] = sha256(RD + TOKEN + FP + ts + ai);
  }
}

// 组合候选
const plain = { cp };
for (const [k, v] of Object.entries(gk)) {
  plain[`${k}+cp+${k}`] = v + cp + v;
  plain[`${k}+cp`] = v + cp;
  plain[`cp+${k}`] = cp + v;
  plain[`${k}+cp+${k}_noRD`] = v + cp + v;
}
plain['tok+cp'] = TOKEN + cp;
plain['fp+cp'] = FP + cp;
plain['tok+fp+cp'] = TOKEN + FP + cp;
plain['cp_lower'] = cp.toLowerCase();
plain['cp_eq'] = cp.replace(/:/g, '=');

let hit = null;
for (const [name, p] of Object.entries(plain)) {
  if (sha256(p) === SIGN) { hit = { name, algo: 'SHA256' }; break; }
  if (md5(p) === SIGN) { hit = { name, algo: 'MD5' }; break; }
}

console.log('\n=== seg5 公式命中 ===');
console.log(hit ? hit : '（未命中，需 hook SHA256 直接取明文）');
console.log('\nSIGN 期望 =', SIGN);
console.log('colorParam 明文 =', cp);
console.log('\ngenKey 候选值:');
for (const [k, v] of Object.entries(gk)) console.log('  ' + k.padEnd(26), v);
