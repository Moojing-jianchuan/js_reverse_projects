// probe_11_determinism.cjs — 只读：确认冻结随机源后输出是否可复现；并统计熵源调用次数
const fs = require('node:fs');
const path = require('node:path');
const { makeWindow } = require('./lib/env.cjs');

const ROOT = path.join(__dirname, '..', '..');
const src = fs.readFileSync(path.join(ROOT, 'signer', 'mns_code.js'), 'utf8');
const SIGN = '/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';

function once(freeze) {
  const { window: w } = makeWindow({ freeze });
  const c = { rand: 0, dateNow: 0, perfNow: 0, dateCtor: 0 };
  const orand = w.Math.random; w.Math.random = function () { c.rand++; return orand.call(w.Math); };
  const dne = w.Date.now; w.Date.now = function () { c.dateNow++; return dne.call(w.Date); };
  try { const pn = w.performance.now.bind(w.performance); w.performance.now = function () { c.perfNow++; return pn(); }; } catch (e) { c.perfNow = -1; }
  try {
    const OD = w.Date;
    // 允许 new Date() 计数
    w.Date = new Proxy(OD, { construct(t, a) { c.dateCtor++; return Reflect.construct(t, a); } });
  } catch (e) {}
  let thrown = null;
  try { w.eval(src); } catch (e) { thrown = String(e && e.message || e); }
  let out = null;
  if (typeof w.mnsv2 === 'function') { try { out = String(w.mnsv2(SIGN, 'b59db743d13851dd0ee28e72cc8c936f', '6cb167ba87e1a756420d916fc234803c')); } catch (e) { out = 'ERR ' + e.message; } }
  return { out, counts: c, thrown };
}

const a = once(true), b = once(true), c = once(false);
console.log(JSON.stringify({
  frozenA: { len: a.out && a.out.length, head: a.out && a.out.slice(0, 26), counts: a.counts },
  frozenB: { len: b.out && b.out.length, head: b.out && b.out.slice(0, 26), counts: b.counts },
  frozenIdentical: a.out === b.out,
  unfrozen: { head: c.out && c.out.slice(0, 26) },
  frozenVsUnfrozen: a.out === c.out,
}, null, 2));
