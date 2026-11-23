import fs from "node:fs"; import path from "node:path"; import vm from "node:vm";
const ROOT = path.resolve(process.cwd());
const file = process.argv[2];
const j = JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
const code = j.data.data;
const store = new Map();
const base = { console, Date, Math, JSON, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int32Array, Float64Array, ArrayBuffer, DataView, TextEncoder, TextDecoder, Object, Array, String, Number, Boolean, Error, TypeError, RangeError, Promise, Symbol, Map, Set, WeakMap, Proxy, Reflect, RegExp, parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent, escape, unescape, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask,
  atob: (s)=>Buffer.from(s,"base64").toString("binary"), btoa: (s)=>Buffer.from(s,"binary").toString("base64"), crypto: globalThis.crypto,
  localStorage: { getItem:(k)=>store.has(k)?store.get(k):null, setItem:(k,v)=>store.set(k,String(v)), removeItem:(k)=>store.delete(k) },
  sessionStorage: { getItem:()=>null, setItem:()=>{}, removeItem:()=>{} },
  navigator: { userAgent:"Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0", platform:"Win32", language:"zh-CN", languages:["zh-CN","zh"], webdriver:false, hardwareConcurrency:8, maxTouchPoints:0, vendor:"", appVersion:"5.0 (Windows)" },
  location: { href:"https://www.xiaohongshu.com/explore", protocol:"https:", host:"www.xiaohongshu.com", hostname:"www.xiaohongshu.com", pathname:"/explore", search:"", origin:"https://www.xiaohongshu.com" },
  document: { cookie:"", referrer:"https://www.xiaohongshu.com/", documentElement:{}, createElement:()=>({ getContext:()=>null, style:{} }), addEventListener:()=>{}, visibilityState:"visible" },
  screen: { width:1920, height:1080, availWidth:1920, availHeight:1040, colorDepth:24, pixelDepth:24 },
  performance: { now:()=>Date.now() }, addEventListener:()=>{}, removeEventListener:()=>{}, dispatchEvent:()=>true, getComputedStyle:()=>({ getPropertyValue:()=>"" }) };
const sandbox = { ...base }; sandbox.window = sandbox; sandbox.self = sandbox; sandbox.global = sandbox; sandbox.globalThis = sandbox; sandbox.top = sandbox; sandbox.parent = sandbox;
const before = new Set(Object.keys(sandbox));
const ctx = vm.createContext(sandbox);
try { vm.runInContext(code, ctx, { filename: file, timeout: 20000 }); console.log("exec ok"); } catch (e) { console.log("exec ERR", String(e).slice(0,300)); }
const added = Object.keys(sandbox).filter(k=>!before.has(k));
console.log("added keys:", added.map(k=>k+"("+typeof sandbox[k]+")").join(", "));
for (const k of added) { if (typeof sandbox[k] === "function") { let s=""; try{s=Function.prototype.toString.call(sandbox[k]);}catch(e){} console.log("  fn", k, s.slice(0,140)); } }
