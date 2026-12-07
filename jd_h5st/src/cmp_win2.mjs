import { readFileSync } from "node:fs";
const { createSigner } = await import("./signer.mjs");
const creds = JSON.parse(readFileSync("captures/creds.json","utf8"));
const cookie = readFileSync("captures/cookie_jd.txt","utf8").trim();
const theirs = JSON.parse(JSON.parse(readFileSync("captures/browser_plain_win.json","utf8")).plain);
const s = createSigner({ sdk:"v014_inject.js", ua:creds.ua, fingerprint:creds.fp, token:creds.token, appId:"b5216",
  cookies:cookie,
  profile:{ headChild:32, bodyChild:22, plugins:5, hc:32, canvasLen:822,
            glVendor:"Google Inc. (NVIDIA)",
            glRenderer:"ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar",
            glMaxTex:16384 },
  racPath:"artifacts/js-security-v3-rac.js", helperPath:"captures/helper_data.json", verbose:true });
console.log("info:", JSON.stringify(s.info));
s.signSync({appid:"www-jd-com",client:"pc",clientVersion:"1.0.0",functionId:"pc_home_feed",body:'{"page":1}',t:theirs.t});
const enc=(s.win.__ENC||[]).map(String).filter(x=>x.length>200).sort((a,b)=>b.length-a.length);
const ours=JSON.parse(enc[0]);
const flat=(o,p="")=>{const r={};for(const[k,v]of Object.entries(o||{})){if(v&&typeof v==="object"&&!Array.isArray(v))Object.assign(r,flat(v,p+k+"."));else r[p+k]=v;}return r;};
const A=flat(theirs),B=flat(ours);
const RANDOM=new Set(["random","extend.random","bu14","t"]);
let same=0; const diffs=[];
for(const k of new Set([...Object.keys(A),...Object.keys(B)])){
  const a=JSON.stringify(A[k]),b=JSON.stringify(B[k]);
  if(a===b) same++; else diffs.push(k+": "+String(a).slice(0,24)+" vs "+String(b).slice(0,24)+(RANDOM.has(k)?" (随机)":""));
}
console.log("\n一致",same,"/",new Set([...Object.keys(A),...Object.keys(B)]).size);
diffs.forEach(d=>console.log("  "+d));
try{s.win.close();}catch{}
process.exit(0);
