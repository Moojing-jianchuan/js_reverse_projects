import { readFileSync } from "node:fs";
const { createEnv } = await import("./env.mjs");
const rac = readFileSync("artifacts/js-security-v3-rac.js","utf8");
const { win, diag } = createEnv({ racPath: "artifacts/js-security-v3-rac.js" });
console.log("diag:", JSON.stringify(diag).slice(0,300));
const d = win.__JDWEBSIGNHELPER_$DATA__;
console.log("helper data type:", typeof d, d ? Object.keys(d).slice(0,10) : "");
if (d) { for (const k of Object.keys(d).slice(0,8)) console.log("  ", k, "=", String(typeof d[k]==='string'?d[k]:JSON.stringify(d[k])).slice(0,120)); }
