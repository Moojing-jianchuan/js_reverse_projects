// decoder: _4uhwe = c>63 ? chr(c^2) : (c==35 ? next : chr(c))
import { readFileSync } from "node:fs";
const dec = (s) => { let o="", i=0; while(i<s.length){ const c=s.charCodeAt(i++); if(c>63) o+=String.fromCharCode(c^2); else if(c===35) o+=s.charAt(i++); else o+=String.fromCharCode(c);} return o; };
const files=["js_security_v3_main_0.1.8.js","js_security_v3_0.1.8.js","js_security_v3_0.1.4.js"];
for(const f of files){ const src=readFileSync(f,"utf8"); console.log("=".repeat(60)); console.log(f, src.length, "bytes", "lines", src.split("\n").length); }
// 解出所有 _4uhwe("...") 字面量
const src=readFileSync("js_security_v3_main_0.1.8.js","utf8");
const set=new Set();
for(const m of src.matchAll(/_4uhwe\("([^"]*)"\)/g)) set.add(dec(m[1]));
console.log("\n[main] _4uhwe 解码样本 ("+set.size+"):");
console.log([...set].slice(0,120).map(s=>JSON.stringify(s)).join(", "));
