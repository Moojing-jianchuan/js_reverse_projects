const fs=require("node:fs"), path=require("node:path");
const { JSDOM, VirtualConsole } = require("jsdom");
const code = fs.readFileSync(path.join(__dirname,"signer","mns_code.js"),"utf8");
const vc = new VirtualConsole(); vc.on("jsdomError", e=>console.log("[jsdomError]", String(e.message||e).slice(0,100)));
const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>", { url:"https://www.xiaohongshu.com/explore", pretendToBeVisual:true, runScripts:"outside-only", virtualConsole:vc });
const w = dom.window;
try { w.eval(code); console.log("ok"); } catch(e) { console.log("ERR:", e && e.message); console.log((e && e.stack || "").split("\n").slice(0,10).join("\n")); }
