import { readFileSync } from "node:fs";
const src = readFileSync("js_security_v3_main_0.1.8.js","utf8");
console.log("--- TAIL 1200 ---");
console.log(src.slice(-1200));
console.log("\n--- HEAD 300 ---");
console.log(src.slice(0,300));
for (const kw of ["ParamsSignMain","window.ParamsSign","PSign","define(","module.exports","self.","globalThis","webpackChunk","exports"]) {
  const idxs=[]; let i=-1; while((i=src.indexOf(kw,i+1))!==-1 && idxs.length<6) idxs.push(i);
  console.log("\n#"+kw, "count=", (src.split(kw).length-1), "first@", idxs.slice(0,6));
}
