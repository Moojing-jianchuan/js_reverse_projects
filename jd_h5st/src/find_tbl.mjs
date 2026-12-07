import { readFileSync } from "node:fs";
const src = readFileSync("artifacts/js_security_v3_0.1.4.js","utf8");
const i = src.indexOf("_1r5gx=");
console.log("_1r5gx= 位置:", i);
if (i>0) console.log(JSON.stringify(src.slice(i-60, i+700)));
const i2 = src.indexOf("1r5gx");
console.log("\n首次出现:", i2, JSON.stringify(src.slice(Math.max(0,i2-120), i2+300)));
