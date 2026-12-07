import { readFileSync } from "node:fs";
const { createSigner } = await import("./signer.mjs");
const creds = JSON.parse(readFileSync("captures/creds.json","utf8"));
const theirs = JSON.parse(readFileSync("captures/browser_plain.json","utf8"));
const cookie = readFileSync("captures/cookie_jd.txt","utf8").trim();
const UA = "Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0";
function plain(mut){ const s=createSigner({sdk:"v014_inject.js",ua:UA,fingerprint:theirs.fp,token:creds.token,appId:creds.appId,cookies:cookie,bundlePath:"captures/env_bundle.json",profile:{headChild:32,bodyChild:22}});
 try{mut?.(s.win);}catch{}
 try{s.signSync({appid:"www-jd-com",client:"pc",clientVersion:"1.0.0",functionId:"pc_home_feed",body:'{"page":1}',t:theirs.t});}catch{return null;}
 const e=(s.win.__ENC||[]).map(String).filter(x=>x.length>200); if(!e.length) return null;
 try{return JSON.parse(e[0]);}catch{return null;} }
const W=["wk","bu3","bu4","bu6","bu7","bu8","bu13"];
const b=(plain(null)||{}).extend||{};
console.log("baseline:",W.map(k=>k+"="+JSON.stringify(b[k])).join(" "));
const probes={
 "referrer 空":(w)=>{try{Object.defineProperty(w.document,"referrer",{get:()=>"",configurable:true});}catch{}},
 "title 短":(w)=>{try{w.document.title="jd";}catch{}},
 "history.length":(w)=>{try{Object.defineProperty(w.history,"length",{get:()=>3,configurable:true});}catch{}},
 "uaData 删":(w)=>{try{delete w.navigator.userAgentData;}catch{}},
 "location 全":(w)=>{try{Object.defineProperty(w.document,"URL",{get:()=>"https://www.jd.com/",configurable:true});}catch{}},
 "name 空":(w)=>{try{Object.defineProperty(w,"name",{get:()=>"",configurable:true});}catch{}},
 "plugins[0] 项数":(w)=>{try{const p=w.navigator.plugins;if(p&&p[0])Object.defineProperty(p[0],"length",{get:()=>2,configurable:true});}catch{}},
};
for(const [n,f] of Object.entries(probes)){ const p=plain(f); if(!p){console.log(n.padEnd(18),"fail");continue;}
 const e=p.extend||{}; const d=W.filter(k=>JSON.stringify(b[k])!==JSON.stringify(e[k])).map(k=>`${k}:${JSON.stringify(b[k])}->${JSON.stringify(e[k])}`);
 console.log(n.padEnd(18), d.length?d.join(" ; "):"(no change)"); }
