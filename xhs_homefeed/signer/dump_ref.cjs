const fs=require("node:fs"), path=require("node:path"), {JSDOM,VirtualConsole}=require("jsdom");
const ROOT=path.resolve(__dirname,"..");
const src=JSON.parse(fs.readFileSync(path.join(ROOT,"samples/sdk/scripting_mnsv2.json"),"utf8")).data.data;
const NEEDLE="var func = _ace_2c26d(ref);";
const inj=src.replace(NEEDLE, NEEDLE+`if(typeof func!=="function"){try{var dump={};for(var k in ref){try{dump[k]=String(ref[k]).slice(0,60)}catch(e){dump[k]="<err>"}}console.log("REFFIELDS "+JSON.stringify(dump)+" argLen "+args.length+" argTypes "+args.map(function(a){return typeof a}).join(",")+" argSample "+args.map(function(a){try{return String(a).slice(0,40)}catch(e){return "?"}}).join("|"));}catch(e){}}`);
const vc=new VirtualConsole(); vc.on("jsdomError",()=>{});
const dom=new JSDOM("<!doctype html><html><head></head><body></body></html>",{url:"https://www.xiaohongshu.com/explore",pretendToBeVisual:true,runScripts:"outside-only",virtualConsole:vc});
const w=dom.window;
for(const m of ["appendChild","removeChild","insertBefore","replaceChild"]){const o=w.Node.prototype[m];w.Node.prototype[m]=function(...a){try{return o.apply(this,a)}catch(e){return a[1]||a[0]||null}}}
const logs=[]; w.console.log=(...a)=>{const s=a.map(String).join(" "); if(s.startsWith("REFFIELDS")) logs.push(s);};
try{ w.eval(inj); }catch(e){ console.log("ERR", String(e.message).slice(0,110)); }
console.log(logs.slice(0,3).join("\n"));
