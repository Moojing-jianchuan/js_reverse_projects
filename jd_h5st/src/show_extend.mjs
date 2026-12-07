import { readFileSync } from "node:fs";
const { createSigner } = await import("./signer.mjs");
const theirs = JSON.parse(readFileSync("captures/browser_plain.json","utf8"));
const creds = JSON.parse(readFileSync("captures/creds.json","utf8"));
const cookie = readFileSync("captures/cookie_jd.txt","utf8").trim();
const s = createSigner({ sdk:"v014_inject.js", ua:"Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0",
  fingerprint: theirs.fp, token: creds.token, appId: creds.appId, cookies: cookie,
  bundlePath:"captures/env_bundle.json", profile:{headChild:32,bodyChild:22} });
s.signSync({appid:"www-jd-com",client:"pc",clientVersion:"1.0.0",functionId:"pc_home_feed",body:'{"page":1}',t:theirs.t});
const enc=(s.win.__ENC||[]).map(String).filter(x=>x.length>200).sort((a,b)=>b.length-a.length);
const ours=JSON.parse(enc[0]);
console.log("浏览器 extend:", JSON.stringify(theirs.extend));
console.log("离线   extend:", JSON.stringify(ours.extend));
console.log("\ndiag:", JSON.stringify(s.win.__DIAG || s.win.__PROBE?.slice(-3) || "n/a").slice(0,300));
