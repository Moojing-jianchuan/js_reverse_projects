import { readFileSync, writeFileSync } from "node:fs";
const theirs = JSON.parse(readFileSync("captures/browser_plain.json","utf8"));
const st = JSON.parse(readFileSync("captures/storage.json","utf8"));
// 用浏览器当前会话的 fp 重写 localStorage 缓存
st.fp = theirs.fp;
st.WQ_dy2_vk = JSON.stringify({ "5.3": { e: 31536000, v: theirs.fp, t: Date.now() } });
writeFileSync("captures/storage.json", JSON.stringify(st, null, 2) + "\n");
console.log("fp ->", theirs.fp);
