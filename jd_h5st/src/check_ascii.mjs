import { readFileSync } from "node:fs";
const { createSigner } = await import("./signer.mjs");
const creds = JSON.parse(readFileSync("captures/creds.json","utf8"));
const cookie = readFileSync("captures/cookie_jd.txt","utf8").trim();
const s = createSigner({ sdk:"v014_inject.js", ua:creds.ua, fingerprint:creds.fp, token:creds.token, appId:"b5216",
  cookies:cookie, profile:{headChild:32,bodyChild:22}, racPath:"artifacts/js-security-v3-rac.js" });
s.signSync({appid:"www-jd-com",client:"pc",clientVersion:"1.0.0",functionId:"pc_home_feed",body:'{"page":1}',t:Date.now()});
const enc=(s.win.__ENC||[]).map(String).filter(x=>x.length>200).sort((a,b)=>b.length-a.length);
const p = enc[0];
console.log("明文字符数 =", p.length, " UTF-8 字节数 =", Buffer.byteLength(p,"utf8"));
const bad = [...new Set([...p].filter(c=>c.charCodeAt(0)>127))];
console.log("非 ASCII 字符:", bad.map(c=>JSON.stringify(c)).join(" ") || "(无)");
if (bad.length) { const i=p.search(/[^\x00-\x7F]/); console.log("首次出现位置", i, "上下文:", JSON.stringify(p.slice(Math.max(0,i-70), i+40))); }
try { s.win.close(); } catch {}
process.exit(0);
