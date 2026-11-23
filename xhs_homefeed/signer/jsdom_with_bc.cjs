const fs=require("node:fs"), path=require("node:path"), {JSDOM,VirtualConsole}=require("jsdom");
const ROOT=path.resolve(__dirname,"..");
const st=JSON.parse(fs.readFileSync(path.join(__dirname,"page_state.json"),"utf8"));
const BC=st.bc, B1=st.b1;
const SIGN='/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';
function mk(){ const vc=new VirtualConsole(); vc.on("jsdomError",()=>{});
  const dom=new JSDOM("<!doctype html><html><head></head><body></body></html>",{url:"https://www.xiaohongshu.com/explore",pretendToBeVisual:true,runScripts:"outside-only",virtualConsole:vc});
  const w=dom.window;
  for(const m of ["appendChild","removeChild","insertBefore","replaceChild"]){const o=w.Node.prototype[m];w.Node.prototype[m]=function(...a){try{return o.apply(this,a)}catch(e){return a[1]||a[0]||null}}}
  Object.defineProperty(w.navigator,"userAgent",{get:()=>"Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0",configurable:true});
  for(const [k,v] of Object.entries({webSsk:"{\"xhs-pc-web\":\"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU=\"}",b1b1:"1",b1:B1,p1:"6"})) w.localStorage.setItem(k,v);
  return w; }
const mns=fs.readFileSync(path.join(__dirname,"mns_code.js"),"utf8");
function call(w,label){ const t=w.eval("typeof mnsv2"); let out=null; if(t==="function"){ try{ out=String(w.eval(`mnsv2(${JSON.stringify(SIGN)},"b59db743d13851dd0ee28e72cc8c936f","6cb167ba87e1a756420d916fc234803c")`)); }catch(e){ out="ERR "+e.message.slice(0,60);} } console.log(label,"| mnsv2="+t,"| __bc="+w.eval("typeof __bc==='undefined'?'-':String(__bc).length"), out? "| "+out.slice(0,12)+" len"+String(out).length : ""); }
// A: set __bc first
{ const w=mk(); try{ w.eval("window.__bc="+JSON.stringify(BC)); }catch(e){}
  try{ w.eval(mns); }catch(e){ console.log("mns ERR", String(e.message).slice(0,80)); }
  call(w,"A bc-then-module"); }
// B: module then set __bc
{ const w=mk(); try{ w.eval(mns); }catch(e){}
  try{ w.eval("window.__bc="+JSON.stringify(BC)); }catch(e){}
  call(w,"B module-then-bc"); }
// C: no bc
{ const w=mk(); try{ w.eval(mns); }catch(e){}
  call(w,"C module-only   "); }
