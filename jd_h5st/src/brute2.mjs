// brute2.mjs — 用已知 msg/h3路哈希 反推 seg5 / seg9 最终拼接
import { createHash, createHmac } from 'node:crypto';

const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const md5 = (s) => createHash('md5').update(s, 'utf8').digest('hex');
const hmac256 = (msg, key) => createHmac('sha256', key).update(msg, 'utf8').digest('hex');

// 来自 hook2.mjs 的真实一轮
const TOKEN = 'tk06<REDACTED_TOKEN>';
const FP = '<REDACTED_FP>';
const APPID = 'b5216';
const SEG1 = '20261204232234404';
const RD6 = '_M<vJy';
const T = 1796397751404;
const cp = 'appid:www-jd-com&body:{"page":2,"pagesize":25,"area":"","source":"pc-home","kuangjia":1,"notJsonp":true}&client:pc&clientVersion:1.0.0&functionId:pc_home_feed&t:' + T;
const SIGN = '910984adb0d2f0a1d5886845747019f2267998042fe6e1946fa25e9b29d1f9d4';
const SEG9 = 'ae273bce1ebdcdcd89cbfb7a8b1aca65c3dc81636f723b1f4157e38d5ffc61bb';

const msg = TOKEN + FP + SEG1 + '47' + APPID + RD6;
console.log('msg len =', msg.length, ' 期望138 →', msg.length === 138);

// 自校验：三路哈希必须和 hook 输出一致
const H = {
  hmac: hmac256(msg, TOKEN),
  sha: sha256(msg),
  md5: md5(msg),
};
console.log('hmac =', H.hmac, H.hmac === '31980a46c7ae126d06b413e139b329f9fc309dbd89d0dc7c53a2bd23ad6f5c23' ? '✓命中hook' : '✗');
console.log('sha  =', H.sha, H.sha === 'e770a08306a307eeb7351c1c18d95cb6e5d9b2d2f4503697ae966049c9aeb11e' ? '✓命中hook' : '✗');
console.log('md5  =', H.md5, H.md5 === 'faf7136cb1595ad0b7da2731add28c99' ? '✓命中hook' : '✗');

const atoms = {
  hmacH: H.hmac,
  shaH: H.sha,
  md5H: H.md5,
  cp,
  msg,
  token: TOKEN,
  fp: FP,
};

// 枚举 X+cp+Y 与 cp 相关拼接
const found = [];
const keys = Object.keys(atoms);
const seps = ['', '&', '|'];
for (const a of keys) {
  for (const sep of seps) {
    for (const target of [SIGN, SEG9]) {
      const cands = [
        ['cp_only', atoms.cp],
        [a + '+cp', atoms[a] + sep + atoms.cp],
        ['cp+' + a, atoms.cp + sep + atoms[a]],
        [a + '+cp+' + a, atoms[a] + sep + atoms.cp + sep + atoms[a]],
      ];
      for (const b of keys) {
        cands.push([a + '+cp+' + b, atoms[a] + sep + atoms.cp + sep + atoms[b]]);
        cands.push([a + b + '+cp', atoms[a] + atoms[b] + sep + atoms.cp]);
        cands.push(['cp+' + a + b, atoms.cp + sep + atoms[a] + atoms[b]]);
      }
      for (const [name, p] of cands) {
        const sha = sha256(p);
        if (sha === target) found.push({ target: target === SIGN ? 'seg5' : 'seg9', algo: 'SHA256', name, sep });
        const md = md5(p);
        if (md === target) found.push({ target: target === SIGN ? 'seg5' : 'seg9', algo: 'MD5', name, sep });
        const hm = hmac256(p, TOKEN);
        if (hm === target) found.push({ target: target === SIGN ? 'seg5' : 'seg9', algo: 'HmacSHA256(token)', name, sep });
      }
    }
  }
}
console.log('\n=== 命中 ===');
console.log(found.length ? JSON.stringify(found, null, 1) : '（仍无命中）');
console.log('\nSIGN =', SIGN);
console.log('SEG9 =', SEG9);
