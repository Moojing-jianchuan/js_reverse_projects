// selftest.mjs — 离线自检：S1 结构合法性 / 分段格式 / 稳定性批次
import { createSigner, feedParams, DEFAULT_FP } from './signer.mjs';

const RE = {
  seg1: /^\d{17}$/,                            // yyyyMMddHHmmssSSS
  seg2: /^[a-z0-9]{10,24}$/,                   // fingerprint
  seg3: /^[a-z0-9]{4,8}$/,                     // appId
  seg4: /^tk\d[\w\-=/+!*'().~]{16,}$/,         // token（含 URL-safe 特殊字符）
  seg5: /^[0-9a-f]{64}$/,                      // 签名
  seg6: /^\d\.\d$/,                            // 版本
  seg7: /^\d{13}$/,                            // 毫秒时间戳
  seg8: /^[\w\-]{100,}$/,                      // 环境段
  seg9: /^[0-9a-f]{64}$/,                      // 派生哈希
  seg10: /^[\w\-]{30,}$/,                      // 尾段
};

function check(h5st) {
  const seg = String(h5st).split(';');
  const bad = [];
  if (seg.length !== 10) bad.push(`段数=${seg.length}!=10`);
  seg.forEach((v, i) => {
    const re = RE['seg' + (i + 1)];
    if (re && !re.test(v)) bad.push(`seg${i + 1} 格式不符: ${v.slice(0, 40)}`);
  });
  return { seg, bad };
}

const N = Number(process.argv[2] || 5);
const s = createSigner({ verbose: true });
console.log('[signer]', JSON.stringify(s.info));

let pass = 0;
let fail = 0;
const seen = new Set();
for (let i = 1; i <= N; i++) {
  const p = feedParams(i);
  const out = s.signSync(p);
  const { seg, bad } = check(out.h5st);
  const dup = seen.has(out.h5st);
  seen.add(out.h5st);
  const okAll = bad.length === 0 && !dup;
  if (okAll) pass++;
  else fail++;
  console.log(
    `#${i} page=${i} ${okAll ? 'PASS' : 'FAIL'} seg5=${seg[4]?.slice(0, 16)}... seg7=${seg[6]}` +
      `${dup ? ' [重复值]' : ''}${bad.length ? ' ' + bad.join('; ') : ''}`,
  );
  await new Promise((r) => setTimeout(r, 5));
}

console.log(`\n结构自检：pass=${pass} fail=${fail}  (fp=${DEFAULT_FP})`);
console.log('说明：本自检仅证明 S1（本地可生成且结构合法），不代表服务端接受（S2/S3）。');
process.exitCode = fail ? 1 : 0;
