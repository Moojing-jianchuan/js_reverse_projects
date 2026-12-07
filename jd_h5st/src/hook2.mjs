import { createSigner } from "./signer.mjs";
const FIXED = 1796397751404;
const s = createSigner({ verbose: true });
s.win.Date.now = () => FIXED;
const RealDate = s.win.Date;
class FD extends RealDate { constructor(...a){ if(a.length===0) super(FIXED); else super(...a);} static now(){return FIXED;} }
s.win.Date = FD;

const hex = (v) => {
  if (typeof v === "string") return Buffer.from(v, "utf8").toString("hex");
  if (v && v.words && typeof v.sigBytes === "number") {
    const b = Buffer.alloc(v.sigBytes);
    for (let i=0;i<v.sigBytes;i++) b[i] = (v.words[i>>>2] >>> (24-(i%4)*8)) & 0xff;
    return b.toString("hex");
  }
  return "";
};
const utf8 = (v) => {
  if (typeof v === "string") return v;
  if (v && v.words && typeof v.sigBytes === "number") {
    let str=""; for(let i=0;i<v.sigBytes;i++){ str += String.fromCharCode((v.words[i>>>2] >>> (24-(i%4)*8)) & 0xff);} return str;
  }
  return String(v);
};
const logs=[]; const alg = s.inst._defaultAlgorithm;
for (const k of Object.keys(alg)) { const o=alg[k]; alg[k]=function(...a){ const r=o.apply(this,a); logs.push({algo:k,in:a.map(utf8),out:utf8(r),inHex:a.map(hex),outHex:hex(r)}); return r; }; }

const body = '{"page":2,"pagesize":25,"area":"","source":"pc-home","kuangjia":1,"notJsonp":true}';
const out = s.signSync({appid:"www-jd-com",client:"pc",clientVersion:"1.0.0",functionId:"pc_home_feed",body,t:FIXED});
const seg = String(out.h5st).split(";");
console.log("seg5 =", seg[4]);
console.log("seg9 =", seg[8]);
console.log("seg4 =", seg[3]);
console.log("seg1 =", seg[0]);
console.log("seg8len =", seg[7].length);
console.log("\n--- chain ---");
logs.forEach((l,i)=>{
  console.log(`[${i}] ${l.algo}`);
  l.inHex.forEach((h,j)=>console.log(`   in${j} hex(${h.length}) = ${h.slice(0,200)}`));
  l.in.forEach((v,j)=>console.log(`   in${j} str(${v.length}) = ${JSON.stringify(v.slice(0,220))}`));
  console.log(`   out hex = ${l.outHex}`);
  console.log(`   out str(${l.out.length}) = ${JSON.stringify(l.out.slice(0,60))}`);
});
