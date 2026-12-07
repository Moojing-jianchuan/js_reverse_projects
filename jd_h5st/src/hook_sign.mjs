// hook_sign.mjs 鈥?鏇挎崲 SDK 鍐呴儴鍔犲瘑鍑芥暟锛屾崟鑾?seg5 鏄庢枃
import { createSigner } from './signer.mjs';

const FIXED = 1796397751404;
const s = createSigner({ verbose: true });

s.win.Date.now = () => FIXED;
const RealDate = s.win.Date;
class FixedDate extends RealDate {
  constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); }
  static now() { return FIXED; }
}
s.win.Date = FixedDate;

const logs = [];
const toStr = (v) => {
  if (v == null) return String(v);
  if (typeof v === 'string') return v;
  try {
    if (v.words && typeof v.sigBytes === 'number') {
      // CryptoJS WordArray -> utf8
      let str = '';
      for (let i = 0; i < v.sigBytes; i++) {
        const w = v.words[i >>> 2];
        str += String.fromCharCode((w >>> (24 - (i % 4) * 8)) & 0xff);
      }
      return str;
    }
  } catch { /* ignore */ }
  try { return JSON.stringify(v); } catch { return String(v); }
};

// 鍖呰９ _defaultAlgorithm 涓殑涓変釜绠楁硶
const alg = s.inst._defaultAlgorithm;
const wrap = (name) => {
  const orig = alg[name];
  if (typeof orig !== 'function') { console.log('!! ' + name + ' 涓嶆槸鍑芥暟: ' + typeof orig); return; }
  alg[name] = function (...args) {
    const res = orig.apply(this, args);
    logs.push({ algo: name, argc: args.length, in: args.map(toStr), out: toStr(res) });
    return res;
  };
};
for (const k of Object.keys(alg || {})) wrap(k);
console.log('宸插寘瑁圭畻娉?', Object.keys(alg || {}));

const body = '{"page":2,"pagesize":25,"area":"","source":"pc-home","kuangjia":1,"notJsonp":true}';
const out = s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body, t: FIXED });
const seg = String(out.h5st).split(';');
console.log('\nseg5(sign) =', seg[4], '\nseg4(token) =', seg[3], '\nseg7(ts) =', seg[6]);
console.log('鎹曡幏璋冪敤娆℃暟 =', logs.length);
console.log('\n=== 鍔犲瘑璋冪敤閾撅紙鎸夐『搴忥級===');
logs.forEach((l, i) => {
  console.log(`\n[${i}] ${l.algo}  argc=${l.argc}`);
  l.in.forEach((v, j) => console.log(`   in${j}(${v.length}) = ${JSON.stringify(v.slice(0, 300))}${v.length > 300 ? '鈥? : ''}`));
  console.log(`   out(${l.out.length}) = ${l.outHex}`);
});

