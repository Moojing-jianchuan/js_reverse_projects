const fs=require("node:fs"), path=require("node:path"), {JSDOM,VirtualConsole}=require("jsdom");
const ROOT=path.resolve(__dirname,"..");
const vc=new VirtualConsole(); const errs=[]; vc.on("jsdomError",e=>errs.push(String(e.message||e).slice(0,80)));
const dom=new JSDOM("<!doctype html><html><head></head><body></body></html>",{url:"https://www.xiaohongshu.com/explore",pretendToBeVisual:true,runScripts:"outside-only",virtualConsole:vc});
const w=dom.window;
for(const m of ["appendChild","removeChild","insertBefore","replaceChild"]){const o=w.Node.prototype[m];w.Node.prototype[m]=function(...a){try{return o.apply(this,a)}catch(e){return a[1]||a[0]||null}}}
Object.defineProperty(w.navigator,"userAgent",{get:()=>"Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0",configurable:true});
const b1=fs.readFileSync(path.join(__dirname,"b1_page.txt"),"utf8").trim();
for(const [k,v] of Object.entries({webSsk:"{\"xhs-pc-web\":\"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU=\"}",b1b1:"1",b1:b1,p1:"6"})) w.localStorage.setItem(k,v);
const steps=[
 ["sdt_init","samples/sdk/sdt_init.js",true],
 ["as_04b2","samples/sdk/as_04b2.js",true],
 ["ds103","samples/sdk/sec_scripting_resp_103.js",false],
 ["p340","samples/sdk/sec_scripting_resp_340.js",false],
];
for(const [label,f,raw] of steps){
  const txt = raw ? fs.readFileSync(path.join(ROOT,f),"utf8") : JSON.parse(fs.readFileSync(path.join(ROOT,f),"utf8")).data.data;
  try{ w.eval(txt); console.log(label,"ok  | mnsv2",w.eval("typeof mnsv2"),"| __bc",w.eval("typeof __bc==='undefined'?'-':String(__bc).length")); }
  catch(e){ console.log(label,"ERR",String(e.message).slice(0,90),"| mnsv2",w.eval("typeof mnsv2")); }
}
const sign='/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';
if(w.eval("typeof mnsv2")==="function"){
  const out=w.eval(`mnsv2(${JSON.stringify(sign)},"b59db743d13851dd0ee28e72cc8c936f","6cb167ba87e1a756420d916fc234803c")`);
  console.log("x3:",String(out).slice(0,48),"len",String(out).length);
}
console.log("errors:", errs.slice(0,3).join(" | ")||"none");
