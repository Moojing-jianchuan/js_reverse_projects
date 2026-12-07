import { readFileSync } from "node:fs";
const { createSigner } = await import("./signer.mjs");
const CS1 = "hgfedcbaZYXWVUTSRQPONMLKJIHGFEDCBA-_9876543210zyxwvutsrqponmlkji";
const CS2 = "RQPONMLKJIHGFEDCBA-_9876543210zyxwvutsrqponmlkjihgfedcbaZYXWVUTS";
function enc(str, chars, alwaysPad) {
  const pad = alwaysPad ? ((3 - (str.length % 3)) % 3 || 3) : ((3 - (str.length % 3)) % 3);
  const bytes = new Uint8Array(str.length + pad);
  for (let i=0;i<str.length;i++) bytes[i]=str.charCodeAt(i)&0xff;
  if (pad) bytes.fill(pad, str.length);
  const ro=[];
  for (let i=bytes.length-1;i>=0;i-=3) ro.push(bytes[i-2],bytes[i-1],bytes[i]);
  let r="";
  for (let i=0;i<ro.length;i+=3){
    const t=(ro[i]<<16)|((ro[i+1]||0)<<8)|(ro[i+2]||0);
    r+=chars[(t>>18)&0x3f]+chars[(t>>12)&0x3f]+(i+1<ro.length?chars[(t>>6)&0x3f]:"=")+(i+2<ro.length?chars[t&0x3f]:"=");
  }
  return Array.from({length:Math.ceil(r.length/4)},(_,i)=>r.slice(Math.max(0,r.length-(i+1)*4),r.length-i*4).split("").reverse().join("")).reverse().join("");
}
const creds = JSON.parse(readFileSync("captures/creds.json","utf8"));
const cookie = readFileSync("captures/cookie_jd.txt","utf8").trim();
const s = createSigner({ sdk:"v014_inject.js", ua:creds.ua, fingerprint:creds.fp, token:creds.token, appId:"b5216",
  cookies:cookie, profile:{headChild:32,bodyChild:22,plugins:5,hc:32}, racPath:"artifacts/js-security-v3-rac.js" });
const out = s.signSync({appid:"www-jd-com",client:"pc",clientVersion:"1.0.0",functionId:"pc_home_feed",body:'{"page":1}',t:Date.now()});
const seg8 = String(out.h5st).split(";")[7];
const plain = (s.win.__ENC||[]).map(String).filter(x=>x.length>200).sort((a,b)=>b.length-a.length)[0];
console.log("明文", plain.length, "seg8", seg8.length);
for (const [n,cs] of [["5.2.7表",CS1],["5.3表",CS2]]) {
  for (const ap of [true,false]) {
    const m = enc(plain, cs, ap);
    const ok = m === seg8;
    let k=0; while(k<Math.min(m.length,seg8.length)&&m[k]===seg8[k])k++;
    console.log(`[${n}] alwaysPad=${ap} len=${m.length} 一致=${ok?"✅":"❌"} 前缀=${k}`);
    if(!ok) console.log("   SDK:"+seg8.slice(0,32)+"  重算:"+m.slice(0,32));
  }
}
try{s.win.close();}catch{}
process.exit(0);
