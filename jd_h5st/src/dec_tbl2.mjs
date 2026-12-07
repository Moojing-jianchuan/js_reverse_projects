import { readFileSync, writeFileSync } from "node:fs";
const src = readFileSync("artifacts/js_security_v3_0.1.4.js","utf8");
const dec = (s) => { let o="", i=0; while(i<s.length){ const c=s.charCodeAt(i++); if(c>63) o+=String.fromCharCode(c^13); else if(c===35) o+=s.charAt(i++); else o+=String.fromCharCode(c);} return o; };
const arrStart = src.indexOf("_1r5gx=[");
const i = src.indexOf("[", arrStart);
let depth=0, end=-1;
for (let k=i;k<src.length;k++){ if(src[k]==="[")depth++; else if(src[k]==="]"){depth--; if(depth===0){end=k+1;break;}} }
let lit = src.slice(i,end);
lit = lit.replace(/_4ekgx\("([^"]*)"\)/g, (_, s) => JSON.stringify(dec(s)));
let arr;
try { arr = JSON.parse(lit); } catch(e){ console.log("JSON 解析失败:", e.message.slice(0,120)); writeFileSync("captures/_1r5gx_raw.txt", lit.slice(0,3000)); process.exit(1); }
console.log("_1r5gx 长度 =", arr.length);
console.log("\n索引 160..214:");
for (let k=160;k<Math.min(215,arr.length);k++) console.log("  ["+k+"] "+JSON.stringify(arr[k]));
writeFileSync("captures/table_1r5gx.json", JSON.stringify(arr));
