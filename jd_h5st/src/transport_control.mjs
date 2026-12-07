import { readFileSync } from "node:fs";
const UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0";
const ck=readFileSync("captures/cookie_jd.txt","utf8").trim();
const H={"User-Agent":UA,accept:"*/*","accept-language":"zh-CN,zh;q=0.8",referer:"https://www.jd.com/",cookie:ck};
async function t(name,url,extra={}){ try{ const r=await fetch(url,{headers:{...H,...extra}}); const b=await r.text(); console.log(name.padEnd(28), "HTTP",r.status,"len",b.length, JSON.stringify(b.slice(0,90))); }catch(e){ console.log(name.padEnd(28),"ERR",e.message); } }
await t("www.jd.com/","https://www.jd.com/");
await t("cookie_check(no h5st)","https://api.m.jd.com/?functionId=pchome_cookie_check&appid=www-jd-com&cthr=1&source=pc-home");
await t("homeTab(no h5st)","https://api.m.jd.com/?appid=www-jd-com&functionId=pctradesoa_homeTab");
await t("feed(no h5st)","https://api.m.jd.com/?appid=www-jd-com&client=pc&clientVersion=1.0.0&t="+Date.now()+"&functionId=pc_home_feed&body=%7B%22page%22%3A1%7D");
