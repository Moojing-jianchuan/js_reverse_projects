import { readFileSync } from "node:fs";
const files=["js_security_v3_main_0.1.8.js","js_security_v3_0.1.8.js","js_security_v3_0.1.4.js"];
const probes=["_$fR","_$ka","ParamsSign","PSign","_$sdnmd","__genKey","_$xR","gL0tswbhidW9","request_algo","tk03"];
for(const f of files){ const s=readFileSync(f,"utf8"); console.log("=== "+f+"  ("+s.length+")");
  for(const p of probes){ const c=s.split(p).length-1; if(c) console.log("   "+p.padEnd(14), c); }
  console.log("   head:", JSON.stringify(s.slice(0,110)));
}
