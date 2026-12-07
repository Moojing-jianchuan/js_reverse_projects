import { createSigner, feedParams } from "./signer.mjs";
const t0=Date.now();
const s=createSigner({verbose:true});
console.log("构造耗时(ms)=", Date.now()-t0);

const dump=(tag,r)=>console.log(tag, "seg1="+r.h5st.split(";")[0], "seg7="+r.h5st.split(";")[6], "tok="+r.h5st.split(";")[3].slice(0,14));

dump("A1", s.signSync(feedParams(1)));
await new Promise(r=>setTimeout(r,1100));
dump("A2", s.signSync(feedParams(2)));
console.log("--- 清空 _token 强制刷新 ---");
s.inst._token="";
await new Promise(r=>setTimeout(r,1100));
dump("B1", s.signSync(feedParams(3)));
await new Promise(r=>setTimeout(r,1100));
dump("B2", s.signSync(feedParams(4)));
console.log("--- 每次新建实例 ---");
await new Promise(r=>setTimeout(r,1100));
const s2=createSigner({verbose:true}); dump("C1", s2.signSync(feedParams(5)));
await new Promise(r=>setTimeout(r,1100));
const s3=createSigner({verbose:true}); dump("C2", s3.signSync(feedParams(6)));
