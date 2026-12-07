import { readFileSync } from "node:fs";
const { createSigner } = await import("./signer.mjs");
const creds = JSON.parse(readFileSync("captures/creds.json","utf8"));
const theirs = JSON.parse(readFileSync("captures/browser_plain.json","utf8"));
const cookie = readFileSync("captures/cookie_jd.txt","utf8").trim();
const UA = "Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0";
const s = createSigner({ sdk:"v014_bu.js", ua:UA, fingerprint:theirs.fp, token:creds.token, appId:creds.appId,
  cookies:cookie, bundlePath:"captures/env_bundle.json", profile:{headChild:32,bodyChild:22}, verbose:true });
try { s.signSync({appid:"www-jd-com",client:"pc",clientVersion:"1.0.0",functionId:"pc_home_feed",body:'{"page":1}',t:theirs.t}); } catch(e){ console.log("sign err", e.message); }
const bu = s.win.__BU || [];
console.log("捕获赋值次数 =", bu.length);
const seen = new Set();
for (const line of bu) { const k = line.split("=")[0]; if (seen.has(k+"|"+line.slice(0,60))) continue; seen.add(k+"|"+line.slice(0,60)); }
for (const line of [...new Set(bu)]) {
  const k = line.split("=")[0];
  if (["bu3","bu4","bu6","bu7","bu8","bu13","wk"].includes(k)) console.log("\n--- " + line.slice(0, 330));
}
