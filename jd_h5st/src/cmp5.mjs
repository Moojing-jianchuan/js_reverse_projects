import { readFileSync } from "node:fs";
const raw = readFileSync("captures/browser_linux.txt","utf8").trim();
const p = raw.split("|"); const bs = p[2].split(";");
const creds = JSON.parse(readFileSync("captures/creds.json","utf8"));
const cookie = readFileSync("captures/cookie_jd.txt","utf8").trim();
const profile = { scrollMaxX:0, scrollMaxY:3560, screenX:0, screenY:0, audioSampleRate:44100 };
const { createSigner } = await import("./signer.mjs");
const s = createSigner({ fingerprint: creds.fp, token: creds.token, appId: creds.appId,
  bundlePath:"captures/env_bundle.json", cookies: cookie, profile, verbose:true });
console.log("info:", JSON.stringify(s.info));
const seg = String(s.signSync({appid:"www-jd-com",client:"pc",clientVersion:"1.0.0",functionId:"pc_home_feed",body:p[1],t:Number(p[0])}).h5st).split(";");
const b = bs[7], o = seg[7];
let k=0; const n=Math.min(b.length,o.length);
while(k<n && b[k]===o[k]) k++;
console.log("seg2 ok:", bs[1]===seg[1], " seg4 ok:", bs[3]===seg[3]);
console.log("seg8 浏览器 len=", b.length, " 离线 len=", o.length, " 共同前缀=", k, "/", n);
console.log("浏览器:", b.slice(Math.max(0,k-16), k+36));
console.log("离线  :", o.slice(Math.max(0,k-16), k+36));
