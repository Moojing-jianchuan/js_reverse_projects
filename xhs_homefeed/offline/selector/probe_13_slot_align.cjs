// probe_13_slot_align.cjs — 只读：验证「0301 程序的 env 槽位 = 0201 槽位重排」这一假设
const fs = require('node:fs');
const path = require('node:path');
const { loadExternal } = require('./load_external.cjs');

const page = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'signer', 'page_state.json'), 'utf8'));

const trials = [
  { name: 'T1 slot3=document, slot5=Uint8Array', ov: { 3: 'js:document', 5: 'js:Uint8Array' } },
  { name: 'T2 T1 + slot4=performance(默认已对)', ov: { 3: 'js:document', 5: 'js:Uint8Array', 4: 'js:performance' } },
  { name: 'T3 T1 + slot6=Array', ov: { 3: 'js:document', 5: 'js:Uint8Array', 6: 'js:Array' } },
];

for (const t of trials) {
  try {
    const r = loadExternal(page.bc, { observeEnv: true, envOverrides: t.ov });
    let out = null, err = null;
    try { out = r.mnsv2(); } catch (e) { err = String(e.message); }
    console.log(JSON.stringify({ name: t.name, ok: true, out: out && out.slice(0, 30), outLen: out && out.length, callErr: err, slotsRead: r.meta.envObs.slotsRead }, null, 1));
  } catch (e) {
    console.log(JSON.stringify({ name: t.name, ok: false, reason: e.reason, lastReads: e.diag && e.diag.envObs && e.diag.envObs.events.slice(-3), slotsRead: e.diag && e.diag.envObs && e.diag.envObs.slotsRead }, null, 1));
  }
}
