import { readFileSync } from "node:fs";
const { createSigner } = await import("./signer.mjs");
const theirs = JSON.parse(readFileSync("captures/browser_plain.json","utf8"));
const creds = JSON.parse(readFileSync("captures/creds.json","utf8"));
const cookie = readFileSync("captures/cookie_jd.txt","utf8").trim();
const s = createSigner({ sdk:"v014_inject.js", ua:"Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0",
  fingerprint: theirs.fp, token: creds.token, appId: creds.appId, cookies: cookie,
  bundlePath:"captures/env_bundle.json", profile:{headChild:32,bodyChild:22},
  racPath:"artifacts/js-security-v3-rac.js", verbose:true });
console.log("info:", JSON.stringify(s.info));
s.signSync({appid:"www-jd-com",client:"pc",clientVersion:"1.0.0",functionId:"pc_home_feed",body:'{"page":1}',t:theirs.t});
const enc=(s.win.__ENC||[]).map(String).filter(x=>x.length>200).sort((a,b)=>b.length-a.length);
if(!enc.length){ console.log("no plaintext"); process.exit(0); }
const ours=JSON.parse(enc[0]);
console.log("\n浏览器: canvas="+theirs.canvas+" webglFp="+theirs.webglFp+" bu13="+JSON.stringify(theirs.extend.bu13));
console.log("离线  : canvas="+ours.canvas+" webglFp="+ours.webglFp+" bu13="+JSON.stringify((ours.extend||{}).bu13));
try { s.win.close(); } catch {}
process.exit(0);
