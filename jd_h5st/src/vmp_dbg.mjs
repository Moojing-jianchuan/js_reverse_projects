import { readFileSync } from "node:fs";
const creds = JSON.parse(readFileSync("captures/creds.json","utf8"));
const { createSigner, feedParams } = await import("./signer.mjs");
const s = createSigner({ sdk:"main_instr.js", fingerprint: creds.fp, token: creds.token, appId: creds.appId, verbose:true });
console.log("info:", JSON.stringify(s.info));
console.log("ParamsSignMain:", typeof s.win.ParamsSignMain, " log:", Array.isArray(s.win.__mcp_vmp_log) ? s.win.__mcp_vmp_log.length : String(s.win.__mcp_vmp_log));
try {
  const r = s.signSync(feedParams(1));
  console.log("sign 返回 keys:", Object.keys(r||{}).join(","));
  console.log("h5st:", r && r.h5st ? "有" : "无");
} catch(e) { console.log("THROW", e.message); }
const log = s.win.__mcp_vmp_log;
if (Array.isArray(log) && log.length) console.log("样例:", JSON.stringify(log[0]).slice(0,200));
