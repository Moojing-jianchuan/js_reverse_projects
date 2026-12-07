import { readFileSync, writeFileSync } from "node:fs";
const src = readFileSync("artifacts/js_security_v3_0.1.4.js","utf8");
const si = src.indexOf("function _4ekgx(");
let j = src.indexOf("{", si), depth = 0, end = -1;
for (let k=j;k<src.length;k++){ if(src[k]==="{")depth++; else if(src[k]==="}"){depth--; if(depth===0){end=k+1;break;}} }
const fnSrc = src.slice(si, end);
const arrStart = src.indexOf("_1r5gx=[", si);
const i = src.indexOf("[", arrStart);
let d2=0, e2=-1;
for (let k=i;k<src.length;k++){ if(src[k]==="[")d2++; else if(src[k]==="]"){d2--; if(d2===0){e2=k+1;break;}} }
const arrLit = src.slice(i, e2);
const code = fnSrc + "\nvar A=" + arrLit + ";\nreturn A;";
let arr;
try { arr = new Function(code)(); } catch(e){ console.log("失败:", e.message.slice(0,150)); process.exit(1); }
console.log("长度 =", arr.length);
console.log("\n索引 158..214:");
for (let k=158;k<Math.min(215,arr.length);k++) console.log("  ["+k+"] "+JSON.stringify(arr[k]));
writeFileSync("captures/table_1r5gx.json", JSON.stringify(arr, null, 0));
