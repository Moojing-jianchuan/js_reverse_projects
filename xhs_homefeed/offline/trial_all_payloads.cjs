const fs=require("node:fs"), path=require("node:path"), vm=require("node:vm");
const ROOT=path.resolve(__dirname,"..");
const readData=f=>JSON.parse(fs.readFileSync(path.join(ROOT,"samples/sdk",f),"utf8")).data.data;
const DS=readData("sec_scripting_live.json");
const B1=JSON.parse(fs.readFileSync(path.join(ROOT,"signer/page_state.json"),"utf8")).b1;
const store=new Map(Object.entries({webSsk:"{\"xhs-pc-web\":\"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU=\"}",b1b1:"1",b1:B1,p1:"6"}));
const mk=()=>{const el=()=>({style:{},getContext:()=>({getImageData:()=>({data:new Uint8ClampedArray(4)}),measureText:()=>({width:10})}),appendChild(){},setAttribute(){},getAttribute:()=>null,addEventListener(){},toDataURL:()=>"data:,",getBoundingClientRect:()=>({width:100,height:20})});
const b={console,Date,Math,JSON,Object,Array,String,Number,Boolean,Error,TypeError,RangeError,Promise,Symbol,Map,Set,WeakMap,Proxy,Reflect,RegExp,Function,ArrayBuffer,DataView,Uint8Array,Uint16Array,Uint32Array,Int8Array,Int32Array,Float32Array,Float64Array,TextEncoder,TextDecoder,parseInt,parseFloat,isNaN,isFinite,encodeURIComponent,decodeURIComponent,escape,unescape,setTimeout,clearTimeout,setInterval,clearInterval,queueMicrotask,atob:s=>Buffer.from(s,"base64").toString("binary"),btoa:s=>Buffer.from(s,"binary").toString("base64"),crypto:globalThis.crypto,performance:{now:()=>Date.now(),getEntriesByType:()=>[]},localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)},sessionStorage:{getItem:()=>null,setItem(){}},navigator:{userAgent:"Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0",platform:"Win32",language:"zh-CN",languages:["zh-CN"],webdriver:false,hardwareConcurrency:32,maxTouchPoints:0,vendor:"",plugins:[]},location:{href:"https://www.xiaohongshu.com/explore",host:"www.xiaohongshu.com",pathname:"/explore",protocol:"https:",origin:"https://www.xiaohongshu.com"},document:{cookie:"a1=x",referrer:"https://www.xiaohongshu.com/",readyState:"complete",visibilityState:"visible",documentElement:{style:{},clientWidth:1920,clientHeight:1005},body:{style:{},appendChild(){}},head:{appendChild(){},removeChild(){}},createElement:()=>el(),createElementNS:()=>el(),querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},removeEventListener(){},dispatchEvent:()=>true,hasFocus:()=>true},screen:{width:1920,height:1080,colorDepth:24},addEventListener(){},removeEventListener(){},dispatchEvent:()=>true,getComputedStyle:()=>({getPropertyValue:()=>""}),matchMedia:()=>({matches:false,addListener(){},removeListener(){}}),requestAnimationFrame:cb=>setTimeout(()=>cb(Date.now()),16),innerWidth:1920,innerHeight:1005,devicePixelRatio:1.25,isSecureContext:true,fbejkbakrbadskfe:function(){return undefined}};
b.window=b;b.self=b;b.global=b;b.globalThis=b;b.top=b;b.parent=b;return b;};
const files=["scripting_mns.json","scripting_mnsv2.json","scripting_sign.json","scripting_sdt.json","scripting_fingerprint.json"];
for(const f of files){
  const b=mk(); const ctx=vm.createContext(b);
  let e1=null,e2=null;
  try{ vm.runInContext(DS,ctx,{filename:"ds.js",timeout:15000}); }catch(e){ e1=String(e.message).slice(0,50); }
  try{ vm.runInContext(readData(f),ctx,{filename:f,timeout:15000}); }catch(e){ e2=String(e.message).slice(0,50); }
  const keys=Object.keys(b).filter(k=>/^(_|mns|__)/.test(k)&&typeof b[k]==="function").slice(0,6);
  console.log(f.padEnd(26),"| dsErr="+(e1||"-"),"| err="+(e2||"-"),"| mnsv2="+typeof b.mnsv2,"| newFns="+keys.join(","));
}
