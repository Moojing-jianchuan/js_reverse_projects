const fs=require("node:fs"), path=require("node:path"), {JSDOM,VirtualConsole}=require("jsdom");
const ROOT=path.resolve(__dirname,"..");
function mk(){
  const vc=new VirtualConsole(); vc.on("jsdomError",()=>{});
  const dom=new JSDOM("<!doctype html><html><head></head><body></body></html>",{url:"https://www.xiaohongshu.com/explore",pretendToBeVisual:true,runScripts:"outside-only",virtualConsole:vc});
  const w=dom.window;
  for(const m of ["appendChild","removeChild","insertBefore","replaceChild"]){const o=w.Node.prototype[m];w.Node.prototype[m]=function(...a){try{return o.apply(this,a)}catch(e){return a[1]||a[0]||null}}}
  Object.defineProperty(w.navigator,"userAgent",{get:()=>"Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0",configurable:true});
  const b1=fs.readFileSync(path.join(__dirname,"b1_page.txt"),"utf8").trim();
  for(const [k,v] of Object.entries({webSsk:"{\"xhs-pc-web\":\"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU=\"}",b1b1:"1",b1:b1,p1:"6"})) w.localStorage.setItem(k,v);
  return w;
}
const readJS=p=>{ const raw=JSON.parse(fs.readFileSync(path.join(ROOT,p),"utf8")); return raw.data ? raw.data.data : raw; };
const SIGN='/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';
function trial(label, files){
  const w=mk(); const log=[];
  for(const f of files){
    try{ w.eval(readJS(f)); log.push(f.split("/").pop()+":ok"); }
    catch(e){ log.push(f.split("/").pop()+":ERR("+String(e.message).slice(0,40)+")"); }
  }
  const t=w.eval("typeof mnsv2");
  let out=null;
  if(t==="function"){ try{ out=String(w.eval(`mnsv2(${JSON.stringify(SIGN)},"b59db743d13851dd0ee28e72cc8c936f","6cb167ba87e1a756420d916fc234803c")`)); }catch(e){ out="ERR:"+String(e.message).slice(0,50); } }
  console.log(label, "|", log.join(" "), "| mnsv2="+t, "| __bc="+w.eval("String(__bc||'').length"), out? "| x3="+out.slice(0,10)+" len"+String(out).length : "");
}
trial("ds103 only      ", ["samples/sdk/sec_scripting_resp_103.js"]);
trial("ds103->256      ", ["samples/sdk/sec_scripting_resp_103.js","samples/sdk/sec_scripting_resp_256.js"]);
trial("ds103->340      ", ["samples/sdk/sec_scripting_resp_103.js","samples/sdk/sec_scripting_resp_340.js"]);
trial("340 only        ", ["samples/sdk/sec_scripting_resp_340.js"]);
trial("256 only        ", ["samples/sdk/sec_scripting_resp_256.js"]);
trial("ds103->4455     ", ["samples/sdk/sec_scripting_resp_103.js","signer/mns_code.js"]);
