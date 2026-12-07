import { readFileSync } from "node:fs";
const UA="Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:152.0) Gecko/20100101 Firefox/152.0";
const line=readFileSync("captures/live.txt","utf8").trim();
const i1=line.indexOf("|"), i2=line.indexOf("|", i1+1);
const t=line.slice(0,i1), body=line.slice(i1+1,i2), h5st=line.slice(i2+1);
const age = Date.now()-Number(t);
const ck=readFileSync("captures/cookie_jd.txt","utf8").trim();
const M={}; for(const p of ck.split(";")){const i=p.indexOf("="); if(i>0) M[p.slice(0,i).trim()]=p.slice(i+1).trim();}
const WL=["__jda","__jdb","__jdc","__jdv","__jdu","3AB9D23F7A4B3CSS","3AB9D23F7A4B3C9B","sdtoken","PCSYCityID","areaId","ipLoc-djd","wlfstk_smdl","shshshfpa","shshshfpx","shshshfpb"];
const cookie=WL.filter(k=>M[k]).map(k=>k+"="+M[k]).join("; ");
const qs=new URLSearchParams({appid:"www-jd-com",client:"pc",clientVersion:"1.0.0",t,uuid:M.__jda,body,functionId:"pc_home_feed",h5st,"x-api-eid-token":M["3AB9D23F7A4B3CSS"],loginType:"3"});
const r=await fetch("https://api.m.jd.com/?"+qs.toString(),{headers:{"User-Agent":UA,accept:"application/json, text/plain, */*","accept-language":"zh-CN,zh;q=0.9","accept-encoding":"gzip, deflate, br, zstd","x-referer-page":"https://www.jd.com/","x-rp-client":"h5_2.2.0",origin:"https://www.jd.com",connection:"keep-alive",referer:"https://www.jd.com/",cookie,"sec-fetch-dest":"empty","sec-fetch-mode":"cors","sec-fetch-site":"same-site"}});
const txt=await r.text();
let n=-1,code=null; try{const j=JSON.parse(txt); code=j.code; n=((j.data&&(j.data.feedList||j.data.list))||[]).length;}catch{}
console.log("R5 页面签名 + Node 发送 => age_ms="+age+" HTTP="+r.status+" len="+txt.length+" code="+code+" items="+n);
