import { readFileSync } from "node:fs";
const { createSigner } = await import("./signer.mjs");
const CS2 = "RQPONMLKJIHGFEDCBA-_9876543210zyxwvutsrqponmlkjihgfedcbaZYXWVUTS";
const CS1 = "hgfedcbaZYXWVUTSRQPONMLKJIHGFEDCBA-_9876543210zyxwvutsrqponmlkji";
function encode(str, chars, { reorder, blockrev }) {
  const pad = (3 - (str.length % 3)) % 3 || 3;
  const bytes = new Uint8Array(str.length + pad);
  for (let i=0;i<str.length;i++) bytes[i]=str.charCodeAt(i)&0xff;
  bytes.fill(pad, str.length);
  let seq;
  if (reorder) { seq=[]; for (let i=bytes.length-1;i>=0;i-=3) seq.push(bytes[i-2],bytes[i-1],bytes[i]); }
  else seq = Array.from(bytes);
  let r="";
  for (let i=0;i<seq.length;i+=3){
    const t=(seq[i]<<16)|((seq[i+1]||0)<<8)|(seq[i+2]||0);
    r+=chars[(t>>18)&0x3f]+chars[(t>>12)&0x3f]+chars[(t>>6)&0x3f]+chars[t&0x3f];
  }
  if (!blockrev) return r;
  return Array.from({length:Math.ceil(r.length/4)},(_,i)=>r.slice(Math.max(0,r.length-(i+1)*4),r.length-i*4).split("").reverse().join("")).reverse().join("");
}
const creds = JSON.parse(readFileSync("captures/creds.json","utf8"));
const cookie = readFileSync("captures/cookie_jd.txt","utf8").trim();
const s = createSigner({ sdk:"v014_inject.js", ua:creds.ua, fingerprint:creds.fp, token:creds.token, appId:"b5216",
  cookies:cookie, profile:{headChild:32,bodyChild:22,plugins:5,hc:32}, racPath:"artifacts/js-security-v3-rac.js" });
const out = s.signSync({appid:"www-jd-com",client:"pc",clientVersion:"1.0.0",functionId:"pc_home_feed",body:'{"page":1}',t:Date.now()});
const seg8 = String(out.h5st).split(";")[7];
const plain = (s.win.__ENC||[]).map(String).filter(x=>x.length>200).sort((a,b)=>b.length-a.length)[0];
console.log("seg8 len", seg8.length, " head:", seg8.slice(0,28));
for (const [cn,cs] of [["CS2",CS2],["CS1",CS1]]) {
  for (const reorder of [true,false]) for (const blockrev of [true,false]) {
    const m = encode(plain, cs, {reorder, blockrev});
    let k=0; while(k<Math.min(m.length,seg8.length)&&m[k]===seg8[k])k++;
    console.log(`${cn} reorder=${reorder?1:0} blockrev=${blockrev?1:0} len=${m.length} prefix=${k} ${m===seg8?"✅ MATCH":""}  ${m.slice(0,20)}`);
  }
}
try{s.win.close();}catch{}
process.exit(0);
