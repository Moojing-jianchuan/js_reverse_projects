// probe_08_external.cjs — 只读：把字面量换成占位符，喂三份不同程序，看安装器行为
const fs = require('node:fs');
const path = require('node:path');
const { readSource, locateProgram, buildPatched, verifyPatch } = require('./lib/patch.cjs');
const { makeWindow } = require('./lib/env.cjs');
const { parseContainer } = require('./lib/container.cjs');

const SIGN = '/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';
const { src } = readSource();
const loc = locateProgram(src);
const page = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'signer', 'page_state.json'), 'utf8'));

function run(label, hex, { wrapEnv = false } = {}) {
  const { patched } = buildPatched(src, { wrapEnv });
  const { window: w, obs } = makeWindow({ observeEnv: wrapEnv });
  w.__MNS_EXT_PROGRAM__ = hex;
  const before = new Set(Object.getOwnPropertyNames(w));
  let thrown = null; const t0 = Date.now();
  try { w.eval(patched); } catch (e) { thrown = String(e && e.message || e); }
  const ms = Date.now() - t0;
  const t = (() => { try { return w.eval('typeof mnsv2'); } catch (e) { return 'ERR:' + e.message; } })();
  let out = null;
  if (t === 'function') { try { out = String(w.mnsv2(SIGN, 'b59db743d13851dd0ee28e72cc8c936f', '6cb167ba87e1a756420d916fc234803c')); } catch (e) { out = 'ERR ' + e.message; } }
  const added = Object.getOwnPropertyNames(w).filter((k) => !before.has(k));
  return {
    label, hexLen: hex.length, ms, thrown, typeofMnsv2: t,
    outHead: out ? out.slice(0, 24) : null, outLen: out ? out.length : null,
    windowDollarC: w.eval("typeof __$c==='undefined'?'-':String(__$c).length"),
    windowBc: w.eval("typeof __bc==='undefined'?'-':String(__bc).length"),
    noFallback: { c_eq_ext: w.eval("typeof __$c==='undefined'?false:__$c.length") === hex.length, bc_eq_ext: w.eval("typeof __bc==='undefined'?false:__bc.length") === hex.length },
    addedCount: added.length,
    addedTypes: added.reduce((acc, k) => { const ty = typeof w[k]; acc[ty] = (acc[ty] || 0) + 1; return acc; }, {}),
    envObs: obs ? { slots: Object.keys(obs.bySlot).map(Number).sort((a, b) => a - b), bySlot: Object.fromEntries(Object.entries(obs.bySlot).map(([k, v]) => [k, { reads: v.reads, types: [...v.types] }])), scopeGets: [...new Set(obs.scopeGets)] } : null,
  };
}

const results = [];
results.push(run('embedded(回归)', loc.hex));
results.push(run('page.__bc(7558)', page.bc));
results.push(run('page.__c(2466)', page.c));
results.push(run('embedded+observeEnv', loc.hex, { wrapEnv: true }));
results.push(run('page.__bc+observeEnv', page.bc, { wrapEnv: true }));
console.log(JSON.stringify(results, null, 2));
