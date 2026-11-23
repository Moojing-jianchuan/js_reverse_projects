import fs from "node:fs"; import path from "node:path"; import vm from "node:vm";
const ROOT=process.cwd();
const raw=JSON.parse(fs.readFileSync(path.join(ROOT,"samples/sdk/sec_scripting_resp_103.js"),"utf8"));
const code=raw.data.data;
const store=new Map([["webSsk",`{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}`],["b1b1","1"],["b1","1"],["p1","6"],["dsllt",String(Date.now())]]);
const base={console,Date,Math,JSON,Uint8Array,Object,Array,String,Number,Boolean,Error,TypeError,Promise,Symbol,Map,Set,RegExp,parseInt,parseFloat,isNaN,encodeURIComponent,decodeURIComponent,setTimeout,clearTimeout,setInterval,clearInterval,queueMicrotask,atob:(s)=>Buffer.from(s,"base64").toString("binary"),btoa:(s)=>Buffer.from(s,"binary").toString("base64"),crypto:globalThis.crypto,localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)},sessionStorage:{getItem:()=>null,setItem(){},removeItem(){}},navigator:{userAgent:"Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0",platform:"Win32",language:"zh-CN",languages:["zh-CN","zh"],webdriver:false,hardwareConcurrency:8,maxTouchPoints:0,vendor:""},location:{href:"https://www.xiaohongshu.com/explore",protocol:"https:",host:"www.xiaohongshu.com",hostname:"www.xiaohongshu.com",pathname:"/explore",search:"",origin:"https://www.xiaohongshu.com"},document:{cookie:"a1=<A1>; webId=<HEX32>; sec_poison_id=<SEC_POISON_ID>",referrer:"https://www.xiaohongshu.com/",documentElement:{},createElement:()=>({getContext:()=>null,style:{}}),addEventListener(){},visibilityState:"visible"},screen:{width:1920,height:1080,availWidth:1920,availHeight:1040,colorDepth:24,pixelDepth:24},performance:{now:()=>Date.now()},addEventListener(){},removeEventListener(){},dispatchEvent:()=>true,getComputedStyle:()=>({getPropertyValue:()=>""})};
base.window=base;base.self=base;base.global=base;base.globalThis=base;base.top=base;base.parent=base;
const ctx=vm.createContext(base);
try{vm.runInContext(code,ctx,{filename:"s103.js",timeout:20000});console.log("exec ok");}catch(e){console.log("exec ERR",String(e).slice(0,300));}
const keysBefore=Object.keys(base);
const probe=(label,fn)=>{ try{ const r=fn(); console.log(label,"->",String(r).slice(0,60), "| typeof", typeof r); }catch(e){ console.log(label,"ERR",String(e).slice(0,160)); } };
probe("_dsf()", ()=>base._dsf());
console.log("after _dsf(): mns",typeof base.mns,"mnsv2",typeof base.mnsv2, "_dsn", String(base._dsn).slice(0,40), "_dsl", String(base._dsl).slice(0,40));
if(typeof base.mns==="object"&&base.mns) console.log("mns keys", Object.keys(base.mns));
probe("_dsf({})", ()=>base._dsf({}));
console.log("after _dsf({}): mns",typeof base.mns,"mnsv2",typeof base.mnsv2);
