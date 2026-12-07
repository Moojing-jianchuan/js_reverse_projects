import { readFileSync } from "node:fs";
const src = readFileSync("artifacts/v014_bu.js", "utf8");
const lines = src.split("\n");
console.log("总行数 =", lines.length);
const ln = lines[282] || "";
console.log("第283行长度 =", ln.length);
const seg = ln.slice(59400, 65000);
console.log("\n=== :283:59400..65000 ===");
console.log(seg);
