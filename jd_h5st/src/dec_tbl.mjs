import { readFileSync } from "node:fs";
const src = readFileSync("artifacts/js_security_v3_0.1.4.js","utf8");
// 找 _4ekgx 定义
const si = src.indexOf("function _4ekgx");
const arrStart = src.indexOf("_1r5gx=[", si);
let i = src.indexOf("[", arrStart);
let depth = 0, end = -1;
for (let k = i; k < src.length; k++) {
  if (src[k] === "[") depth++;
  else if (src[k] === "]") { depth--; if (depth === 0) { end = k + 1; break; } }
}
const arrLit = src.slice(i, end);
const fn = src.slice(si, src.indexOf("}", src.indexOf("return o;", si)) + 1);
const code = fn + "\nvar _1r5gx=" + arrLit + ";\nreturn _1r5gx;";
let arr;
try { arr = new Function(code)(); } catch (e) { console.log("构造失败:", e.message); process.exit(1); }
console.log("_1r5gx 长度 =", arr.length);
console.log("\n索引 155..215:");
for (let k = 155; k < Math.min(216, arr.length); k++) console.log("  [" + k + "] " + JSON.stringify(arr[k]));
