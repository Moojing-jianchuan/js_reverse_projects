import { readFileSync } from "node:fs";
import { createSigner, feedParams } from "./signer.mjs";
import { buildUrl } from "./collect.mjs";
const creds = JSON.parse(readFileSync("captures/creds.json","utf8"));
const cookie = readFileSync("captures/cookie_jd.txt","utf8").trim();
const s = createSigner({ fingerprint: creds.fp, token: creds.token, appId: creds.appId, ua: creds.ua });
const p = feedParams(6);
const signed = s.signSync(p);
console.log(buildUrl({body:p.body, t:p.t, h5st:signed.h5st}, cookie));
