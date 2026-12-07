import { createSigner } from "./signer.mjs";
const s = createSigner({ verbose:true });
const inst = s.inst;
console.log("own keys:", Object.getOwnPropertyNames(inst).join(", "));
for (const k of Object.getOwnPropertyNames(inst)) {
  try {
    const v = inst[k];
    let d;
    if (typeof v === "string") d = v.length > 80 ? v.slice(0,80)+"…("+v.length+")" : v;
    else if (v === null) d = "null";
    else if (typeof v === "object") d = "obj{"+(v.constructor&&v.constructor.name)+"} keys="+(v&&Object.keys(v).slice(0,8).join("|"));
    else d = typeof v+" "+String(v).slice(0,40);
    console.log("  " + k.padEnd(18) + " = " + d);
  } catch(e) { console.log("  "+k+" = ERR"); }
}
