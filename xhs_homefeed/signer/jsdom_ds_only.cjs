const fs=require("node:fs"), path=require("node:path"), {JSDOM,VirtualConsole}=require("jsdom");
const ROOT=path.resolve(__dirname,"..");
const vc=new VirtualConsole(); vc.on("jsdomError",e=>{});
const dom=new JSDOM("<!doctype html><html><head></head><body></body></html>",{url:"https://www.xiaohongshu.com/explore",pretendToBeVisual:true,runScripts:"outside-only",virtualConsole:vc});
const w=dom.window;
for(const m of ["appendChild","removeChild","insertBefore","replaceChild"]){const o=w.Node.prototype[m];w.Node.prototype[m]=function(...a){try{return o.apply(this,a)}catch(e){return a[1]||a[0]||null}}}
Object.defineProperty(w.navigator,"userAgent",{get:()=>"Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0",configurable:true});
for(const [k,v] of Object.entries({webSsk:"{\"xhs-pc-web\":\"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU=\"}",b1b1:"1",b1:"1",p1:"6"})) w.localStorage.setItem(k,v);
const ds=JSON.parse(fs.readFileSync(path.join(ROOT,"samples/sdk/sec_scripting_resp_103.js"),"utf8")).data.data;
try{ w.eval(ds); }catch(e){ console.log("ds ERR", String(e.message).slice(0,120)); }
console.log("after ds only: mnsv2 =", w.eval("typeof mnsv2"), "| mns =", w.eval("typeof mns"));
console.log("globals:", w.eval("Object.keys(window).filter(k=>/mns|dsf|bc|dsn|dsl/.test(k)).join(',')"));
if(w.eval("typeof mnsv2")==="function"){
  const sign='/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';
  const out=w.eval(`mnsv2(${JSON.stringify(sign)},"b59db743d13851dd0ee28e72cc8c936f","6cb167ba87e1a756420d916fc234803c")`);
  console.log("ds-only x3:", String(out).slice(0,46), "len", String(out).length);
}
